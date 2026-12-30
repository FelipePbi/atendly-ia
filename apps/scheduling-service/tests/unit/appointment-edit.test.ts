import { describe, expect, it } from "vitest";

import { ownerGranularity } from "../../src/modules/availability/avenly-availability.js";
import { moveBlockOccurrence } from "../../src/modules/calendar/block-series.js";
import { CalendarService } from "../../src/modules/calendar/calendar-service.js";
import { localDateTimeToInstant } from "../../src/shared/date-time/calendar-date-time.js";
import { createDatabaseDouble } from "./support/database-double.js";

/**
 * D-236 (pedido de 2026-12-27) — editar o que já está na agenda: serviços,
 * duração, dia e hora de um atendimento, e o bloqueio inteiro. Antes, trocar um
 * serviço pedia cancelar e marcar de novo.
 */

const tenantId = "tenant-a";
const timeZone = "America/Sao_Paulo";
const context = { tenantId, userId: "user-1", requestId: "request-1" };
const serviceId = "service-corte";
const otherServiceId = "service-escova";
const customerId = "customer-ana";

function futureDate(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function databaseTime(value: string): Date {
  return new Date(`1970-01-01T${value}:00.000Z`);
}

function setup() {
  const database = createDatabaseDouble();
  const { tables } = database;
  tables.calendarSettings.rows.push({
    id: tenantId,
    tenantId,
    source: "AVENLY",
    timezone: timeZone,
    minLeadMinutes: 0,
    maxLeadDays: 90,
    granularityMinutes: 15,
    customerChangeMinNoticeMinutes: 0,
  });
  for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
    tables.availabilityRule.rows.push({
      id: `rule-${dayOfWeek}`,
      tenantId,
      dayOfWeek,
      startTime: databaseTime("08:00"),
      endTime: databaseTime("18:00"),
      active: true,
    });
  }
  for (const [id, name, durationMinutes] of [
    [serviceId, "Corte", 40],
    [otherServiceId, "Escova", 30],
  ] as const) {
    tables.service.rows.push({
      id,
      tenantId,
      name,
      durationMinutes,
      priceType: "FIXED",
      price: 50,
      active: true,
      needsReview: false,
      colorToken: null,
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      recurrenceIntervalDays: 7,
    });
  }
  tables.customer.rows.push({
    id: customerId,
    tenantId,
    name: "Ana",
    phone: "+5511999990000",
    normalizedPhone: "5511999990000",
  });
  return {
    database,
    calendar: new CalendarService(database.client as never),
  };
}

const date = futureDate(7);

function createInput(overrides: Record<string, unknown> = {}) {
  return {
    serviceIds: [serviceId],
    date,
    startTime: "09:00",
    customerId,
    stepMinutes: 15,
    idempotencyKey: `key-${Math.random()}`,
    source: "USER" as const,
    ...overrides,
  };
}

function editInput(
  appointmentId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    appointmentId,
    date,
    startTime: "09:00",
    services: [{ serviceId }],
    source: "USER" as const,
    idempotencyKey: `key-edit-${Math.random()}`,
    ...overrides,
  };
}

/** Atendimento de outra pessoa ocupando `[start, end)` no mesmo dia. */
function occupy(
  database: ReturnType<typeof setup>["database"],
  start: string,
  end: string,
) {
  database.tables.appointment.rows.push({
    id: `neighbor-${start}`,
    tenantId,
    customerId,
    source: "USER",
    status: "CONFIRMED",
    startAt: localDateTimeToInstant(date, start, timeZone),
    endAt: localDateTimeToInstant(date, end, timeZone),
    bufferBeforeMinutesSnapshot: 0,
    bufferAfterMinutesSnapshot: 0,
  });
}

