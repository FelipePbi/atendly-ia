import type { PrismaClient } from "../../generated/prisma/client.js";
import { instantToLocalDateTime } from "../../shared/date-time/calendar-date-time.js";
import { rescheduleEvents } from "./loyalty-ledger.js";
import { promisedDate, returnedOnTime } from "./loyalty-rules.js";

/**
 * Onde cada cartão aberto chega com os horários já marcados (D-247). É conta
 * de leitura: nada aqui dá selo.
 */
export interface CardProjection {
  cardId: string;
  customerId: string;
  customerName: string | null;
  stamps: number;
  stampsRequired: number;
  onTimeBonus: number;
  rewardName: string;
  rewardServiceId: string | null;
  rewardAmount: number | null;
  lastStampDate: string;
  nextVisitDate: string | null;
  completesOn: string | null;
  completingAppointmentId: string | null;
  /** Selos do cartão depois de cada horário marcado que dá selo. */
  stampsAfter: Map<string, number>;
}

export async function projectCards(
  prisma: PrismaClient,
  input: {
    tenantId: string;
    timeZone: string;
    /** Só estas donas; sem lista, todas. */
    holderIds?: string[];
    until: Date;
  },
): Promise<CardProjection[]> {
  const { tenantId, timeZone } = input;
  const cards = await prisma.loyaltyCard.findMany({
    where: {
      tenantId,
      status: "OPEN",
      ...(input.holderIds ? { customerId: { in: input.holderIds } } : {}),
      customer: { loyaltyOptOutAt: null },
    },
    include: {
      program: true,
      customer: { select: { name: true, loyaltyReturnedAt: true } },
      entries: {
        where: { voidedAt: null },
        select: { quantity: true, visitDate: true },
      },
    },
  });
  if (cards.length === 0) return [];

  const relations = await prisma.customerRelation.findMany({
    where: {
      tenantId,
      relatedCustomerId: { in: cards.map((card) => card.customerId) },
      status: "CONFIRMED",
    },
    select: { customerId: true, relatedCustomerId: true },
  });
  const holderOf = new Map([
    ...cards.map((card) => [card.customerId, card.customerId] as const),
    ...relations.map(
      (row) => [row.customerId, row.relatedCustomerId] as const,
    ),
  ]);
  const local = (instant: Date) =>
    instantToLocalDateTime(instant, timeZone).date;

  // Horários que ainda vão virar selo: os marcados e os de hoje já concluídos.
  const upcoming = await prisma.appointment.findMany({
    where: {
      tenantId,
      customerId: { in: [...holderOf.keys()] },
      status: { in: ["CONFIRMED", "COMPLETED"] },
      loyaltyCheckedAt: null,
      startAt: {
        gte: new Date(
          Math.min(...cards.map((card) => card.program.activatedAt.getTime())),
        ),
        lte: input.until,
      },
    },
    select: {
      id: true,
      customerId: true,
      startAt: true,
      status: true,
      items: {
        select: {
          id: true,
          serviceId: true,
          service: { select: { recurrenceIntervalDays: true } },
        },
      },
      events: {
        where: { type: "RESCHEDULED" },
        select: { source: true, before: true, after: true },
        orderBy: { sequence: "asc" },
      },
      loyaltyReward: { select: { itemId: true } },
    },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
  });
  const attended = [...new Set(upcoming.map((row) => row.customerId))];
  // Conta também a visita anterior à Fidelidade.
  const history = await prisma.appointmentItem.findMany({
    where: {
      tenantId,
      appointment: {
        customerId: { in: attended },
        status: "COMPLETED",
        id: { notIn: upcoming.map((row) => row.id) },
      },
    },
    select: {
      serviceId: true,
      appointment: { select: { customerId: true, startAt: true } },
    },
  });
  const lastVisit = new Map<string, Map<string, string>>();
  const remember = (customerId: string, serviceId: string, date: string) => {
    const mine = lastVisit.get(customerId) ?? new Map<string, string>();
    if ((mine.get(serviceId) ?? "") < date) mine.set(serviceId, date);
    lastVisit.set(customerId, mine);
  };
  for (const item of history) {
    remember(
      item.appointment.customerId,
      item.serviceId,
      local(item.appointment.startAt),
    );
  }

  const states = new Map(
    cards.map((card) => {
      const visits = card.entries.flatMap((entry) => entry.visitDate ?? []);
      const projection: CardProjection = {
        cardId: card.id,
        customerId: card.customerId,
        customerName: card.customer.name,
        stamps: card.entries.reduce((sum, entry) => sum + entry.quantity, 0),
        stampsRequired: card.program.stampsRequired,
        onTimeBonus: card.program.onTimeBonus,
        rewardName: card.program.rewardName,
        rewardServiceId: card.program.rewardServiceId,
        rewardAmount: card.program.rewardAmount?.toNumber() ?? null,
        lastStampDate: visits.sort().at(-1) ?? local(card.openedAt),
        nextVisitDate: null,
        completesOn: null,
        completingAppointmentId: null,
        stampsAfter: new Map(),
      };
      const state = {
        card,
        projection,
        reached: projection.stamps,
        /** Uma visita por pessoa por dia, como no extrato. */
        days: new Set<string>(),
      };
      return [card.customerId, state] as const;
    }),
  );

  for (const visit of upcoming) {
    const state = states.get(holderOf.get(visit.customerId) as string);
    if (!state) continue;
    const { card, projection } = state;
    const date = local(visit.startAt);
    if (visit.status === "CONFIRMED") projection.nextVisitDate ??= date;
    const paid = visit.items.filter(
      (item) => item.id !== visit.loyaltyReward?.itemId,
    );
    const { eligibleServiceIds, activatedAt, onTimeBonus } = card.program;
    const all = eligibleServiceIds.length === 0;
    const counts =
      visit.items.length === 0
        ? all
        : paid.some((item) => all || eligibleServiceIds.includes(item.serviceId));
    const day = `${visit.customerId}:${date}`;
    const since = card.customer.loyaltyReturnedAt;
    if (
      counts &&
      !state.days.has(day) &&
      visit.startAt >= activatedAt &&
      (!since || visit.startAt >= since)
    ) {
      state.days.add(day);
      const onTime = returnedOnTime({
        promised: promisedDate(date, rescheduleEvents(visit.events)),
        serviceIds: paid.map((item) => item.serviceId),
        lastVisitByService: lastVisit.get(visit.customerId) ?? new Map(),
        intervalByService: new Map(
          paid.map((item) => [
            item.serviceId,
            item.service.recurrenceIntervalDays,
          ]),
        ),
      });
      state.reached += 1 + (onTime ? onTimeBonus : 0);
      projection.stampsAfter.set(visit.id, state.reached);
      if (!projection.completesOn && state.reached >= projection.stampsRequired) {
        projection.completesOn = date;
        projection.completingAppointmentId = visit.id;
      }
    }
    for (const item of visit.items) {
      remember(visit.customerId, item.serviceId, date);
    }
  }
  return [...states.values()].map((state) => state.projection);
}
