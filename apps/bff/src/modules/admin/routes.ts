import {
  adminFeatureChangeSchema,
  adminUserSortSchema,
  adminUserStatusSchema,
  type FeatureKey,
  featureKeySchema,
} from "@avenly-ia/public-api-contract";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";

import { isEmailConfigured, sendEmail } from "../../clients/email.js";
import { env } from "../../config/env.js";
import { withinSendQuota } from "../../lib/auth-throttle.js";
import { AppError } from "../../lib/errors.js";
import {
  dataResponse,
  parseBody,
  parseParams,
  parseQuery,
} from "../../lib/http.js";
import { getPrisma } from "../../lib/prisma.js";
import {
  createSupportPassword,
  discardSupportPasswords,
  SUPPORT_SESSION_MINUTES,
} from "../../lib/support-access.js";
import { setFeature } from "../features/features.js";
import { listActions } from "./actions.js";
import { aiBalance } from "./balance.js";
import { healthReport } from "./health.js";
import {
  aiUsageReport,
  featureAccounts,
  listUsers,
  overview,
  userDetail,
  whatsappReport,
} from "./metrics.js";
import type { PlatformMonitor } from "./monitor.js";
import { periodDto, periodQuerySchema, resolvePeriod } from "./period.js";
import {
  assertAdminAreaEnabled,
  assertAdminOrigin,
  createAccessLink,
  currentAdmin,
  isAdminRoute,
  loginAdmin,
  logoutAdmin,
  requireAdmin,
  setAdminPassword,
} from "./session.js";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});
const requestAccessSchema = z.object({ email: emailSchema });
const setPasswordSchema = z.object({
  token: z.string().min(32).max(200),
  // Mais longa que a da conta comum: esta senha abre todas as contas.
  password: z
    .string()
    .min(12)
    .max(200)
    .regex(/[A-Za-z]/u)
    .regex(/[0-9]/u),
});
const userParamsSchema = z.object({ id: z.string().trim().min(1).max(128) });
const userListQuerySchema = periodQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: adminUserStatusSchema.optional(),
  sort: adminUserSortSchema.default("cost"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
const featureParamsSchema = z.object({ id: featureKeySchema });
const suspendSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});
const supportSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
const balanceSchema = z.object({
  amountUsd: z.number().min(0).max(100_000),
});
const USERS_PAGE_SIZE = 25;