describe("editar atendimento (D-236)", () => {
  it("troca o serviço: fim, preço e histórico novos; a cliente precisa saber", async () => {
    const { calendar, database } = setup();
    const created = await calendar.createAppointment(context, createInput());
    const version = database.tables.appointment.rows[0]
      .notifiableVersion as number;

    const updated = await calendar.editAppointment(
      context,
      editInput(created.id, { services: [{ serviceId: otherServiceId }] }),
    );

    expect(updated).toMatchObject({ startTime: "09:00", endTime: "09:30" });
    expect(updated.services.map((service) => service.name)).toEqual(["Escova"]);
    expect(database.tables.appointment.rows[0].notifiableVersion).not.toBe(
      version,
    );
    const activity = database.tables.activityLog.rows.find(
      (row) => row.action === "appointment.services_changed",
    );
    expect(activity?.changes).toEqual([
      { field: "services", before: "Corte", after: "Escova" },
    ]);
  });

  it("quem fica mantém o preço combinado e a duração ajustada, mesmo se o catálogo mudou", async () => {
    const { calendar, database } = setup();
    const created = await calendar.createAppointment(
      context,
      createInput({ serviceDurations: [{ serviceId, durationMinutes: 60 }] }),
    );
    Object.assign(
      database.tables.service.rows.find((row) => row.id === serviceId)!,
      { active: false, price: 999 },
    );

    const updated = await calendar.editAppointment(
      context,
      editInput(created.id, {
        services: [{ serviceId }, { serviceId: otherServiceId }],
      }),
    );

    expect(updated).toMatchObject({ endTime: "10:30", totalPrice: 100 });
    expect(
      updated.services.find((service) => service.serviceId === serviceId),
    ).toMatchObject({ durationMinutes: 60, price: 50 });
  });

  it("muda serviço e hora num ato só, e a presença confirmada deixa de valer", async () => {
    const { calendar, database } = setup();
    const created = await calendar.createAppointment(context, createInput());
    database.tables.appointment.rows[0].presenceConfirmedAt = new Date();

    const updated = await calendar.editAppointment(
      context,
      editInput(created.id, {
        services: [{ serviceId: otherServiceId }],
        startTime: "10:15",
      }),
    );

    expect(updated).toMatchObject({
      startTime: "10:15",
      endTime: "10:45",
      presenceConfirmedAt: null,
    });
    expect(
      database.tables.appointmentEvent.rows.map((row) => row.type),
    ).toEqual(["CREATED", "RESCHEDULED", "SERVICES_CHANGED"]);
  });

  it("crescer sobre outro atendimento é recusado sem mudar nada; com motivo, encaixa", async () => {
    const { calendar, database } = setup();
    const created = await calendar.createAppointment(context, createInput());
    occupy(database, "09:45", "10:30");
    const services = [{ serviceId }, { serviceId: otherServiceId }];

    await expect(
      calendar.editAppointment(context, editInput(created.id, { services })),
    ).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE" });
    expect(database.tables.appointmentItem.rows).toHaveLength(1);

    const forced = await calendar.editAppointment(
      context,
      editInput(created.id, {
        services,
        overlapOverride: true,
        overlapOverrideReason: "Combinado",
      }),
    );
    expect(forced.endTime).toBe("10:10");
  });

  it("a IA não edita, e falta ou cancelado também não", async () => {
    const { calendar, database } = setup();
    const created = await calendar.createAppointment(context, createInput());
    await expect(
      calendar.editAppointment(
        context,
        editInput(created.id, { source: "AI" }),
      ),
    ).rejects.toMatchObject({ code: "APPOINTMENT_EDIT_NOT_ALLOWED" });
    for (const status of ["CANCELLED", "NO_SHOW"]) {
      database.tables.appointment.rows[0].status = status;
      await expect(
        calendar.editAppointment(context, editInput(created.id)),
      ).rejects.toMatchObject({ code: "APPOINTMENT_EDIT_INVALID" });
    }
  });
});

