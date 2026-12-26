// Primeiro import de propósito: fixa as variáveis da autenticação interna
// antes de `config/env.ts` ser avaliado (ver o próprio arquivo).
import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { AvenlyAvailability } from "../../src/modules/availability/avenly-availability.js";
import { AvenlyCalendarProvider } from "../../src/modules/integrations/avenly/provider.js";
import { registerManagementRoutes } from "../../src/modules/internal-api/routes.js";
import {
  deriveInternalToken,
  SERVICE_AUDIENCE,
} from "../../src/shared/auth/internal-credentials.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { TEST_INTERNAL_SERVICE_TOKEN } from "../unit/support/test-env.js";
import { resetTenant } from "./support/reset-tenant.js";

/**
 * Configurações da Agenda contra PostgreSQL real: o que a revisão de
 * 2026-12-25 achou gravando sem valer, apagando em silêncio ou prometendo um
 * dia que a oferta não dava.
 */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const describeWithDatabase = connectionString ? describe : describe.skip;

const tenantId = "configuracoes-agenda-a";
const timeZone = "America/Sao_Paulo";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let prisma: PrismaClient;
let app: FastifyInstance;
let serviceId = "";
let customerId = "";
let sequence = 0;

const token = deriveInternalToken(
  TEST_INTERNAL_SERVICE_TOKEN,
  "bff",
  SERVICE_AUDIENCE,
  "command",
);

async function patch(url: string, payload: Record<string, unknown>) {
  sequence += 1;
  const response = await app.inject({
    method: "PATCH",
    url,
    headers: {
      authorization: `Bearer ${token}`,
      "x-tenant-id": tenantId,
      "x-user-id": "owner-1",
      "x-request-id": `req-config-${sequence}`,
      "idempotency-key": `idem-config-${sequence}`,
      "content-type": "application/json",
    },
    payload,
  });
  return { status: response.statusCode, body: response.json() };
}

type Lead = [first: number] | [first: number, second: number] | [];
const saveReminders = (...leads: Lead) =>
  patch("/internal/reminder-settings", {
    rules: leads.map((leadMinutes, index) => ({
      slot: index === 0 ? "FIRST" : "SECOND",
      leadMinutes,
    })),
  });

const localDate = (instant: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(instant));

/** Atendimento manual às `startTime` de daqui a `days` dias, pelo caminho real. */
async function book(days: number, startTime: string) {
  sequence += 1;
  return new AvenlyCalendarProvider(
    prisma,
    tenantId,
    "owner-1",
    timeZone,
  ).createAppointment({
    source: "USER",
    serviceIds: [serviceId],
    date: localDate(Date.now() + days * DAY),
    startTime,
    customerId,
    stepMinutes: 30,
    idempotencyKey: `config-agenda-${sequence}`,
  });
}

/** "FIRST PENDING -1440", com a antecedência que o vencimento representa. */
async function reminders(appointmentId: string): Promise<string[]> {
  const appointment = await prisma.appointment.findUniqueOrThrow({
    where: { tenantId_id: { tenantId, id: appointmentId } },
  });
  const rows = await prisma.appointmentNotificationIntent.findMany({
    where: { tenantId, appointmentId },
    orderBy: { slot: "asc" },
  });
  return rows.map(
    (row) =>
      `${row.slot} ${row.state}${row.reason ? ` ${row.reason}` : ""} ${
        (row.dueAt.getTime() - appointment.startAt.getTime()) / 60_000
      }`,
  );
}