/** API da área administrativa (D-245), usada só por `apps/admin`. */
export async function registerV1AdminRoutes(
  app: FastifyInstance,
  monitor: PlatformMonitor,
): Promise<void> {
  const { sources } = monitor;
  const admin = { preHandler: requireAdmin };
  /** Quem mais precisa saber de cada função, avisado antes de ela mudar. */
  const projections: Record<
    FeatureKey,
    (tenantId: string, enabled: boolean) => Promise<void>
  > = {
    LOYALTY: (tenantId, enabled) =>
      sources.setLoyaltyAccess(tenantId, "LOYALTY", enabled),
    RECAP: (tenantId, enabled) =>
      sources.setLoyaltyAccess(tenantId, "RECAP", enabled),
    REFERRAL: (tenantId, enabled) =>
      sources.setLoyaltyAccess(tenantId, "REFERRAL", enabled),
    TIME_BUTTONS: (tenantId, enabled) =>
      sources.setTimeButtons(tenantId, enabled),
  };
  // Sem sessão ainda, a barreira é a origem, como no login do app.
  const entry = {
    preHandler: async (request: FastifyRequest) => {
      assertAdminAreaEnabled();
      assertAdminOrigin(request);
    },
    config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
  };
  const period = (request: FastifyRequest) =>
    resolvePeriod(parseQuery(periodQuerySchema, request.query));

  app.addHook("onSend", async (request, reply, payload) => {
    if (isAdminRoute(request)) reply.header("cache-control", "no-store");
    return payload;
  });

  app.post("/v1/admin/auth/login", entry, async (request, reply) => {
    const body = parseBody(loginSchema, request.body);
    return dataResponse(
      request,
      await loginAdmin(request, reply, body.email, body.password),
    );
  });

  app.post("/v1/admin/auth/request-access", entry, async (request) => {
    if (!isEmailConfigured()) {
      throw new AppError(
        "CONFIGURATION_ERROR",
        "Email delivery is not configured.",
        503,
      );
    }
    const { email } = parseBody(requestAccessSchema, request.body);
    // A resposta é a mesma para qualquer e-mail, também quando a entrega falha.
    // Sem esperar a entrega: a demora contaria quem é administrador.
    void (async () => {
      if (!(await withinSendQuota("admin-access", email))) return;
      const link = await createAccessLink(email);
      if (!link) return;
      await sendEmail({
        ...accessEmail(link),
        to: [email],
        idempotencyKey: `admin-access/${request.id}`,
      });
    })().catch((error: unknown) =>
      request.log.warn(
        { error: error instanceof Error ? error.name : "DELIVERY_ERROR" },
        "Admin access email unavailable",
      ),
    );
    return dataResponse(request, { ok: true });
  });

  app.post("/v1/admin/auth/set-password", entry, async (request, reply) => {
    const body = parseBody(setPasswordSchema, request.body);
    return dataResponse(
      request,
      await setAdminPassword(reply, body.token, body.password),
    );
  });

  app.post("/v1/admin/auth/logout", admin, async (request, reply) => {
    await logoutAdmin(reply, currentAdmin(request));
    return dataResponse(request, { ok: true });
  });

  app.get("/v1/admin/auth/session", admin, async (request) => {
    const identity = currentAdmin(request);
    return dataResponse(request, {
      email: identity.email,
      expiresAt: identity.expiresAt.toISOString(),
    });
  });

  app.get("/v1/admin/overview", admin, async (request) =>
    dataResponse(request, await overview(monitor, period(request))),
  );

  app.get("/v1/admin/ai-usage", admin, async (request) =>
    dataResponse(request, await aiUsageReport(sources, period(request))),
  );

  app.post("/v1/admin/ai-check", admin, async (request) => {
    const check = await sources.aiCheck();
    await record(request, "ai.checked", { detail: check.errorCode });
    return dataResponse(request, check);
  });

  app.post("/v1/admin/ai-balance", admin, async (request) => {
    const { amountUsd } = parseBody(balanceSchema, request.body);
    await getPrisma().aiBalanceReading.create({
      data: { amountUsd, createdBy: currentAdmin(request).email },
    });
    await record(request, "ai.balance_informed", {
      detail: amountUsd.toFixed(2),
    });
    return dataResponse(request, await aiBalance(sources));
  });

  app.get("/v1/admin/health", admin, async (request) =>
    dataResponse(request, await healthReport(monitor, period(request))),
  );

  app.get("/v1/admin/whatsapp", admin, async (request) =>
    dataResponse(request, await whatsappReport(sources, period(request))),
  );

  app.post("/v1/admin/whatsapp/platform/qr", admin, async (request) => {
    const { instanceId: _instanceId, ...status } =
      await sources.platformWhatsappQr();
    return dataResponse(request, status);
  });

  app.get("/v1/admin/users", admin, async (request) => {
    const { range, from, to, ...query } = parseQuery(
      userListQuerySchema,
      request.query,
    );
    return dataResponse(
      request,
      await listUsers(sources, resolvePeriod({ range, from, to }), {
        ...query,
        pageSize: USERS_PAGE_SIZE,
      }),
    );
  });

  app.get("/v1/admin/users/:id", admin, async (request) => {
    const { id } = parseParams(userParamsSchema, request.params);
    return dataResponse(request, await userDetail(sources, period(request), id));
  });

  app.post("/v1/admin/users/:id/suspend", admin, async (request) => {
    const { id } = parseParams(userParamsSchema, request.params);
    const { reason } = parseBody(suspendSchema, request.body);
    const tenantId = await tenantOf(id);
    // A IA primeiro: se ela não responder, nada muda e o administrador tenta de
    // novo, em vez de achar que parou uma conta que segue enviando.
    await sources.setSuspended(tenantId, true);
    const now = new Date();
    await getPrisma().$transaction([
      getPrisma().user.update({
        where: { id },
        data: { suspendedAt: now, suspendedReason: reason },
      }),
      getPrisma().userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now, revokedReason: "ACCOUNT_SUSPENDED" },
      }),
      discardSupportPasswords(id),
    ]);
    await record(request, "user.suspended", {
      targetUserId: id,
      detail: reason,
    });
    return dataResponse(request, { ok: true });
  });

  app.post("/v1/admin/users/:id/reactivate", admin, async (request) => {
    const { id } = parseParams(userParamsSchema, request.params);
    await sources.setSuspended(await tenantOf(id), false);
    await getPrisma().user.update({
      where: { id },
      data: { suspendedAt: null, suspendedReason: null },
    });
    await record(request, "user.reactivated", { targetUserId: id });
    return dataResponse(request, { ok: true });
  });

  app.post("/v1/admin/users/:id/sign-out", admin, async (request) => {
    const { id } = parseParams(userParamsSchema, request.params);
    await tenantOf(id);
    await getPrisma().$transaction([
      getPrisma().userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: "ADMIN_SIGN_OUT" },
      }),
      discardSupportPasswords(id),
    ]);
    await record(request, "user.signed_out", { targetUserId: id });
    return dataResponse(request, { ok: true });
  });

  // Senha temporária para entrar no app como esta conta (D-259). Aparece só
  // nesta resposta; o banco guarda o hash.
  app.post("/v1/admin/users/:id/support-password", admin, async (request) => {
    const { id } = parseParams(userParamsSchema, request.params);
    const { reason } = parseBody(supportSchema, request.body);
    const user = await getPrisma().user.findUnique({
      where: { id },
      select: { email: true, suspendedAt: true },
    });
    if (!user) throw new AppError("NOT_FOUND", "Account was not found.", 404);
    if (user.suspendedAt) {
      throw new AppError(
        "ACCOUNT_SUSPENDED",
        "This account is suspended.",
        409,
      );
    }
    const { password, expiresAt } = await createSupportPassword({
      userId: id,
      adminEmail: currentAdmin(request).email,
      reason: reason || null,
    });
    return dataResponse(request, {
      email: user.email,
      password,
      expiresAt: expiresAt.toISOString(),
      sessionMinutes: SUPPORT_SESSION_MINUTES,
      loginUrl: new URL("/login", env.FRONTEND_ORIGIN).toString(),
    });
  });

  app.get("/v1/admin/features", admin, async (request) =>
    dataResponse(request, await featureAccounts()),
  );

  // Uma conta por vez, e uma que falha não desfaz as outras: a tela diz quais
  // ficaram como estavam.
  app.post("/v1/admin/features/:id", admin, async (request) => {
    const { id: feature } = parseParams(featureParamsSchema, request.params);
    const { enabled, userIds } = parseBody(
      adminFeatureChangeSchema,
      request.body,
    );
    const result = {
      changed: [] as string[],
      unchanged: [] as string[],
      failed: [] as string[],
    };
    for (const userId of new Set(userIds)) {
      try {
        const outcome = await setFeature({
          tenantId: await tenantOf(userId),
          userId,
          feature,
          enabled,
          adminEmail: currentAdmin(request).email,
          project: projections[feature],
        });
        result[outcome].push(userId);
      } catch (error) {
        request.log.warn({ err: error, userId, feature }, "Feature not changed");
        result.failed.push(userId);
      }
    }
    return dataResponse(request, result);
  });

  app.get("/v1/admin/actions", admin, async (request) => {
    const selected = period(request);
    return dataResponse(request, {
      period: periodDto(selected),
      items: await listActions({
        from: selected.from,
        to: selected.to,
        limit: 200,
      }),
    });
  });
}