describe("editar o que já aconteceu (D-257)", () => {
  const yesterday = futureDate(-1);
  const both = [{ serviceId }, { serviceId: otherServiceId }];

  /** Atendimento de ontem, já concluído pela varredura. */
  async function done(startTime = "09:00", status = "COMPLETED") {
    const context_ = setup();
    const { calendar, database } = context_;
    const created = await calendar.createAppointment(
      context,
      createInput({ date: yesterday, startTime, overlapOverride: true }),
    );
    database.tables.appointment.rows[0].status = status;
    return { ...context_, id: created.id };
  }
  const edit = (id: string, overrides: Record<string, unknown> = {}) =>
    editInput(id, { date: yesterday, services: both, ...overrides });

  it("o serviço a mais entra com preço, o total soma e ele continua concluído", async () => {
    const { calendar, database, id } = await done();
    const updated = await calendar.editAppointment(
      context,
      edit(id, { notifyCustomer: true }),
    );
    expect(updated).toMatchObject({
      endTime: "10:10",
      status: "COMPLETED",
      totalPrice: 100,
    });
    // A cliente já foi atendida: nada sai para ela.
    expect(database.tables.appointmentNotificationIntent.rows).toEqual([]);
  });

  it("fora do expediente não atrapalha; o passado não é uma marcação nova", async () => {
    const { calendar, id } = await done("21:00");
    await expect(
      calendar.editAppointment(context, edit(id, { startTime: "21:00" })),
    ).resolves.toMatchObject({ endTime: "22:10" });
  });

  it("em cima de outro atendimento avisa, e a decisão basta, sem motivo", async () => {
    const { calendar, database, id } = await done();
    database.tables.appointment.rows.push({
      ...database.tables.appointment.rows[0],
      id: "neighbor",
      startAt: localDateTimeToInstant(yesterday, "09:45", timeZone),
      endAt: localDateTimeToInstant(yesterday, "10:30", timeZone),
    });
    await expect(
      calendar.editAppointment(context, edit(id)),
    ).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE" });
    await expect(
      calendar.editAppointment(context, edit(id, { overlapOverride: true })),
    ).resolves.toMatchObject({ endTime: "10:10" });
  });

  it("a falta de outra cliente não ocupa o horário", async () => {
    const { calendar, database, id } = await done();
    database.tables.appointment.rows.push({
      ...database.tables.appointment.rows[0],
      id: "neighbor",
      status: "NO_SHOW",
      startAt: localDateTimeToInstant(yesterday, "09:45", timeZone),
      endAt: localDateTimeToInstant(yesterday, "10:30", timeZone),
    });
    await expect(
      calendar.editAppointment(context, edit(id)),
    ).resolves.toMatchObject({ endTime: "10:10" });
  });

  it("grava o valor cobrado junto, com o evento de valor", async () => {
    const { calendar, database, id } = await done();
    const updated = await calendar.editAppointment(
      context,
      edit(id, { finalValue: 90 }),
    );
    expect(updated.finalValue).toBe(90);
    expect(
      database.tables.appointmentEvent.rows.map((row) => row.type),
    ).toContain("FINAL_VALUE_SET");
  });

  it("concluído não troca de dia nem vai para o futuro", async () => {
    const { calendar, id } = await done();
    await expect(
      calendar.editAppointment(context, edit(id, { date })),
    ).rejects.toMatchObject({ code: "APPOINTMENT_COMPLETED_DATE_LOCKED" });
  });

  it("marcado para a frente não vai para o passado sem aviso", async () => {
    const { calendar } = setup();
    const created = await calendar.createAppointment(context, createInput());
    await expect(
      calendar.editAppointment(
        context,
        editInput(created.id, { date: yesterday }),
      ),
    ).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE" });
  });
});

describe("passo de 15 minutos para quem marca pelo app (D-236)", () => {
  it.each([
    [30, 15],
    [60, 15],
    [15, 15],
    [20, 5],
    [10, 5],
  ])("grade de %i min vira passo de %i", (configured, step) => {
    expect(ownerGranularity(configured)).toBe(step);
  });

  it("a profissional marca às 9h15 numa grade de 30; a IA continua na grade", async () => {
    const { calendar, database } = setup();
    database.tables.calendarSettings.rows[0].granularityMinutes = 30;
    const booked = await calendar.createAppointment(
      context,
      createInput({ startTime: "09:15" }),
    );
    expect(booked.startTime).toBe("09:15");
    await expect(
      calendar.createAppointment(
        context,
        createInput({ source: "AI", startTime: "11:15" }),
      ),
    ).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE" });
  });
});

describe("editar bloqueio (D-236)", () => {
  it("muda horário, título e tipo da mesma linha; o que não veio fica", async () => {
    const { database } = setup();
    const at = (time: string) => localDateTimeToInstant(date, time, timeZone);
    database.tables.timeBlock.rows.push({
      id: "block-1",
      tenantId,
      startAt: at("12:00"),
      endAt: at("13:00"),
      kind: "BLOCK",
      title: "Almoço",
      reason: "Todo dia",
      seriesId: null,
    });

    await moveBlockOccurrence(database.client as never, {
      tenantId,
      timeZone,
      id: "block-1",
      startAt: at("12:30"),
      endAt: at("14:00"),
      kind: "PERSONAL",
      title: "Dentista",
    });

    expect(database.tables.timeBlock.rows).toHaveLength(1);
    expect(database.tables.timeBlock.rows[0]).toMatchObject({
      startAt: at("12:30"),
      endAt: at("14:00"),
      kind: "PERSONAL",
      reason: "Todo dia",
      title: "Dentista",
    });
  });
});
