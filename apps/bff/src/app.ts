import { randomUUID } from "node:crypto";

import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyRequest } from "fastify";

import { env } from "./config/env.js";
import { sendCsrfToken, sessionCsrfToken } from "./lib/auth.js";
import { registerRequestDbScope } from "./lib/db-scope.js";
import { AppError, toErrorMessage } from "./lib/errors.js";
import { redactRequestUrl } from "./lib/logging.js";
import { disconnectPrisma, getPrisma } from "./lib/prisma.js";
import { registerResponseContractCheck } from "./lib/response-contract.js";
import { enforceRouteAccess } from "./lib/route-access.js";
import { trustedProxy } from "./lib/trusted-proxy.js";
import { defaultAccountPurgePorts } from "./modules/account/purge.js";
import { registerV1AccountRoutes } from "./modules/account/routes.js";
import { AccountPurgeWorker } from "./modules/account/worker.js";
import { registerV1ActivationTestRoutes } from "./modules/activation-test/routes.js";
import { registerV1ActivityRoutes } from "./modules/activity/routes.js";
import { registerV1AddressRoutes } from "./modules/address/routes.js";
import { PlatformMonitor } from "./modules/admin/monitor.js";
import { registerV1AdminRoutes } from "./modules/admin/routes.js";
import { registerV1AuthRoutes } from "./modules/auth/routes.js";
import { registerV1CalendarRoutes } from "./modules/calendar/routes.js";
import { registerV1ChargeRoutes } from "./modules/charges/routes.js";
import { registerV1ConversationRoutes } from "./modules/conversations/routes.js";
import { registerV1CustomerAreaRoutes } from "./modules/customer-area/routes.js";
import { registerV1CustomerReturnRoutes } from "./modules/customer-return/routes.js";
import { registerV1CustomerRoutes } from "./modules/customers/routes.js";
import { registerV1DashboardRoutes } from "./modules/dashboard/routes.js";
import { registerV1FeatureRoutes } from "./modules/features/routes.js";
import { registerV1KnowledgeRoutes } from "./modules/knowledge/routes.js";
import { registerV1LoyaltyRoutes } from "./modules/loyalty/routes.js";
import { registerV1MigrationRoutes } from "./modules/migrations/routes.js";
import { registerV1NotificationRoutes } from "./modules/notifications/routes.js";
import { registerV1OnboardingRoutes } from "./modules/onboarding/routes.js";
import { registerV1OwnerQuestionRoutes } from "./modules/owner-questions/routes.js";
import { RetentionSweepWorker } from "./modules/retention/RetentionSweepWorker.js";
import { registerV1RetentionSettingsRoutes } from "./modules/retention/routes.js";
import { defaultRetentionPorts } from "./modules/retention/sweep.js";
import { registerV1RevenueRoutes } from "./modules/revenue/routes.js";
import { registerV1ServiceRoutes } from "./modules/services/routes.js";
import { registerV1SettingsRoutes } from "./modules/settings/routes.js";
import { registerV1StatusRoutes } from "./modules/status/routes.js";
import { registerV1WhatsAppRoutes } from "./modules/whatsapp/routes.js";
import { registerHealthRoutes } from "./routes/health.js";

/**
 * O preflight chega antes de a rota ser resolvida, então aqui vale a URL — mas
 * decodificada como o roteador a lê, ou `/v1/%61dmin/` pareceria rota do app.
 */
function isAdminUrl(url: string): boolean {
  try {
    const path = decodeURIComponent(
      new URL(url, "http://bff.local").pathname,
    ).toLowerCase();
    return path.startsWith("/v1/admin/");
  } catch {
    return false;
  }
}

