import { createHash, randomBytes } from "node:crypto";

import { passwordPolicySchema } from "@avenly-ia/public-api-contract";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";

import {
  isPasswordResetDeliveryConfigured,
  PasswordResetDeliveryClient,
} from "../../clients/password-reset-delivery.js";
import { env } from "../../config/env.js";
import { CURRENT_LEGAL_VERSIONS } from "../../config/legal-versions.js";
import {
  clearSessionCookie,
  currentSession,
  currentUser,
  establishSession,
  presentedCredential,
  verifySessionToken,
} from "../../lib/auth.js";
import {
  clearAttempts,
  countAttempt,
  knownDevice,
  rememberDevice,
  withinSendQuota,
} from "../../lib/auth-throttle.js";
import { assertAllowedOrigin, assertCsrfToken } from "../../lib/csrf.js";
import { ALL_TENANTS, withDbScope } from "../../lib/db-scope.js";
import { businessProfileDto, tenantDto, userDto } from "../../lib/dto.js";
import { AppError } from "../../lib/errors.js";
import { dataResponse, parseBody } from "../../lib/http.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { getPrisma } from "../../lib/prisma.js";
import {
  createUserSession,
  loadActiveSession,
  revokeAllUserSessions,
  revokeSession,
} from "../../lib/session.js";
import { redeemSupportPassword } from "../../lib/support-access.js";
import {
  currentTenantContext,
  requireTenantContext,
} from "../../lib/tenant-context.js";
import { recordActivity, userActor } from "../activity/activity-log.js";

const emailSchema = z.string().email().trim().toLowerCase();
// Nome do dono da conta (Goal064): aparado, de 1 a 120 caracteres. Ausente,
// vazio ou só espaço recusa antes de qualquer escrita.
export const nameSchema = z.string().trim().min(1).max(120);
// `confirmPassword` saiu do contrato: um corpo antigo que ainda o traga é
// aceito e o campo é ignorado (z.object não estrito descarta chave
// desconhecida).
const registerSchema = z.object({
  email: emailSchema,
  name: nameSchema,
  password: passwordPolicySchema,
  termsAccepted: z.literal(true),
  termsVersion: z.literal(CURRENT_LEGAL_VERSIONS.termsVersion),
  privacyPolicyVersion: z.literal(CURRENT_LEGAL_VERSIONS.privacyPolicyVersion),
});
const loginSchema = z.object({
  email: emailSchema,
  // A regra U-10 não vale para login: conta antiga com senha fora dela
  // continua entrando.
  password: z.string().min(1).max(200),
});
// Configurações › Conta mantém "Repita a nova senha" (Goal064 §7): a forma
// da tela não muda, então o servidor continua exigindo e conferindo
// `confirmPassword` aqui, diferente de registerSchema e resetPasswordSchema.
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: passwordPolicySchema,
    confirmPassword: z.string().min(1).max(200),
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ["newPassword"],
    message: "New password must differ from current password.",
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });
const forgotPasswordSchema = z.object({ email: emailSchema });
const resetPasswordSchema = z.object({
  token: z.string().min(32).max(512),
  newPassword: passwordPolicySchema,
});