describeWithDatabase("configurações da Agenda contra PostgreSQL", () => {
  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    const [database] = await prisma.$queryRaw<
      Array<{ current_database: string }>
    >`SELECT current_database()`;
    expect(database.current_database).toMatch(/test/iu);
    app = Fastify();
    await registerManagementRoutes(app, prisma);
    app.setErrorHandler((error, _request, reply) =>
      reply
        .code(error instanceof AppError ? error.statusCode : 500)
        .send({ code: (error as AppError).code ?? String(error) }),
    );
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await resetTenant(prisma, tenantId);
    await prisma.reminderRule.deleteMany({ where: { tenantId } });
    await prisma.reminderSettings.deleteMany({ where: { tenantId } });
    await prisma.availabilityRule.deleteMany({ where: { tenantId } });
    await prisma.calendarSettings.deleteMany({ where: { tenantId } });
    await prisma.calendarSettings.create({
      data: { tenantId, source: "AVENLY", timezone: timeZone },
    });
    await prisma.availabilityRule.createMany({
      data: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        tenantId,
        dayOfWeek,
        startTime: new Date("1970-01-01T00:00:00.000Z"),
        endTime: new Date("1970-01-01T23:30:00.000Z"),
        active: true,
      })),
    });
    serviceId = (
      await prisma.service.create({
        data: {
          tenantId,
          name: "Manicure",
          durationMinutes: 30,
          priceType: "FIXED",
          price: 45,
          active: true,
        },
      })
    ).id;
    customerId = (
      await prisma.customer.create({
        data: { tenantId, name: "Ana", phone: "5511911112222" },
      })
    ).id;
  });

  describe("mudar os lembretes alcança quem já está marcada", () => {
    // Problema 10 da revisão: "Lembretes salvos.", e a agenda inteira seguia
    // com a antecedência velha e sem o segundo lembrete.
    it("troca a antecedência e cria o segundo lembrete dos atendimentos futuros", async () => {
      const { id } = await book(5, "12:00");
      expect(await reminders(id)).toEqual(["FIRST PENDING -1440"]);

      expect((await saveReminders(720, 120)).status).toBe(200);
      expect(await reminders(id)).toEqual([
        "FIRST PENDING -720",
        "SECOND PENDING -120",
      ]);
    });

    it("desligar dispensa os pendentes, e religar volta a valer para eles", async () => {
      const { id } = await book(5, "12:00");
      await saveReminders();
      expect(await reminders(id)).toEqual([
        "FIRST DISMISSED REMINDER_CONFIGURATION_CHANGED -1440",
      ]);
      await saveReminders(120);
      expect(await reminders(id)).toEqual(["FIRST PENDING -120"]);
    });

    it("quem marcou depois do prazo passa a receber quando o prazo encurta", async () => {
      await saveReminders(43_200);
      const { id } = await book(5, "12:00");
      expect(await reminders(id)).toEqual([
        "FIRST DISMISSED LEAD_ALREADY_PASSED -43200",
      ]);
      await saveReminders(1_440);
      expect(await reminders(id)).toEqual(["FIRST PENDING -1440"]);
    });

    it("prazo novo que já passou não tira o lembrete que ainda ia sair", async () => {
      const { id } = await book(5, "12:00");
      await saveReminders(43_200, 120);
      expect(await reminders(id)).toEqual([
        "FIRST PENDING -1440",
        "SECOND PENDING -120",
      ]);
    });

    it("RED: lembrete que já saiu não volta, nem o de atendimento cancelado", async () => {
      const sent = await book(5, "12:00");
      const cancelled = await book(5, "14:00");
      await prisma.appointmentNotificationIntent.updateMany({
        where: { tenantId, appointmentId: sent.id },
        data: { state: "SENT", sentAt: new Date(), settledAt: new Date() },
      });
      await new AvenlyCalendarProvider(
        prisma,
        tenantId,
        "owner-1",
        timeZone,
      ).cancelAppointment({ appointmentId: cancelled.id, source: "USER" } as never);

      await saveReminders(120);
      expect(await reminders(sent.id)).toEqual(["FIRST SENT -1440"]);
      expect(await reminders(cancelled.id)).toEqual([
        "FIRST CANCELLED APPOINTMENT_CANCELLED -1440",
      ]);
    });
  });

  it("recusa dois lembretes com a mesma antecedência: a cliente receberia a mesma mensagem duas vezes", async () => {
    const response = await saveReminders(1_440, 1_440);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("DUPLICATE_REMINDER_LEAD_MINUTES");
  });

  it("mudar só a antecedência não regrava os dias e horários (rules ausente)", async () => {
    // Problema 5: a tela de regras devolvia a semana lida ao abrir e desfazia
    // o que tinha sido mudado em outro aparelho.
    const before = await prisma.availabilityRule.findMany({
      where: { tenantId },
      orderBy: { dayOfWeek: "asc" },
    });
    const response = await patch("/internal/availability-settings", {
      timezone: timeZone,
      granularityMinutes: 15,
    });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ granularityMinutes: 15 });
    expect(response.body.data.rules).toHaveLength(7);
    expect(
      await prisma.availabilityRule.findMany({
        where: { tenantId },
        orderBy: { dayOfWeek: "asc" },
      }),
    ).toEqual(before);
  });

  it("fechar um dia conta os confirmados que continuam nele, e não mexe neles", async () => {
    const appointment = await book(5, "12:00");
    await book(6, "12:00");
    const weekday = new Date(
      `${localDate(Date.now() + 5 * DAY)}T00:00:00Z`,
    ).getUTCDay();
    const open = [0, 1, 2, 3, 4, 5, 6]
      .filter((dayOfWeek) => dayOfWeek !== weekday)
      .map((dayOfWeek) => ({
        dayOfWeek,
        startTime: "09:00",
        endTime: "19:00",
      }));

    const closed = await patch("/internal/availability-settings", {
      timezone: timeZone,
      rules: open,
    });
    expect(closed.body.data.confirmedOnClosedDays).toBe(1);
    expect(
      (
        await prisma.appointment.findUniqueOrThrow({
          where: { tenantId_id: { tenantId, id: appointment.id } },
        })
      ).status,
    ).toBe("CONFIRMED");

    // Salvar de novo, com o dia já fechado, não repete o aviso.
    const again = await patch("/internal/availability-settings", {
      timezone: timeZone,
      rules: open,
    });
    expect(again.body.data.confirmedOnClosedDays).toBe(0);
  });

  it("o último dia do limite vale inteiro, e o seguinte não vale", async () => {
    // Problema 3: contado em horas, o último dia só oferecia horários até a
    // hora em que a cliente perguntou.
    await prisma.calendarSettings.update({
      where: { tenantId },
      data: { maxLeadDays: 30 },
    });
    const slots = await new AvenlyAvailability(
      prisma,
      tenantId,
      timeZone,
    ).getAvailableSlots({
      serviceIds: [serviceId],
      startDate: localDate(Date.now() + 30 * DAY),
      days: 2,
      maxSlots: 200,
    });
    expect(slots).toHaveLength(47);
    expect(new Set(slots.map((slot) => slot.date))).toEqual(
      new Set([localDate(Date.now() + 30 * DAY)]),
    );
    expect(slots.at(-1)?.startTime).toBe("23:00");
  });
});