export async function buildApp() {
  const app = Fastify({
    trustProxy: trustedProxy(env.TRUST_PROXY_HOPS),
    logger: {
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers.apikey",
        "req.headers.instanceToken",
        "body.password",
        "body.currentPassword",
        "body.newPassword",
        "body.token",
        "body.apiKey",
        "body.instanceToken",
        "body.credentials",
      ],
      serializers: {
        req(request) {
          return {
            method: request.method,
            url: redactRequestUrl(request.url),
            host: request.headers.host,
            remoteAddress: request.socket?.remoteAddress,
            remotePort: request.socket?.remotePort,
          };
        },
      },
    },
    genReqId: (request) => {
      // Vai para o log, para a resposta e para os serviços internos: do cliente
      // só serve o que tem forma de identificador.
      const header = request.headers["x-request-id"];
      return typeof header === "string" && /^[\w.:-]{1,128}$/u.test(header)
        ? header
        : randomUUID();
    },
  });

  enforceRouteAccess(app);
  registerRequestDbScope(app);

  await app.register(cookie);
  const corsOptions = {
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "accept",
      "authorization",
      "content-type",
      "idempotency-key",
      "x-csrf-token",
      "x-request-id",
    ],
    // Sem expor o token de CSRF a resposta é ilegível para o adapter quando
    // BFF e frontend estão em hosts distintos, que é o caso do ambiente
    // publicado. A exposição vale só para a origem permitida.
    exposedHeaders: ["x-request-id", env.CSRF_HEADER_NAME],
  };
  // Cada tela só lê a sua parte da API (D-245): a área administrativa não abre
  // rota da profissional, nem o contrário.
  await app.register(cors, {
    delegator: (request: FastifyRequest, callback) => {
      const origin = isAdminUrl(request.url)
        ? env.ADMIN_ORIGIN
        : env.FRONTEND_ORIGIN;
      callback(null, { ...corsOptions, origin: origin ? [origin] : false });
    },
  });
  await app.register(rateLimit, {
    max: 300,
    timeWindow: "1 minute",
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
    // A API só entrega dados: nada aqui é página, moldura ou script.
    reply.headers({
      "content-security-policy":
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      ...(env.COOKIE_SECURE
        ? { "strict-transport-security": "max-age=31536000" }
        : {}),
    });
  });

  // Toda resposta autenticada por cookie devolve o token de CSRF vigente da
  // sessão. É o que permite ao frontend recuperar o token depois de um reload
  // sem depender de `document.cookie` — impossível de ler quando o cookie foi
  // gravado no host do BFF.
  app.addHook("onSend", async (request, reply, payload) => {
    // Dado de cliente não fica em cache nenhum; foto e mídia definem o próprio.
    if (!reply.hasHeader("cache-control")) {
      reply.header("cache-control", "no-store");
    }
    // Um handler que já estabeleceu sessão nova — troca de senha, por exemplo —
    // devolveu o token dela. Sobrescrever aqui entregaria o token da sessão
    // antiga, que acabou de ser revogada.
    if (
      request.session &&
      request.authCredentialKind === "cookie" &&
      !reply.getHeader(env.CSRF_HEADER_NAME)
    ) {
      sendCsrfToken(reply, sessionCsrfToken(request.session));
    }
    return payload;
  });

  // Goal035/WU-04: hook único que compara o `data` devolvido com a entrada da
  // rota na tabela pública. Registrado antes das rotas para valer para todas
  // elas, e depois do hook de CSRF para ver o payload final. Fora de produção
  // apenas — o motivo está em `lib/response-contract.ts`.
  registerResponseContractCheck(app);

  await registerHealthRoutes(app);
  await registerV1AccountRoutes(app);
  await registerV1AuthRoutes(app);
  await registerV1OnboardingRoutes(app);
  await registerV1DashboardRoutes(app);
  await registerV1RevenueRoutes(app);
  await registerV1ChargeRoutes(app);
  await registerV1FeatureRoutes(app);
  await registerV1LoyaltyRoutes(app);
  await registerV1CustomerAreaRoutes(app);
  await registerV1StatusRoutes(app);
  await registerV1ConversationRoutes(app);
  await registerV1CalendarRoutes(app);
  await registerV1MigrationRoutes(app);
  await registerV1CustomerRoutes(app);
  await registerV1CustomerReturnRoutes(app);
  await registerV1KnowledgeRoutes(app);
  await registerV1ServiceRoutes(app);
  await registerV1SettingsRoutes(app);
  await registerV1RetentionSettingsRoutes(app);
  await registerV1NotificationRoutes(app);
  await registerV1OwnerQuestionRoutes(app);
  await registerV1WhatsAppRoutes(app);
  await registerV1ActivationTestRoutes(app);
  await registerV1ActivityRoutes(app);
  await registerV1AddressRoutes(app);
  const platformMonitor = new PlatformMonitor(app.log);
  await registerV1AdminRoutes(app, platformMonitor);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
        requestId: request.id,
      });
    }

    if (
      error instanceof Error &&
      "statusCode" in error &&
      error.statusCode === 429
    ) {
      return reply.code(429).send({
        error: {
          code: "RATE_LIMITED",
          message:
            "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
        },
        requestId: request.id,
      });
    }

    // Recusa do próprio Fastify (corpo vazio, JSON inválido, grande demais): é
    // erro de quem chamou, não falha interna.
    const status = (error as { statusCode?: unknown }).statusCode;
    if (typeof status === "number" && status >= 400 && status < 500) {
      return reply.code(status).send({
        error: { code: "VALIDATION_ERROR", message: "Invalid request." },
        requestId: request.id,
      });
    }

    app.log.error({ err: toErrorMessage(error) }, "Unhandled request error");
    return reply.code(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error.",
      },
      requestId: request.id,
    });
  });

  // Varredura de retenção (Goal023/WU-05). Desligada por default e por
  // escolha: purga é destrutiva, e ligar por omissão seria apagar conteúdo de
  // negócio sem ninguém ter pedido. Desligada, nada acima muda — nenhuma rota,
  // leitura reconciliada ou tela depende do laço, e as suítes nunca o sobem.
  const retentionSweep = env.RETENTION_SWEEP_ENABLED
    ? new RetentionSweepWorker(
        getPrisma(),
        defaultRetentionPorts(getPrisma()),
        {
          pollIntervalMs: env.RETENTION_SWEEP_INTERVAL_SECONDS * 1_000,
          leaseTtlSeconds: env.RETENTION_SWEEP_LEASE_TTL_SECONDS,
          tenantBatchLimit: env.RETENTION_SWEEP_TENANT_BATCH,
          maxRowsPerStore: env.RETENTION_SWEEP_MAX_ROWS_PER_STORE,
          minTenantIntervalSeconds:
            env.RETENTION_SWEEP_MIN_TENANT_INTERVAL_SECONDS,
        },
        app.log,
      )
    : null;
  retentionSweep?.start();

  // Purga da conta vencida (Goal025/WU-07). Variável própria e também
  // desligada por default: ligar a expiração de conteúdo não pode ligar, por
  // consequência, o apagamento de contas inteiras. Desligada, nada acima muda
  // — nenhuma rota, leitura ou tela depende do laço, e as suítes nunca o
  // sobem, porque chamam `runAccountPurge`/`purgeAccount` diretamente.
  const accountPurge = env.ACCOUNT_PURGE_ENABLED
    ? new AccountPurgeWorker(
        getPrisma(),
        defaultAccountPurgePorts(getPrisma()),
        {
          pollIntervalMs: env.ACCOUNT_PURGE_INTERVAL_SECONDS * 1_000,
          leaseTtlSeconds: env.ACCOUNT_PURGE_LEASE_TTL_SECONDS,
          accountBatchLimit: env.ACCOUNT_PURGE_BATCH,
          maxRowsPerStore: env.ACCOUNT_PURGE_MAX_ROWS_PER_STORE,
        },
        app.log,
      )
    : null;
  accountPurge?.start();
  if (env.ADMIN_MONITOR_ENABLED) platformMonitor.start();

  app.addHook("onClose", async () => {
    // Ordem deliberada: parar o laço antes de soltar o Prisma, para que o
    // ciclo em voo termine com a conexão que ele já estava usando. O `stop`
    // cancela o próximo tick e espera só o ciclo atual, que nunca lança — o
    // desligamento não fica preso por causa de trabalho de fundo.
    await retentionSweep?.stop();
    await accountPurge?.stop();
    await platformMonitor.stop();
    await disconnectPrisma();
  });

  return app;
}
