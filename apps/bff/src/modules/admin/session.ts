import { createHash, createHmac, randomBytes } from "node:crypto";

import type { FastifyReply, FastifyRequest } from "fastify";

import { env } from "../../config/env.js";
import { countAttempt, safeEqual } from "../../lib/auth-throttle.js";
import { openDbScope } from "../../lib/db-scope.js";
import { AppError } from "../../lib/errors.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { getPrisma } from "../../lib/prisma.js";

/**
 * Entrada na área administrativa (D-245).
 *
 * Identidade própria, separada das contas de cliente: outra tabela, outro
 * cookie, outra origem. Quem pode entrar é `ADMIN_EMAILS`, conferido em cada
 * requisição e não só no login.
 */
export const ADMIN_COOKIE_NAME = "avenly_admin";
const ACCESS_LINK_TTL_MINUTES = 30;

export interface AdminIdentity {
  id: string;
  email: string;
  sessionId: string;
  expiresAt: Date;
}

/** Pela rota resolvida: o texto da URL pode vir codificado (`/v1/%61dmin/`). */
export function isAdminRoute(request: FastifyRequest): boolean {
  return request.routeOptions.url?.startsWith("/v1/admin/") ?? false;
}

export function adminEmails(): string[] {
  return env.ADMIN_EMAILS.split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/** Sem administrador configurado, a área não existe. */
export function assertAdminAreaEnabled(): void {
  if (adminEmails().length === 0) {
    throw new AppError("NOT_FOUND", "Route not found.", 404);
  }
}

/** A mutação precisa vir da tela administrativa, nunca do app nem de fora. */
export function assertAdminOrigin(request: FastifyRequest): void {
  const origin = request.headers.origin;
  if (!origin || origin !== env.ADMIN_ORIGIN.replace(/\/$/u, "")) {
    throw new AppError(
      "CSRF_ORIGIN_REJECTED",
      "Request origin is not allowed for this operation.",
      403,
    );
  }
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  assertAdminAreaEnabled();
  const token = request.cookies[ADMIN_COOKIE_NAME];
  const session = token
    ? await getPrisma().platformAdminSession.findUnique({
        where: { tokenHash: sha256(token) },
        include: { admin: { select: { id: true, email: true } } },
      })
    : null;
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt.getTime() <= Date.now() ||
    !adminEmails().includes(session.admin.email)
  ) {
    throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
  }

  const csrfToken = csrfTokenFor(session.id);
  // A tela recupera o token depois de recarregar pela resposta seguinte.
  reply.header(env.CSRF_HEADER_NAME, csrfToken);
  if (request.method !== "GET" && request.method !== "HEAD") {
    assertAdminOrigin(request);
    const provided = request.headers[env.CSRF_HEADER_NAME.toLowerCase()];
    if (typeof provided !== "string" || !safeEqual(provided, csrfToken)) {
      throw new AppError(
        "CSRF_TOKEN_REJECTED",
        "A valid CSRF token is required for this operation.",
        403,
      );
    }
  }
  // O administrador lê todos os negócios; ninguém mais chega aqui.
  openDbScope();
  request.admin = {
    id: session.admin.id,
    email: session.admin.email,
    sessionId: session.id,
    expiresAt: session.expiresAt,
  };
}

export function currentAdmin(request: FastifyRequest): AdminIdentity {
  if (!request.admin) {
    throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
  }
  return request.admin;
}

// Comparada quando o e-mail não existe: a resposta leva o mesmo tempo e não
// conta quem é administrador.
let decoyHash: Promise<string> | undefined;

export async function loginAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
  email: string,
  password: string,
) {
  const attempt = await countAttempt(request, "admin-login", email);
  decoyHash ??= hashPassword(randomBytes(24).toString("base64url"));
  const admin = await getPrisma().platformAdmin.findUnique({
    where: { email },
  });
  const matches = await verifyPassword(
    password,
    admin?.passwordHash ?? (await decoyHash),
  );
  if (!admin?.passwordHash || !matches || !adminEmails().includes(email)) {
    throw new AppError("UNAUTHORIZED", "Invalid credentials.", 401);
  }
  await attempt.succeeded();
  return openSession(reply, admin);
}

export async function logoutAdmin(
  reply: FastifyReply,
  admin: AdminIdentity,
): Promise<void> {
  await getPrisma().platformAdminSession.updateMany({
    where: { id: admin.sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  reply.clearCookie(ADMIN_COOKIE_NAME, cookieOptions());
}

/**
 * Link de uso único para criar a senha, no primeiro acesso ou quando ela foi
 * esquecida. O token vai depois do `#`: não chega ao servidor da tela nem ao
 * registro de acesso. Nulo para e-mail fora de `ADMIN_EMAILS`.
 */
export async function createAccessLink(email: string): Promise<string | null> {
  if (!adminEmails().includes(email)) return null;
  const prisma = getPrisma();
  const admin = await prisma.platformAdmin.upsert({
    where: { email },
    update: {},
    create: { email },
  });
  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.platformAdminToken.deleteMany({ where: { adminId: admin.id } }),
    prisma.platformAdminToken.create({
      data: {
        adminId: admin.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + ACCESS_LINK_TTL_MINUTES * 60_000),
      },
    }),
  ]);
  return `${env.ADMIN_ORIGIN.replace(/\/$/u, "")}/definir-senha#${token}`;
}

export async function setAdminPassword(
  reply: FastifyReply,
  token: string,
  password: string,
) {
  const passwordHash = await hashPassword(password);
  const admin = await getPrisma().$transaction(async (tx) => {
    const now = new Date();
    const access = await tx.platformAdminToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { admin: true },
    });
    const claimed = await tx.platformAdminToken.updateMany({
      where: { id: access?.id ?? "", usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (
      !access ||
      claimed.count !== 1 ||
      !adminEmails().includes(access.admin.email)
    ) {
      throw new AppError(
        "ACCESS_LINK_INVALID",
        "Access link is invalid or expired.",
        400,
      );
    }
    await tx.platformAdminSession.updateMany({
      where: { adminId: access.adminId, revokedAt: null },
      data: { revokedAt: now },
    });
    return tx.platformAdmin.update({
      where: { id: access.adminId },
      data: { passwordHash },
    });
  });
  return openSession(reply, admin);
}

async function openSession(
  reply: FastifyReply,
  admin: { id: string; email: string },
) {
  const token = randomBytes(32).toString("base64url");
  const ttlSeconds = env.ADMIN_SESSION_TTL_HOURS * 3_600;
  const [session] = await getPrisma().$transaction([
    getPrisma().platformAdminSession.create({
      data: {
        adminId: admin.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + ttlSeconds * 1_000),
      },
    }),
    getPrisma().platformAdmin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    }),
    getPrisma().platformAdminAction.create({
      data: { adminEmail: admin.email, action: "admin.login" },
    }),
  ]);
  reply.setCookie(ADMIN_COOKIE_NAME, token, {
    ...cookieOptions(),
    maxAge: ttlSeconds,
  });
  reply.header(env.CSRF_HEADER_NAME, csrfTokenFor(session.id));
  return { email: admin.email, expiresAt: session.expiresAt.toISOString() };
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "strict",
    path: "/",
  } as const;
}

function csrfTokenFor(sessionId: string): string {
  return createHmac("sha256", env.JWT_SECRET)
    .update(`avenly:admin-csrf:${sessionId}`)
    .digest("base64url");
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
