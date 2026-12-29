import { randomUUID } from "node:crypto";

import cors from "@fastify/cors";
import Fastify from "fastify";

import { env, requireEnv } from "./config/env.js";
import { isPlatformWhatsAppConfigured } from "./config/platform-whatsapp.js";
import { prisma } from "./db/prisma.js";
import {
  ALL_TENANTS,
  registerRequestDbScope,
  withDbScope,
} from "./lib/db-scope.js";
import { AppError, toErrorMessage } from "./lib/errors.js";
import { redactSensitive } from "./lib/redact.js";
import { ChannelConnectionService } from "./modules/channel/ChannelConnectionService.js";
import { PlatformConnectionWatch } from "./modules/channel/platform/PlatformConnectionWatch.js";
import { PlatformWhatsAppSender } from "./modules/channel/platform/PlatformWhatsAppSender.js";
import { registerEvolutionWebhookRoutes } from "./modules/channel/routes/evolutionWebhook.routes.js";
import { ReturnDeliveryService } from "./modules/customer-return/ReturnDeliveryService.js";
import { ReturnDeliveryWorker } from "./modules/customer-return/ReturnDeliveryWorker.js";
import { createPostgresGraphCheckpointer } from "./modules/graph/checkpointer.js";
import { InboundEventDispatcher } from "./modules/inbox/InboundEventDispatcher.js";
import {
  inboxRetryPolicyFromEnv,
  InboxStore,
} from "./modules/inbox/InboxStore.js";
import { InboxWorker } from "./modules/inbox/InboxWorker.js";
import { registerInternalRoutes } from "./modules/internal/routes.js";
import { OutboxStore } from "./modules/outbox/OutboxStore.js";
import { registerPlatformRoutes } from "./modules/platform/routes.js";
import { NotificationDeliveryService } from "./modules/reminders/NotificationDeliveryService.js";
import { NotificationDeliveryWorker } from "./modules/reminders/NotificationDeliveryWorker.js";
import { SchedulingClient } from "./modules/scheduling-service/client.js";
import { SessionService } from "./modules/session/SessionService.js";

