import type { PrismaClient } from "../../generated/prisma/client.js";
import {
  addDays,
  instantToLocalDateTime,
  localDateTimeToInstant,
} from "../../shared/date-time/calendar-date-time.js";
import {
  agreementCents,
  appointmentValueCents,
  endOf,
  FORGOTTEN_AFTER_MS,
  type RevenueAppointmentRow,
  type RevenuePeriod,
  revenuePeriodRange,
} from "./revenue-report.js";

/**
 * Os atendimentos por trás dos números do Faturamento (D-179): ao tocar em
 * "Faltas e cancelamentos" ou no aviso de "atendimentos concluídos sem
 * valor", a profissional vê quais foram, quem marcou e quem cancelou ou
 * registrou a falta — a IA, você, a conclusão automática ou a importação —,
 * com o motivo escrito quando houver.
 */

export const REVENUE_APPOINTMENT_KINDS = [
  "cancelled",
  "no_show",
  "unvalued",
  "ai_booked",
] as const;
export type RevenueAppointmentKind = (typeof REVENUE_APPOINTMENT_KINDS)[number];

/** Uma leitura nunca traz mais que isto; `total` diz quantos havia. */
export const REVENUE_APPOINTMENTS_LIMIT = 200;

/** Por que um concluído não tem valor. */
export type UnvaluedReason =
  "ON_REQUEST" | "STARTING_AT" | "NOT_INFORMED" | "UNLISTED";

export interface RevenueAppointmentItem {
  id: string;
  /** Dia e hora no fuso do negócio. */
  date: string;
  time: string;
  customerId: string;
  customerName: string | null;
  services: string[];
  /** Valor do acordo (o que deixou de entrar); nulo sem preço fixo. */
  amount: number | null;
  /** Quem marcou: `AI`, `USER` ou `INTEGRATION`. */
  bookedBy: string;
  /** Quem cancelou ou registrou a falta; nulo quando não há registro. */
  changedBy: string | null;
  /** O motivo escrito no cancelamento ou na falta, quando houver. */
  note: string | null;
  /** `CONFIRMED` ainda vai acontecer; os demais dizem o que houve. */
  status: string;
  /** Só em `unvalued`: por que ficou sem valor. */
  unvaluedReason: UnvaluedReason | null;
}

export interface RevenueAppointmentList {
  kind: RevenueAppointmentKind;
  start: string;
  end: string;
  total: number;
  items: RevenueAppointmentItem[];
}

export interface RevenueAppointmentRowWithChange extends RevenueAppointmentRow {
  id: string;
  /** Último evento de cancelamento ou falta, se houver. */
  change: { source: string; reason: string | null } | null;
}

const STATUSES_BY_KIND = {
  cancelled: ["CANCELLED"],
  no_show: ["NO_SHOW"],
  unvalued: ["COMPLETED"],
  // O mesmo recorte de "O que a IA fez por você": o que já aconteceu e o que
  // está pela frente (D-241).
  ai_booked: ["CONFIRMED", "COMPLETED"],
} as const satisfies Record<RevenueAppointmentKind, readonly string[]>;

export function unvaluedReasonOf(row: RevenueAppointmentRow): UnvaluedReason {
  if (row.items.length === 0) return "UNLISTED";
  for (const item of row.items) {
    if (item.priceType === "ON_REQUEST") return "ON_REQUEST";
    if (item.priceType === "STARTING_AT") return "STARTING_AT";
    if (item.priceType === "NOT_INFORMED") return "NOT_INFORMED";
  }
  return "NOT_INFORMED";
}

