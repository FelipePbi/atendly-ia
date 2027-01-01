import { PrismaPg } from "@prisma/adapter-pg";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";

const ROOT = "root-internal-secret-with-32-chars-min";
vi.stubEnv("INTERNAL_SERVICE_TOKEN", ROOT);

const [
  { registerInternalRoutes },
  { registerPlatformRoutes },
  { PlatformUsageService },
  { expectedToken },
  { tenantSandboxGate },
] = await Promise.all([
  import("../../src/modules/internal/routes.js"),
  import("../../src/modules/platform/routes.js"),
  import("../../src/modules/platform/platform-usage.js"),
  import("../../src/lib/internal-credentials.js"),
  import("../../src/modules/sandbox/SandboxGate.js"),
]);

// Área administrativa (D-245) contra PostgreSQL real. Sem AI_TEST_DATABASE_URL a
// suíte é pulada.
const databaseUrl = process.env.AI_TEST_DATABASE_URL?.trim();
const TENANT = "tenant-platform-a";
const OTHER = "tenant-platform-b";

describe.skipIf(!databaseUrl)("platform admin against PostgreSQL", () => {
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let usage: InstanceType<typeof PlatformUsageService>;
  const at = new Date("2026-12-28T14:20:00.000Z");
  const query = {
    from: new Date("2026-12-28T03:00:00.000Z"),
    to: new Date("2026-12-29T03:00:00.000Z"),
    bucket: "hour" as const,
    timeZone: "America/Sao_Paulo",
  };

  const call = (use: "platform" | "command", url: string, init = {}) =>
    app.inject({
      url,
      headers: {
        authorization: `Bearer ${expectedToken(use)}`,
        "x-service-audience": "ai-orchestrator",
      },
      ...init,
    });

  async function clean() {
    const where = { tenantId: { in: [TENANT, OTHER] } };
    await prisma.conversationUsageHour.deleteMany({ where });
    await prisma.aiUsageEvent.deleteMany({ where });
    await prisma.message.deleteMany({ where });
    await prisma.conversation.deleteMany({ where });
    await prisma.channelConnection.deleteMany({ where });
    await prisma.aiTenantConfig.deleteMany({ where });
  }

  beforeAll(async () => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl }),
    });
    await clean();
    app = Fastify();
    await registerInternalRoutes(app, prisma);
    usage = new PlatformUsageService(prisma);
    registerPlatformRoutes(app, prisma, usage);
    app.setErrorHandler((error, _request, reply) =>
      reply
        .code((error as { statusCode?: number }).statusCode ?? 500)
        .send({ code: (error as { code?: string }).code }),
    );

    for (const tenantId of [TENANT, OTHER]) {
      await prisma.channelConnection.create({
        data: {
          id: `channel-${tenantId}`,
          tenantId,
          userId: `user-${tenantId}`,
          provider: "EVOLUTION_GO",
          externalInstanceId: `instance-${tenantId}`,
          status: "ACTIVE",
        },
      });
      await prisma.conversation.create({
        data: {
          id: `conversation-${tenantId}`,
          tenantId,
          channelId: `channel-${tenantId}`,
          externalContactId: "5511900000000",
        },
      });
    }
    const message = (
      direction: "INBOUND" | "OUTBOUND",
      source: "CUSTOMER" | "AI" | "OWNER",
      correlationId: string | null = null,
      deliveryState: "SENT" | "FAILED" = "SENT",
    ) => ({
      tenantId: TENANT,
      channelId: `channel-${TENANT}`,
      conversationId: `conversation-${TENANT}`,
      direction,
      source,
      role: direction === "INBOUND" ? "user" : "assistant",
      body: "texto que nunca sai daqui",
      correlationId,
      deliveryState,
      // Retida pelo sandbox: a linha fica SENT, e só a marca diz a verdade.
      rawPayload: correlationId === "ai-1" ? { avenlySandbox: {} } : undefined,
      createdAt: at,
    });
    await prisma.message.createMany({
      data: [
        message("INBOUND", "CUSTOMER"),
        message("INBOUND", "CUSTOMER"),
        message("OUTBOUND", "AI", "ai-1"),
        message("OUTBOUND", "AI", "notification:1"),
        message("OUTBOUND", "OWNER", "owner-1", "FAILED"),
      ],
    });
    await prisma.aiUsageEvent.createMany({
      data: [
        { costUsd: 0.5, latencyMs: 1_000, status: "OK" },
        { costUsd: null, latencyMs: 0, status: "OK" },
        { costUsd: 0, latencyMs: 0, status: "ERROR", errorCode: "http_500" },
      ].map((row) => ({
        ...row,
        tenantId: TENANT,
        kind: "REPLY",
        provider: "openai",
        model: "gpt-6-luna",
        inputTokens: 100,
        createdAt: at,
      })),
    });
  });

  afterAll(async () => {
    if (!prisma) return;
    await clean();
    await app.close();
    await prisma.$disconnect();
  });

  it("conta mensagens e custo por conta, no fuso pedido", async () => {
    await usage.refresh({ force: true });
    const report = await usage.usage({ ...query, tenantId: TENANT });
    expect(report.totals).toMatchObject({
      inbound: 2,
      aiReplies: 1,
      automated: 1,
      owner: 1,
      failed: 1,
      held: 1,
      conversations: 1,
      aiConversations: 1,
      calls: 3,
      errors: 1,
      unpriced: 1,
      costUsd: 0.5,
    });
    expect(report.series).toHaveLength(1);
    expect(report.series[0]).toMatchObject({
      bucket: "2026-12-28T11:00",
      inbound: 2,
      calls: 3,
    });
    expect(JSON.stringify(report)).not.toContain("texto que nunca sai");
  });

  // A retenção apaga as mensagens; sem isto o ano inteiro sumiria do gráfico.
  it("a contagem sobrevive à retenção e contar de novo não duplica", async () => {
    await prisma.message.deleteMany({ where: { tenantId: TENANT } });
    await usage.refresh({ force: true });
    await usage.refresh({ force: true });
    const { totals } = await usage.usage({ ...query, tenantId: TENANT });
    expect(totals).toMatchObject({ inbound: 2, aiReplies: 1 });
  });

  it("só a credencial da plataforma lê todos os negócios, e ela não abre conversa", async () => {
    expect(
      (await call("command", "/internal/platform/health")).statusCode,
    ).toBe(403);
    expect(
      (await call("platform", "/internal/platform/health")).statusCode,
    ).toBe(200);
    expect((await call("platform", "/internal/conversations")).statusCode).toBe(
      403,
    );
  });

  it("horários em botões nascem desligados, e só a administração liga (D-284)", async () => {
    await prisma.aiTenantConfig.create({
      data: { tenantId: TENANT, enabled: true },
    });
    const state = async () =>
      (
        await prisma.aiTenantConfig.findUnique({ where: { tenantId: TENANT } })
      )?.timeButtons;
    const change = (kind: "command" | "platform", tenantId: string) =>
      call(kind, "/internal/platform/time-buttons", {
        method: "PUT",
        payload: { tenantId, enabled: true },
      });

    expect(await state()).toBe(false);
    expect((await change("command", TENANT)).statusCode).toBe(403);
    expect((await change("platform", "sem-ia")).json()).toEqual({
      ok: true,
      applied: false,
    });
    expect((await change("platform", TENANT)).json()).toEqual({
      ok: true,
      applied: true,
    });
    expect(await state()).toBe(true);
    await prisma.aiTenantConfig.delete({ where: { tenantId: TENANT } });
  });

  it("conta suspensa não envia nem para exceção do sandbox, e reativar devolve a IA como estava", async () => {
    await prisma.aiTenantConfig.create({
      data: {
        tenantId: TENANT,
        enabled: true,
        sandboxEnabled: true,
        sandboxExceptionPhones: ["5511900000000"],
      },
    });
    const suspend = (suspended: boolean) =>
      call("platform", "/internal/platform/suspension", {
        method: "PUT",
        payload: { tenantId: TENANT, suspended },
      });
    const send = () =>
      tenantSandboxGate({ prisma, tenantId: TENANT }).decide("5511900000000");

    expect(await send()).toEqual({ deliver: true });
    expect((await suspend(true)).json()).toEqual({ ok: true, applied: true });
    await expect(send()).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
    await suspend(false);
    expect(await send()).toEqual({ deliver: true });
    expect(
      await prisma.aiTenantConfig.findUnique({ where: { tenantId: TENANT } }),
    ).toMatchObject({ enabled: true, suspendedAt: null });
  });
});