async function tenantOf(userId: string): Promise<string> {
  const membership = await getPrisma().tenantMember.findFirst({
    where: { userId },
    select: { tenantId: true },
  });
  if (!membership) {
    throw new AppError("NOT_FOUND", "Account was not found.", 404);
  }
  return membership.tenantId;
}

async function record(
  request: FastifyRequest,
  action: string,
  data: { targetUserId?: string; detail?: string | null } = {},
): Promise<void> {
  await getPrisma().platformAdminAction.create({
    data: { adminEmail: currentAdmin(request).email, action, ...data },
  });
}

function accessEmail(link: string) {
  return {
    subject: "Seu acesso à administração da Avenly",
    text: [
      "Use o link abaixo para criar a senha da área administrativa. Ele vale por 30 minutos e só funciona uma vez.",
      "",
      link,
      "",
      "Se não foi você, ignore este e-mail. Nada muda.",
    ].join("\n"),
    html: `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#f7f4ef;font-family:Arial,Helvetica,sans-serif;color:#221e1a">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px">
<p style="margin:0 0 24px;font-size:16px;line-height:1.5">Use o botão abaixo para criar a senha da área administrativa. O link vale por 30 minutos e só funciona uma vez.</p>
<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;padding:14px 24px;border-radius:999px;background:#0f5f63;color:#ffffff;font-weight:bold;text-decoration:none">Criar senha</a></p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#5f574e">Se não foi você, ignore este e-mail. Nada muda.</p>
</div>
</body>
</html>`,
  };
}
