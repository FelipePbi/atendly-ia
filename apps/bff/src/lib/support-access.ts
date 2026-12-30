import { createHash, randomBytes } from "node:crypto";

import type { FastifyRequest } from "fastify";

import type { Prisma } from "../generated/prisma/client.js";
import { recordActivity, userActor } from "../modules/activity/activity-log.js";
import { adminEmails } from "./admin-emails.js";
import { ALL_TENANTS, withDbScope } from "./db-scope.js";
import { AppError } from "./errors.js";
import { getPrisma } from "./prisma.js";

/**
 * Senha temporária de suporte (D-259): a administração entra na conta de uma
 * pessoa sem saber nem trocar a senha dela.
 *
 * Vale para uma conta só, por quinze minutos e uma vez. A sessão que ela abre
 * dura uma hora, fica marcada com quem entrou e não alcança o que tomaria a
 * conta da dona ({@link assertSupportMay}).
 */
const PASSWORD_TTL_MINUTES = 15;
export const SUPPORT_SESSION_MINUTES = 60;

// 32 símbolos sem 0/O e 1/I: 16 deles são 80 bits, e um hash simples basta.
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const LENGTH = 16;

export async function createSupportPassword(input: {
  userId: string;
  adminEmail: string;
  reason: string | null;
}): Promise<{ password: string; expiresAt: Date }> {
  const raw = Array.from(
    randomBytes(LENGTH),
    (byte) => ALPHABET[byte % ALPHABET.length],
  ).join("");
  const expiresAt = new Date(Date.now() + PASSWORD_TTL_MINUTES * 60_000);
  await getPrisma().$transaction([
    // Uma por conta: gerar outra cancela a que ninguém usou.
    discardSupportPasswords(input.userId),
    getPrisma().supportAccess.create({
      data: {
        userId: input.userId,
        adminEmail: input.adminEmail,
        passwordHash: hashOf(raw),
        expiresAt,
      },
    }),
    getPrisma().platformAdminAction.create({
      data: {
        adminEmail: input.adminEmail,
        action: "user.support_password_created",
        targetUserId: input.userId,
        detail: input.reason,
      },
    }),
  ]);
  return { password: raw.match(/.{4}/gu)!.join("-"), expiresAt };
}

export function discardSupportPasswords(
  userId: string,
): Prisma.PrismaPromise<Prisma.BatchPayload> {
  return getPrisma().supportAccess.deleteMany({
    where: { userId, usedAt: null },
  });
}

/**
 * Gasta a senha temporária desta conta e devolve quem a gerou; nulo quando o
 * texto não é uma senha válida dela. A entrada fica nos dois registros: o da
 * administração e o que a dona da conta lê no app.
 */
export async function redeemSupportPassword(
  userId: string,
  typed: string,
): Promise<string | null> {
  const raw = typed.replace(/[\s-]/gu, "").toUpperCase();
  if (raw.length !== LENGTH) return null;
  return withDbScope(ALL_TENANTS, () =>
    getPrisma().$transaction(async (tx) => {
      const now = new Date();
      const where = { userId, passwordHash: hashOf(raw) };
      const claimed = await tx.supportAccess.updateMany({
        where: {
          ...where,
          usedAt: null,
          expiresAt: { gt: now },
          adminEmail: { in: adminEmails() },
        },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return null;
      const { adminEmail } = await tx.supportAccess.findFirstOrThrow({ where });
      await tx.platformAdminAction.create({
        data: { adminEmail, action: "user.support_entered", targetUserId: userId },
      });
      const membership = await tx.tenantMember.findFirst({
        where: { userId },
        select: { tenantId: true },
      });
      if (membership) {
        await recordActivity(tx, membership.tenantId, {
          actor: userActor(userId),
          area: "SETTINGS",
          action: "account.support_entered",
          entityType: "account",
        });
      }
      return adminEmail;
    }),
  );
}

/** Rotas que decidem de quem é a conta: só a dona, nunca o suporte. */
const OWNER_ONLY_ROUTES = new Set([
  "/v1/auth/password",
  "/v1/auth/logout-all",
  "/v1/account/deletion",
]);

export function assertSupportMay(
  request: FastifyRequest,
  session: { supportAdminEmail: string | null },
): void {
  // Pela rota resolvida: o texto da URL pode vir codificado.
  if (
    session.supportAdminEmail &&
    OWNER_ONLY_ROUTES.has(request.routeOptions.url ?? "")
  ) {
    throw new AppError(
      "FORBIDDEN",
      "O acesso de suporte não pode fazer isso. Só a pessoa dona da conta.",
      403,
    );
  }
}

function hashOf(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}