export async function registerV1AuthRoutes(
  app: FastifyInstance,
): Promise<void> {
  const passwordResetDelivery = new PasswordResetDeliveryClient();

  // Os fluxos de autenticação não têm sessão estabelecida para carregar um
  // token de CSRF, então a barreira aqui é a origem: um formulário hospedado em
  // outro site não consegue cadastrar, logar nem derrubar sessão.
  // Hook async de propósito: o Fastify só encadeia hooks de aridade 3 por
  // callback, e um guard síncrono de um argumento travaria a requisição.
  const originGuard = {
    preHandler: async (request: FastifyRequest) => {
      assertAllowedOrigin(request);
    },
  };

  // Cada cadastro custa um hash de senha e cria um negócio inteiro.
  const registerOptions = {
    ...originGuard,
    config: { rateLimit: { max: 60, timeWindow: "1 hour" } },
  };
  app.post("/v1/auth/register", registerOptions, async (request, reply) => {
    const body = parseBody(registerSchema, request.body);
    const prisma = getPrisma();
    if (
      await prisma.user.findUnique({
        where: { email: body.email },
        select: { id: true },
      })
    ) {
      throw new AppError("CONFLICT", "Email is already registered.", 409);
    }

    const passwordHash = await hashPassword(body.password);
    // O negócio nasce aqui: ainda não há a quem restringir o banco.
    const result = await withDbScope(ALL_TENANTS, async () =>
      prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          email: body.email,
          passwordHash,
          name: body.name,
        },
        select: { id: true, email: true, name: true, createdAt: true },
      });
      const tenant = await transaction.tenant.create({
        data: {
          name: "Novo negócio",
          aiSettings: { create: { enabled: false } },
        },
      });
      await transaction.tenantMember.create({
        data: { tenantId: tenant.id, userId: user.id, role: "OWNER" },
      });
      await transaction.businessProfile.create({
        data: {
          tenantId: tenant.id,
          businessName: "",
          timezone: "America/Sao_Paulo",
          language: "pt-BR",
          currency: "BRL",
        },
      });
      await transaction.legalAcceptance.create({
        data: {
          userId: user.id,
          termsVersion: body.termsVersion,
          privacyPolicyVersion: body.privacyPolicyVersion,
        },
      });
      return { user, tenant };
      }),
    );

    await establishSession(
      reply,
      result.user,
      await createUserSession(result.user.id),
    );
    return reply.code(201).send(
      dataResponse(request, {
        user: userDto(result.user),
        tenant: tenantDto(result.tenant, "OWNER"),
      }),
    );
  });

  app.post(
    "/v1/auth/login",
    {
      ...originGuard,
      config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const body = parseBody(loginSchema, request.body);
      const user = await getPrisma().user.findUnique({
        where: { email: body.email },
      });
      const device = user && knownDevice(request, user.id);
      const attempt = await countAttempt(
        request,
        "login",
        device ? `${body.email}:${device}` : body.email,
      );
      // Sem conta, confere contra um hash qualquer: a resposta leva o mesmo
      // tempo e não conta se o e-mail existe.
      const matches = await verifyPassword(
        body.password,
        user?.passwordHash ?? (await decoyHash()),
      );
      // Senha temporária gerada na administração (D-259). Conta inativa não a
      // gasta: a recusa vem abaixo, como para a dona.
      const supportAdminEmail =
        user && !matches && !user.suspendedAt
          ? await redeemSupportPassword(user.id, body.password)
          : null;
      if (!user || (!matches && !supportAdminEmail)) {
        throw new AppError("UNAUTHORIZED", "Invalid credentials.", 401);
      }
      await attempt.succeeded();
      // Só depois da senha certa: quem não é dono da conta não fica sabendo.
      if (user.suspendedAt) {
        throw new AppError(
          "ACCOUNT_SUSPENDED",
          "This account is suspended.",
          403,
        );
      }
      if (!supportAdminEmail) rememberDevice(request, reply, user.id);
      await establishSession(
        reply,
        { id: user.id, email: user.email },
        await createUserSession(user.id, supportAdminEmail),
      );
      return dataResponse(request, { user: userDto(user) });
    },
  );

  // Logout revoga a sessão no servidor antes de limpar o cookie. Um token já
  // emitido — cookie ou Bearer — deixa de autorizar a partir daqui, e repetir a
  // chamada não reativa nada.
  app.post("/v1/auth/logout", originGuard, async (request, reply) => {
    const credential = presentedCredential(request);
    if (credential) {
      const claims = await verifySessionToken(credential.token).catch(
        () => null,
      );
      const session = claims
        ? await loadActiveSession(claims.sessionId)
        : null;
      if (session && claims && session.userId === claims.userId) {
        if (credential.kind === "cookie") assertCsrfToken(request, session);
        await revokeSession(session.id, "LOGOUT");
      }
    }
    clearSessionCookie(reply);
    return dataResponse(request, { ok: true });
  });

  app.get(
    "/v1/auth/session",
    { preHandler: requireTenantContext },
    async (request) => {
      const sessionUser = currentUser(request);
      const session = currentSession(request);
      const context = currentTenantContext(request);
      const [user, tenant] = await Promise.all([
        getPrisma().user.findUnique({ where: { id: sessionUser.id } }),
        getPrisma().tenant.findUnique({
          where: { id: context.tenantId },
          include: { businessProfile: true },
        }),
      ]);
      if (!user || !tenant) {
        throw new AppError("NOT_FOUND", "Session context was not found.", 404);
      }
      return dataResponse(request, {
        user: userDto(user),
        tenant: tenantDto(tenant, context.role),
        businessProfile: businessProfileDto(tenant.businessProfile),
        onboardingCompleted: Boolean(
          tenant.businessProfile?.onboardingCompletedAt,
        ),
        supportAccess: session.supportAdminEmail
          ? { expiresAt: session.expiresAt.toISOString() }
          : null,
      });
    },
  );

  app.patch(
    "/v1/auth/password",
    { preHandler: requireTenantContext },
    async (request, reply) => {
      const sessionUser = currentUser(request);
      const body = parseBody(passwordSchema, request.body);
      const user = await getPrisma().user.findUnique({
        where: { id: sessionUser.id },
      });
      if (!user) throw new AppError("NOT_FOUND", "User was not found.", 404);
      // Sessão esquecida aberta não vira lugar de testar senha.
      const attempt = await countAttempt(request, "password-change", user.id);
      if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
        throw new AppError(
          "UNAUTHORIZED",
          "Current password is incorrect.",
          401,
        );
      }
      await attempt.succeeded();
      const passwordHash = await hashPassword(body.newPassword);
      await getPrisma().$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: { passwordHash },
        });
        // Só o fato: nenhuma senha, nem o hash, entra no registro (D-176).
        await recordActivity(tx, currentTenantContext(request).tenantId, {
          actor: userActor(user.id),
          area: "SETTINGS",
          action: "account.password_changed",
          entityType: "user",
          entityId: user.id,
        });
      });
      // Troca efetiva de senha invalida todas as sessões do usuário, inclusive
      // a que fez a chamada e qualquer Bearer emitido antes. O dispositivo
      // corrente recebe uma sessão nova, com CSRF novo, no mesmo response.
      await revokeAllUserSessions(user.id, "PASSWORD_CHANGED");
      await establishSession(
        reply,
        { id: user.id, email: user.email },
        await createUserSession(user.id),
      );
      return dataResponse(request, { ok: true });
    },
  );

  // "Sair de todos os dispositivos": revoga toda sessão viva do usuário,
  // inclusive a que fez esta chamada — por isso o cookie desta resposta é
  // limpo, e não substituído por uma sessão nova como em PATCH .../password.
  app.post(
    "/v1/auth/logout-all",
    { preHandler: requireTenantContext },
    async (request, reply) => {
      const sessionUser = currentUser(request);
      await revokeAllUserSessions(sessionUser.id, "LOGOUT_ALL_DEVICES");
      clearSessionCookie(reply);
      return dataResponse(request, { ok: true });
    },
  );

  app.post(
    "/v1/auth/forgot-password",
    {
      ...originGuard,
      config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
    },
    async (request) => {
      if (!isPasswordResetDeliveryConfigured()) {
        throw new AppError(
          "CONFIGURATION_ERROR",
          "Password recovery is temporarily unavailable.",
          503,
        );
      }
      const body = parseBody(forgotPasswordSchema, request.body);
      // Sem esperar a entrega: a demora contaria se o e-mail tem conta. A cota
      // por conta impede encher a caixa de alguém a partir de vários IPs.
      const deliver = async () => {
        if (!(await withinSendQuota("forgot-password", body.email))) return;
        const user = await getPrisma().user.findUnique({
          where: { email: body.email },
          select: { id: true, email: true },
        });
        if (!user) return;
          const token = randomBytes(32).toString("base64url");
          const expiresAt = new Date(
            Date.now() + env.PASSWORD_RESET_TOKEN_TTL_MINUTES * 60_000,
          );
          await getPrisma().$transaction([
            getPrisma().passwordResetToken.deleteMany({
              where: { userId: user.id, usedAt: null },
            }),
            getPrisma().passwordResetToken.create({
              data: {
                userId: user.id,
                tokenHash: tokenHash(token),
                expiresAt,
              },
            }),
          ]);
          const resetUrl = new URL(env.PASSWORD_RESET_PUBLIC_URL);
          resetUrl.searchParams.set("token", token);
          await passwordResetDelivery.send({
            to: user.email,
            resetUrl: resetUrl.toString(),
            expiresAt: expiresAt.toISOString(),
            requestId: request.id,
          });
      };
      void deliver().catch((error: unknown) =>
        request.log.warn(
          { error: error instanceof Error ? error.name : "DELIVERY_ERROR" },
          "Password reset delivery unavailable",
        ),
      );
      return dataResponse(request, {
        message:
          "If an account exists for this email, recovery instructions will be sent.",
      });
    },
  );

  const resetOptions = {
    ...originGuard,
    config: { rateLimit: { max: 20, timeWindow: "15 minutes" } },
  };
  app.post("/v1/auth/reset-password", resetOptions, async (request) => {
    const body = parseBody(resetPasswordSchema, request.body);
    const prisma = getPrisma();
    const reset = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: tokenHash(body.token) },
    });
    if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
      // Código próprio, distinto de VALIDATION_ERROR: o frontend usa isto
      // para navegar para /link-expirado, e não para marcar um campo.
      throw new AppError(
        "PASSWORD_RESET_TOKEN_INVALID",
        "Password reset token is invalid or expired.",
        400,
      );
    }
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: reset.userId },
    });
    // Conferida contra o hash atual antes de consumir o token: recusar aqui
    // não gasta o link, e a pessoa pode tentar de novo com outra senha.
    if (await verifyPassword(body.newPassword, user.passwordHash)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "New password must differ from current password.",
        400,
        {
          formErrors: [],
          fieldErrors: {
            newPassword: ["New password must differ from current password."],
          },
        },
      );
    }
    const passwordHash = await hashPassword(body.newPassword);
    await prisma.$transaction(async (transaction) => {
      const claimed = await transaction.passwordResetToken.updateMany({
        where: {
          id: reset.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new AppError(
          "PASSWORD_RESET_TOKEN_INVALID",
          "Password reset token is invalid or expired.",
          400,
        );
      }
      await transaction.user.update({
        where: { id: reset.userId },
        data: { passwordHash },
      });
      await transaction.passwordResetToken.deleteMany({
        where: { userId: reset.userId, id: { not: reset.id } },
      });
      await transaction.userSession.updateMany({
        where: { userId: reset.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: "PASSWORD_RESET" },
      });
    });
    // Provou que é dona do e-mail: as tentativas de outra pessoa não a seguram.
    await clearAttempts("login", user.email);
    return dataResponse(request, { ok: true });
  });
}

let decoy: Promise<string> | undefined;
function decoyHash(): Promise<string> {
  decoy ??= hashPassword(randomBytes(24).toString("base64url"));
  return decoy;
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
