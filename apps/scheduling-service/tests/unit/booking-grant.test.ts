/**
 * Horário liberado pela profissional para um caso (D-237) e o que a cliente
 * mudou pela IA (D-238), pedidos de 2026-12-27.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listCustomerAppointmentChanges } from "../../src/modules/appointments/appointment-event-service.js";
import { AvenlyAvailability } from "../../src/modules/availability/avenly-availability.js";
import { createDatabaseDouble } from "./support/database-double.js";

const tenantId = "tenant-a";
const timeZone = "America/Sao_Paulo";
const DAY = "2027-01-11"; // segunda-feira
const at = (time: string) => new Date(`${DAY}T${time}:00.000-03:00`);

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
    granularityMinutes: 30,
  });
  tables.availabilityRule.rows.push({
    id: "rule",
    tenantId,
    dayOfWeek: 1,
    startTime: new Date("1970-01-01T09:00:00.000Z"),
    endTime: new Date("1970-01-01T18:00:00.000Z"),
    active: true,
  });
  tables.service.rows.push({
    id: "service",
    tenantId,
    name: "Corte",
    durationMinutes: 60,
    priceType: "FIXED",
    price: 100,
    active: true,
    needsReview: false,
    colorToken: null,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    recurrenceIntervalDays: null,
  });
  const search = (grant: { startAt: Date } | null) =>
    new AvenlyAvailability(
      database.client as never,
      tenantId,
      timeZone,
      grant,
    ).getAvailableSlots({
      days: 1,
      serviceIds: ["service"],
      maxSlots: 100,
      startDate: DAY,
    } as never);
  return { search, tables };
}

const starts = (slots: Array<{ startTime: string }>) =>
  slots.map((slot) => slot.startTime);

describe("horário liberado para um caso", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: at("08:00"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("abre só aquele início, e só para quem o apresenta", async () => {
    const { search } = setup();
    expect(starts(await search(null))).not.toContain("20:00");
    const granted = starts(await search({ startAt: at("20:00") }));
    expect(granted).toContain("20:00");
    expect(granted.filter((time) => time >= "18:00")).toEqual(["20:00"]);
  });

  it("passa por cima do bloqueio dela, nunca de outro atendimento", async () => {
    const { search, tables } = setup();
    tables.timeBlock.rows.push({
      id: "block",
      tenantId,
      startAt: at("18:00"),
      endAt: at("23:00"),
    });
    expect(starts(await search({ startAt: at("20:00") }))).toContain("20:00");
    tables.appointment.rows.push({
      id: "other",
      tenantId,
      status: "CONFIRMED",
      startAt: at("20:30"),
      endAt: at("21:00"),
      bufferBeforeMinutesSnapshot: 0,
      bufferAfterMinutesSnapshot: 0,
    });
    expect(starts(await search({ startAt: at("20:00") }))).not.toContain(
      "20:00",
    );
  });

  it("hora que já passou não volta, e horário normal não se repete", async () => {
    const { search } = setup();
    expect(starts(await search({ startAt: at("07:00") }))).not.toContain(
      "07:00",
    );
    const normal = starts(await search({ startAt: at("10:00") }));
    expect(normal.filter((time) => time === "10:00")).toHaveLength(1);
  });
});

describe("novidades das clientes", () => {
  it("traz só o que a cliente mudou pela IA, com quem, o quê e quando", async () => {
    const findMany = vi.fn(async (_: unknown) => [
      {
        id: "event-1",
        appointmentId: "appt-1",
        type: "PRESENCE_CONFIRMED",
        occurredAt: at("08:00"),
        sequence: 7n,
        appointment: {
          customer: { name: "Ana" },
          items: [{ serviceNameSnapshot: "Corte" }],
          startAt: at("10:00"),
          title: null,
        },
      },
    ]);
    const page = await listCustomerAppointmentChanges(
      { appointmentEvent: { findMany } } as never,
      tenantId,
      { afterSequence: "3" },
    );
    expect(findMany.mock.calls[0][0]).toMatchObject({
      where: {
        sequence: { gt: 3n },
        source: "AI",
        type: { in: ["CANCELLED", "PRESENCE_CONFIRMED", "RESCHEDULED"] },
      },
    });
    expect(page.items[0]).toMatchObject({
      customerName: "Ana",
      sequence: "7",
      service: "Corte",
      type: "PRESENCE_CONFIRMED",
    });
  });
});
