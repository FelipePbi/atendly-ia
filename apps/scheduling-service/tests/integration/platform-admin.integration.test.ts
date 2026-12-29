// Primeiro import de propósito: fixa as variáveis da autenticação interna.
import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { registerChargeRoutes } from "../../src/modules/charges/routes.js";
import { registerPlatformRoutes } from "../../src/modules/platform/routes.js";
import {
  deriveInternalToken,
  type InternalUse,
  SERVICE_AUDIENCE,
} from "../../src/shared/auth/internal-credentials.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { TEST_INTERNAL_SERVICE_TOKEN } from "../unit/support/test-env.js";

/** Leitura da área administrativa (D-245) contra PostgreSQL real. */
const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenant = "platform-tenant";

describe.skipIf(!connectionString)("área administrativa", () => {
  let prisma: PrismaClient;
  let app: FastifyInstance;

  const get = (url: string, use: InternalUse, caller = "bff") =>
    app.inject({
      url,
      headers: {
        authorization: `Bearer ${deriveInternalToken(TEST_INTERNAL_SERVICE_TOKEN, caller, SERVICE_AUDIENCE, use)}`,
        "x-tenant-id": tenant,
        "x-user-id": "owner-1",
        "x-request-id": "req-platform",
      },
    });
  const clean = async () => {
    await prisma.appointment.deleteMany({ where: { tenantId: tenant } });
    await prisma.customer.deleteMany({ where: { tenantId: tenant } });
  };

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    app = Fastify();
    await registerPlatformRoutes(app, prisma);
    await registerChargeRoutes(app, prisma);
    app.setErrorHandler((error, _request, reply) =>
      reply
        .code(error instanceof AppError ? error.statusCode : 500)
        .send({ error: (error as Error).message }),
    );
    await clean();
    const customer = await prisma.customer.create({
      data: { tenantId: tenant, name: "Ana Paula", phone: "11999990000" },
    });
    const appointment = (
      source: "AI" | "USER" | "INTEGRATION",
      status: string,
    ) => ({
      tenantId: tenant,
      customerId: customer.id,
      source,
      status,
      title: "Manicure",
      createdBy: "owner-1",
      createdAt: new Date("2026-12-20T12:00:00.000Z"),
      // 22h do dia 21 em São Paulo já é dia 22 em UTC.
      startAt: new Date("2026-12-22T01:00:00.000Z"),
      endAt: new Date("2026-12-22T02:00:00.000Z"),
    });
    await prisma.appointment.createMany({
      data: [
        appointment("AI", "COMPLETED"),
        appointment("USER", "COMPLETED"),
        appointment("USER", "CONFIRMED"),
        appointment("INTEGRATION", "CANCELLED"),
      ],
    });
  });
  afterAll(async () => {
    await clean();
    await app.close();
    await prisma.$disconnect();
  });

  const usageUrl = `/internal/platform/usage?from=2026-12-15T03:00:00.000Z&to=2026-12-29T03:00:00.000Z&bucket=day&timeZone=America/Sao_Paulo&tenantId=${tenant}`;

  it("conta marcados por origem e clientes atendidas, sem dado de cliente", async () => {
    const response = await get(usageUrl, "platform");
    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.totals).toMatchObject({
      // O importado veio pronto de outro sistema: não conta como marcado.
      bookedByAi: 1,
      bookedByOwner: 2,
      completed: 2,
      // Duas visitas da mesma cliente são uma cliente atendida.
      customersServed: 1,
    });
    expect(data.servedSeries).toEqual([
      { bucket: "2026-12-21", completed: 2, customersServed: 1 },
    ]);
    expect(data.customerTenants).toEqual([{ tenantId: tenant, customers: 1 }]);
    expect(response.body).not.toContain("Ana Paula");
    expect(response.body).not.toContain("999990000");
  });

  it("saúde e contas com horário marcado pela IA respondem", async () => {
    const health = await get("/internal/platform/health", "platform");
    expect(health.json().data.database.sizeBytes).toBeGreaterThan(0);
    const booked = await get("/internal/platform/ai-booked-tenants", "platform");
    expect(booked.json().data.tenantIds).toContain(tenant);
  });

  it("a credencial comum não lê todos os negócios, e a da plataforma não abre rota de negócio", async () => {
    expect((await get(usageUrl, "command")).statusCode).toBe(401);
    expect(
      (await get(usageUrl, "command", "ai-orchestrator")).statusCode,
    ).toBe(401);
    expect((await get("/internal/charges", "platform")).statusCode).toBe(401);
  });
});