export function buildRevenueAppointmentList(
  rows: readonly RevenueAppointmentRowWithChange[],
  input: {
    kind: RevenueAppointmentKind;
    period: RevenuePeriod;
    date: string;
    timeZone: string;
    now?: Date;
  },
): RevenueAppointmentList {
  const range = revenuePeriodRange(input.period, input.date);
  const statuses: readonly string[] = STATUSES_BY_KIND[input.kind];
  const now = (input.now ?? new Date()).getTime();
  const matching = rows
    .filter((row) => {
      if (!statuses.includes(row.status)) return false;
      const date = instantToLocalDateTime(row.startAt, input.timeZone).date;
      if (date < range.start || date >= range.end) return false;
      if (input.kind === "unvalued") return appointmentValueCents(row) === null;
      if (input.kind !== "ai_booked") return true;
      return (
        row.source === "AI" &&
        // O confirmado esquecido também fica fora da conta do cartão.
        (row.status !== "CONFIRMED" ||
          now - endOf(row).getTime() <= FORGOTTEN_AFTER_MS)
      );
    })
    .sort((a, b) => {
      const ahead = (row: RevenueAppointmentRow) =>
        input.kind === "ai_booked" && row.status === "CONFIRMED";
      // Primeiro o que vem pela frente, do mais próximo; depois o que já foi.
      if (ahead(a) !== ahead(b)) return ahead(a) ? -1 : 1;
      const order = a.startAt.getTime() - b.startAt.getTime();
      return ahead(a) ? order : -order;
    });

  return {
    kind: input.kind,
    start: range.start,
    end: addDays(range.end, -1),
    total: matching.length,
    items: matching.slice(0, REVENUE_APPOINTMENTS_LIMIT).map((row) => {
      const local = instantToLocalDateTime(row.startAt, input.timeZone);
      // Do que a IA marcou vale o mesmo valor do cartão, já com o valor final.
      const agreement =
        input.kind === "ai_booked"
          ? appointmentValueCents(row)
          : agreementCents(row);
      const changed = input.kind === "cancelled" || input.kind === "no_show";
      return {
        id: row.id,
        date: local.date,
        time: local.time,
        customerId: row.customerId,
        customerName: row.customerName,
        services: row.items.map((item) => item.serviceName),
        amount:
          input.kind === "unvalued" || agreement === null
            ? null
            : agreement / 100,
        bookedBy: row.source ?? "USER",
        changedBy: changed ? (row.change?.source ?? null) : null,
        note: changed ? (row.change?.reason ?? null) : null,
        status: row.status,
        unvaluedReason:
          input.kind === "unvalued" ? unvaluedReasonOf(row) : null,
      };
    }),
  };
}

export async function loadRevenueAppointmentList(
  prisma: PrismaClient,
  tenantId: string,
  input: {
    kind: RevenueAppointmentKind;
    period: RevenuePeriod;
    date: string;
    timeZone: string;
  },
): Promise<RevenueAppointmentList> {
  const range = revenuePeriodRange(input.period, input.date);
  const eventType = input.kind === "no_show" ? "NO_SHOW" : "CANCELLED";
  const rows = await prisma.appointment.findMany({
    where: {
      tenantId,
      status: { in: [...STATUSES_BY_KIND[input.kind]] },
      ...(input.kind === "ai_booked" ? { source: "AI" as const } : {}),
      startAt: {
        gte: localDateTimeToInstant(range.start, "00:00", input.timeZone),
        lt: localDateTimeToInstant(range.end, "00:00", input.timeZone),
      },
    },
    select: {
      id: true,
      status: true,
      startAt: true,
      endAt: true,
      source: true,
      customerId: true,
      finalValue: true,
      customer: { select: { name: true } },
      events: {
        where: { type: eventType },
        orderBy: [{ occurredAt: "desc" }, { sequence: "desc" }],
        select: { source: true, reason: true },
        take: 1,
      },
      items: {
        orderBy: { createdAt: "asc" },
        select: {
          serviceId: true,
          serviceNameSnapshot: true,
          priceTypeSnapshot: true,
          priceSnapshot: true,
          service: { select: { name: true } },
        },
      },
    },
  });
  return buildRevenueAppointmentList(
    rows.map((row) => ({
      id: row.id,
      status: row.status,
      startAt: row.startAt,
      endAt: row.endAt,
      source: row.source,
      customerId: row.customerId,
      customerName: row.customer.name,
      finalValue: row.finalValue,
      change: row.events[0]
        ? { source: row.events[0].source, reason: row.events[0].reason }
        : null,
      items: row.items.map((item) => ({
        serviceId: item.serviceId,
        serviceName: item.service.name || item.serviceNameSnapshot,
        colorToken: null,
        priceType: item.priceTypeSnapshot,
        price: item.priceSnapshot,
      })),
    })),
    input,
  );
}
