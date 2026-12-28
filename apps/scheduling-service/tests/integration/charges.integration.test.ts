// Primeiro import de propósito: fixa as variáveis da autenticação interna
// antes de `config/env.ts` ser avaliado (ver o próprio arquivo).
import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { registerChargeRoutes } from "../../src/modules/charges/routes.js";
import {
  deriveInternalToken,
  SERVICE_AUDIENCE,
} from "../../src/shared/auth/internal-credentials.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { TEST_INTERNAL_SERVICE_TOKEN } from "../unit/support/test-env.js";

/** Cobranças (D-244) contra PostgreSQL real, pelas rotas internas. */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenant = "charges-tenant";
const other = "charges-other-tenant";

describe.skipIf(!connectionString)("cobranças", () => {
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let customerId: string;
  let appointmentId: string;

  async function call(
    method: "GET" | "PATCH" | "POST",
    url: string,
    payload?: object,
    as: { caller?: "ai-orchestrator" | "bff"; tenantId?: string } = {},
  ) {
    const token = deriveInternalToken(
      TEST_INTERNAL_SERVICE_TOKEN,
      as.caller ?? "bff",
      SERVICE_AUDIENCE,
      "command",
    );
    const response = await app.inject({
      method,
      url,
      payload,
      headers: {
        authorization: `Bearer ${token}`,
        "x-tenant-id": as.tenantId ?? tenant,
        "x-user-id": "owner-1",
        "x-request-id": "req-charge",
      },
    });
    const body = response.json<{
      data: Record<string, unknown>;
      error?: { code: string };
    }>();
    return { status: response.statusCode, data: body.data, code: body.error?.code };
  }

  async function clean() {
    for (const tenantId of [tenant, other]) {
      await prisma.charge.deleteMany({ where: { tenantId } });
      await prisma.activityLog.deleteMany({ where: { tenantId } });
      await prisma.appointment.deleteMany({ where: { tenantId } });
      await prisma.customer.deleteMany({ where: { tenantId } });
      await prisma.calendarSettings.deleteMany({ where: { tenantId } });
    }
  }

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    app = Fastify();
    await registerChargeRoutes(app, prisma);
    app.setErrorHandler((error, _request, reply) =>
      error instanceof AppError
        ? reply.code(error.statusCode).send({ error: { code: error.code } })
        : reply.code(500).send({ error: { code: (error as Error).message } }),
    );
  });
  afterAll(async () => {
    await clean();
    await app.close();
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await clean();
    await prisma.calendarSettings.create({
      data: { tenantId: tenant, source: "AVENLY", timezone: "America/Sao_Paulo" },
    });
    customerId = (
      await prisma.customer.create({
        data: { tenantId: tenant, name: "Ana Paula", phone: "11999990000" },
      })
    ).id;
    appointmentId = (
      await prisma.appointment.create({
        data: {
          tenantId: tenant,
          customerId,
          source: "USER",
          // 22h de segunda em São Paulo já é terça em UTC.
          startAt: new Date("2026-12-22T01:00:00.000Z"),
          endAt: new Date("2026-12-22T02:00:00.000Z"),
          status: "COMPLETED",
          title: "Manicure",
          createdBy: "owner-1",
        },
      })
    ).id;
  });

  const open = (extra: object = {}) =>
    call("POST", "/internal/charges", { appointmentId, amount: 80, ...extra });

  it("marca a dívida no atendimento e a lista com cliente, serviço e prazo", async () => {
    const created = await open({ dueDate: "2027-01-10", note: " paga no dia 10 " });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({
      amount: 80,
      appointmentDate: "2026-12-21",
      customerId,
      customerName: "Ana Paula",
      dueDate: "2027-01-10",
      note: "paga no dia 10",
      remaining: 80,
      services: ["Manicure"],
      status: "OPEN",
    });
    const list = await call("GET", `/internal/charges?customerId=${customerId}`);
    expect(list.data).toMatchObject({ total: 1, items: [{ id: created.data.id }] });
  });

  it("um atendimento tem uma cobrança só; quitada, ela pode voltar a valer", async () => {
    const first = await open();
    expect(await open()).toMatchObject({
      status: 409,
      code: "CHARGE_ALREADY_OPEN",
    });
    await call("POST", `/internal/charges/${first.data.id}/payments`, { amount: 80 });
    const again = await open({ amount: 30 });
    expect(again.data).toMatchObject({
      id: first.data.id,
      paidAmount: 0,
      remaining: 30,
      status: "OPEN",
    });
  });

  it("baixa em partes, quita no último centavo e nunca passa do valor", async () => {
    const { data } = await open({ amount: 80.1 });
    const pay = (amount: number) =>
      call("POST", `/internal/charges/${data.id}/payments`, { amount });
    expect((await pay(30.05)).data).toMatchObject({ remaining: 50.05, status: "OPEN" });
    expect(await pay(50.06)).toMatchObject({
      status: 409,
      code: "CHARGE_PAYMENT_ABOVE_REMAINING",
    });
    expect((await pay(50.05)).data).toMatchObject({ remaining: 0, status: "PAID" });
    expect(await pay(1)).toMatchObject({ status: 409, code: "CHARGE_NOT_OPEN" });
    expect((await call("GET", "/internal/charges")).data).toMatchObject({ total: 0 });
    expect((await call("GET", "/internal/charges?status=paid")).data).toMatchObject({
      total: 1,
    });
  });

  it("dois pagamentos ao mesmo tempo não somam", async () => {
    const { data } = await open();
    const results = await Promise.all(
      [1, 2].map(() =>
        call("POST", `/internal/charges/${data.id}/payments`, { amount: 80 }),
      ),
    );
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  });

  it("dívida sem atendimento, muda o prazo e cancela", async () => {
    const { data } = await call("POST", "/internal/charges", {
      customerId,
      amount: 45.5,
    });
    expect(data).toMatchObject({ appointmentId: null, services: [] });
    const url = `/internal/charges/${data.id}`;
    expect(
      (await call("PATCH", url, { dueDate: "2027-02-01", amount: 60 })).data,
    ).toMatchObject({ amount: 60, dueDate: "2027-02-01" });
    expect((await call("POST", `${url}/reminded`)).data).toMatchObject({
      remindCount: 1,
    });
    expect((await call("POST", `${url}/cancel`)).data).toMatchObject({
      status: "CANCELLED",
    });
  });

  it("a que vence primeiro vem no alto, e sem prazo por último", async () => {
    for (const dueDate of [null, "2027-03-01", "2027-01-01"]) {
      await call("POST", "/internal/charges", { customerId, amount: 10, dueDate });
    }
    const { data } = await call("GET", "/internal/charges");
    expect(
      (data.items as Array<{ dueDate: string | null }>).map((item) => item.dueDate),
    ).toEqual(["2027-01-01", "2027-03-01", null]);
  });

  it("recusa falta, valor inválido, a IA e o negócio de outra pessoa", async () => {
    await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "NO_SHOW" },
    });
    expect(await open()).toMatchObject({
      status: 409,
      code: "CHARGE_APPOINTMENT_NOT_ATTENDED",
    });
    const both = { appointmentId, customerId, amount: 10 };
    for (const body of [both, { customerId, amount: 0 }, { customerId, amount: 1.005 }]) {
      expect((await call("POST", "/internal/charges", body)).status).toBe(400);
    }
    expect(
      (await call("GET", "/internal/charges", undefined, { caller: "ai-orchestrator" }))
        .status,
    ).toBe(403);
    const { data } = await call("POST", "/internal/charges", { customerId, amount: 10 });
    expect(
      await call("POST", `/internal/charges/${data.id}/cancel`, undefined, {
        tenantId: other,
      }),
    ).toMatchObject({ status: 404 });
    expect(
      await call("POST", "/internal/charges", { customerId, amount: 10 }, {
        tenantId: other,
      }),
    ).toMatchObject({ status: 404 });
  });

  it("cada mudança entra na Atividade com o nome da cliente", async () => {
    const { data } = await open();
    await call("POST", `/internal/charges/${data.id}/payments`, { amount: 30 });
    await call("POST", `/internal/charges/${data.id}/payments`, { amount: 50 });
    const log = await prisma.activityLog.findMany({
      where: { tenantId: tenant },
      orderBy: { sequence: "asc" },
    });
    expect(log.map((row) => [row.action, row.entityLabel])).toEqual([
      ["charge.created", "Ana Paula"],
      ["charge.paid", "Ana Paula"],
      ["charge.settled", "Ana Paula"],
    ]);
  });
});