export async function buildApp() {
  requireEnv(["DATABASE_URL"]);
  const graphCheckpointer = await createPostgresGraphCheckpointer(
    env.DATABASE_URL,
  );
  const app = Fastify({
    logger: {
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers.apikey",
        "req.headers.instanceToken",
        "body.password",
        "body.token",
        "body.apiKey",
        "body.instanceToken",
        "body.credentials",
      ],
      serializers: {
        // O webhook traz o token na query: o registro guarda só o caminho.
        req: (request) => ({
          method: request.method,
          url: request.url.split("?")[0],
          remoteAddress: request.socket?.remoteAddress,
        }),
      },
    },
    genReqId: (request) => {
      const requestId = request.headers["x-request-id"];
      return typeof requestId === "string" &&
        /^[\w.:-]{1,128}$/u.test(requestId)
        ? requestId
        : randomUUID();
    },
  });

  registerRequestDbScope(app);
  await app.register(cors, { origin: false });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
  });

  app.get("/health", async () => ({
    ok: true,
    service: "ai-orchestrator",
    provider: "evolution-go",
  }));

  app.get("/healthy", async () => ({
    ok: true,
    service: "ai-orchestrator",
    provider: "evolution-go",
  }));

  // Inbox duravel e loop de processamento no proprio processo da IA: o
  // trabalho fica no PostgreSQL do dono, sem broker novo e sem servico novo.
  const inbox = new InboxStore(prisma, inboxRetryPolicyFromEnv());
  const worker = new InboxWorker(
    inbox,
    new InboundEventDispatcher({
      prisma,
      logger: app.log,
      inbox,
      outbox: new OutboxStore(prisma),
      channelConnections: new ChannelConnectionService(prisma),
      checkpointer: graphCheckpointer,
    }),
    {
      pollIntervalMs: env.INBOX_POLL_INTERVAL_MS,
      leaseMs: env.INBOX_LEASE_SECONDS * 1000,
      groupWindowMs: env.AI_DEBOUNCE_MIN_SECONDS * 1000,
      batchLimit: env.INBOX_GROUP_BATCH_LIMIT,
      maxConcurrentConversations: env.INBOX_MAX_CONCURRENT_CONVERSATIONS,
      leaseHeartbeatMs: env.INBOX_LEASE_HEARTBEAT_SECONDS * 1000,
    },
    app.log,
  );

  // Entrega das intencoes de envio (Goal021): segundo loop no mesmo processo,
  // com o mesmo desenho do primeiro. O trabalho duravel vive no PostgreSQL do
  // dono da agenda, e a IA o reivindica — e por isso que nao existe uma
  // segunda direcao de chamada interna, do Scheduling para a IA.
  const scheduling = new SchedulingClient();
  const notifications = new NotificationDeliveryWorker(
    scheduling,
    new NotificationDeliveryService({
      prisma,
      settlement: scheduling,
      sessions: new SessionService(prisma),
      logger: app.log,
    }),
    {
      pollIntervalMs: env.NOTIFICATION_DELIVERY_POLL_INTERVAL_MS,
      leaseTtlSeconds: env.NOTIFICATION_DELIVERY_LEASE_SECONDS,
      batchLimit: env.NOTIFICATION_DELIVERY_BATCH_LIMIT,
      perTenantLimit: env.NOTIFICATION_DELIVERY_TENANT_LIMIT,
    },
    app.log,
  );

  // Retorno de clientes (D-206): terceiro loop, mesmo desenho. O dono da
  // agenda decide quem e quando; aqui so se entrega e liquida.
  const customerReturn = new ReturnDeliveryWorker(
    prisma,
    scheduling,
    new ReturnDeliveryService({
      prisma,
      settlement: scheduling,
      sessions: new SessionService(prisma),
      logger: app.log,
    }),
    {
      pollIntervalMs: env.RETURN_DELIVERY_POLL_INTERVAL_MS,
      leaseTtlSeconds: env.RETURN_DELIVERY_LEASE_SECONDS,
      tenantLimit: env.RETURN_DELIVERY_TENANT_LIMIT,
    },
    app.log,
  );

  // Numero oficial da Avenly: sem sessao, nenhuma conta nova faz o teste real.
  const platformWatch = new PlatformConnectionWatch(
    new PlatformWhatsAppSender(app.log),
    app.log,
    { intervalMs: env.PLATFORM_WHATSAPP_CHECK_INTERVAL_MS },
  );

  await registerEvolutionWebhookRoutes(app, prisma, {
    inbox,
    onEventStored: () => worker.nudge(),
  });
  await registerInternalRoutes(app, prisma, { inbox });
  // Depois das internas: o guarda de escopo delas vale para estas.
  const platformUsage = registerPlatformRoutes(app, prisma);
  // A contagem precisa andar mesmo sem ninguem com a area administrativa
  // aberta: a retencao apaga as mensagens de onde ela sai.
  const countUsage = () =>
    withDbScope(ALL_TENANTS, () =>
      platformUsage.refresh({ force: true }),
    ).catch((error: unknown) =>
      app.log.warn({ err: toErrorMessage(error) }, "Usage count failed"),
    );
  const usageTimer = setInterval(() => void countUsage(), 15 * 60_000);
  usageTimer.unref();

  if (env.INBOX_WORKER_ENABLED) worker.start();
  if (env.NOTIFICATION_DELIVERY_ENABLED) notifications.start();
  if (env.RETURN_DELIVERY_ENABLED) customerReturn.start();
  if (env.PLATFORM_WHATSAPP_CHECK_ENABLED && isPlatformWhatsAppConfigured()) {
    platformWatch.start();
  }

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        ok: false,
        error: error.message,
        code: error.code,
        details: redactSensitive(error.details),
        requestId: request.id,
      });
    }

    app.log.error({ err: toErrorMessage(error) }, "Unhandled request error");
    return reply.code(500).send({
      ok: false,
      error: "Internal server error",
      requestId: request.id,
    });
  });

  app.addHook("onClose", async () => {
    clearInterval(usageTimer);
    await worker.stop();
    await notifications.stop();
    await customerReturn.stop();
    platformWatch.stop();
    await graphCheckpointer.end();
    await prisma.$disconnect();
  });

  return app;
}
