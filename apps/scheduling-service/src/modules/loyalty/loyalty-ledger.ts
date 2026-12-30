import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import {
  addDays,
  instantToLocalDateTime,
} from "../../shared/date-time/calendar-date-time.js";
import { withDbScope } from "../../shared/db-scope.js";
import { databaseNow } from "../calendar/write-policy.js";
import {
  promisedDate,
  type RescheduleEvent,
  returnedOnTime,
  rewardState,
  stampsExpireOn,
  welcomeStamps,
} from "./loyalty-rules.js";
import { settleReferrals, voidReferralWithin } from "./referral-ledger.js";

/**
 * Extrato de selos da Fidelidade (D-247): quem ganha, quando e o que desfaz.
 *
 * O total de um cartão é sempre a soma do extrato, e nada é apagado: o que
 * deixou de valer ganha `voidedAt`. Toda mudança passa pela mesma trava por
 * negócio, tomada antes de qualquer outra escrita da transação.
 */

type Transaction = Prisma.TransactionClient;

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";
/** Visitas por varredura e negócio; o que sobrar fica para a próxima. */
const SWEEP_LIMIT = 500;

export async function lockLoyalty(
  transaction: Transaction,
  tenantId: string,
): Promise<void> {
  await transaction.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`${tenantId}:loyalty`}))`,
  );
}

export async function tenantTimeZone(
  database: Pick<Transaction, "calendarSettings">,
  tenantId: string,
): Promise<string> {
  const settings = await database.calendarSettings.findUnique({
    where: { tenantId },
    select: { timezone: true },
  });
  return settings?.timezone ?? DEFAULT_TIMEZONE;
}

export interface AccountAccess {
  card: boolean;
  referral: boolean;
  /** Retrospectiva (D-267): liberada, e não escondida pela profissional. */
  recap: boolean;
}

/**
 * O que a administração deixa esta conta usar (D-248, D-250). Sem linha, a
 * conta nunca teve função mudada: quem barra é o BFF, e aqui nada some.
 */
export async function accountAccess(
  database: Pick<Transaction, "loyaltyAccess">,
  tenantId: string,
): Promise<AccountAccess> {
  const row = await database.loyaltyAccess.findUnique({
    where: { tenantId },
    select: {
      enabled: true,
      recapEnabled: true,
      recapHidden: true,
      referralEnabled: true,
    },
  });
  return {
    card: row?.enabled ?? true,
    referral: row?.referralEnabled ?? true,
    recap: row?.recapEnabled === true && !row.recapHidden,
  };
}

/**
 * A administração retirou o cartão desta conta (D-248). A cliente não vê
 * nem ouve do cartão e nenhum cartão novo nasce; o aberto continua somando, e
 * tudo volta como estava se a função for liberada de novo.
 */
export async function loyaltyWithdrawn(
  database: Pick<Transaction, "loyaltyAccess">,
  tenantId: string,
): Promise<boolean> {
  return !(await accountAccess(database, tenantId)).card;
}

/** Dona do cartão: a responsável confirmada, ou a própria pessoa. */
export async function cardHolderId(
  database: Pick<Transaction, "customerRelation">,
  tenantId: string,
  customerId: string,
): Promise<string> {
  const relation = await database.customerRelation.findFirst({
    where: { tenantId, customerId, status: "CONFIRMED" },
    select: { relatedCustomerId: true },
  });
  return relation?.relatedCustomerId ?? customerId;
}

/** A dona e quem depende dela: todos somam no mesmo cartão. */
export async function familyIds(
  database: Pick<Transaction, "customerRelation">,
  tenantId: string,
  holderId: string,
): Promise<string[]> {
  const relations = await database.customerRelation.findMany({
    where: { tenantId, relatedCustomerId: holderId, status: "CONFIRMED" },
    select: { customerId: true },
  });
  return [holderId, ...relations.map((relation) => relation.customerId)];
}

export async function stampsOf(
  database: Pick<Transaction, "loyaltyEntry">,
  tenantId: string,
  cardId: string,
): Promise<number> {
  const total = await database.loyaltyEntry.aggregate({
    where: { tenantId, cardId, voidedAt: null },
    _sum: { quantity: true },
  });
  return total._sum.quantity ?? 0;
}

/**
 * Cartão aberto da cliente. Sem um, nasce pela regra vigente; no primeiro da
 * vida dela, as visitas anteriores à Fidelidade viram os selos iniciais.
 * Desligada a Fidelidade, nenhum cartão novo nasce.
 */
export async function openCardWithin(
  transaction: Transaction,
  tenantId: string,
  holderId: string,
) {
  const include = { program: true } as const;
  const open = await transaction.loyaltyCard.findFirst({
    where: { tenantId, customerId: holderId, status: "OPEN" },
    include,
  });
  if (open || (await loyaltyWithdrawn(transaction, tenantId))) return open;
  const program = await transaction.loyaltyProgram.findFirst({
    where: { tenantId, endedAt: null },
  });
  if (!program) return null;
  const first =
    (await transaction.loyaltyCard.count({
      where: { tenantId, customerId: holderId },
    })) === 0;
  const card = await transaction.loyaltyCard.create({
    data: { tenantId, customerId: holderId, programId: program.id },
    include,
  });
  if (first) {
    const previous = await transaction.appointment.count({
      where: {
        tenantId,
        customerId: { in: await familyIds(transaction, tenantId, holderId) },
        status: "COMPLETED",
        startAt: { lt: program.activatedAt },
      },
    });
    const quantity = welcomeStamps(previous, program.stampsRequired);
    if (quantity > 0) {
      await transaction.loyaltyEntry.create({
        data: { tenantId, cardId: card.id, kind: "WELCOME", quantity },
      });
    }
  }
  return card;
}

/** Fecha o cartão que chegou à meta e libera o prêmio da regra dele. */
export async function settleCardWithin(
  transaction: Transaction,
  tenantId: string,
  cardId: string,
  now: Date,
): Promise<boolean> {
  const card = await transaction.loyaltyCard.findFirstOrThrow({
    where: { tenantId, id: cardId },
    include: { program: true },
  });
  if (card.status !== "OPEN") return false;
  const stamps = await stampsOf(transaction, tenantId, cardId);
  if (stamps < card.program.stampsRequired) return false;
  const today = instantToLocalDateTime(
    now,
    await tenantTimeZone(transaction, tenantId),
  ).date;
  await transaction.loyaltyCard.update({
    where: { tenantId_id: { tenantId, id: cardId } },
    data: { status: "COMPLETED", closedAt: now },
  });
  const reward = {
    customerId: card.customerId,
    kind: card.program.rewardKind,
    serviceId: card.program.rewardServiceId,
    name: card.program.rewardName,
    amount: card.program.rewardAmount,
    issuedAt: now,
    expiresOn: addDays(today, card.program.rewardValidDays),
    cancelledAt: null,
    appointmentId: null,
  };
  // O cartão que voltou a abrir por uma falta reaproveita a mesma linha.
  await transaction.loyaltyReward.upsert({
    where: { tenantId_cardId: { tenantId, cardId } },
    create: { tenantId, cardId, ...reward },
    update: reward,
  });
  return true;
}

function localDate(instant: Date, timeZone: string): string {
  return instantToLocalDateTime(instant, timeZone).date;
}

/** Só o dia de antes e o de depois, que é o que o prazo olha. */
export function rescheduleEvents(
  events: Array<{ source: string; before: unknown; after: unknown }>,
): RescheduleEvent[] {
  const dateOf = (value: unknown) =>
    value && typeof value === "object"
      ? (value as { date?: unknown }).date
      : undefined;
  return events.flatMap((event) => {
    const beforeDate = dateOf(event.before);
    const afterDate = dateOf(event.after);
    return typeof beforeDate === "string" && typeof afterDate === "string"
      ? [{ source: event.source, beforeDate, afterDate }]
      : [];
  });
}

/** Última visita concluída de cada serviço, antes de um instante. */
export async function lastVisits(
  database: Pick<Transaction, "appointmentItem">,
  input: {
    tenantId: string;
    customerId: string;
    serviceIds: string[];
    before: Date;
    timeZone: string;
  },
): Promise<Map<string, string>> {
  const items = await database.appointmentItem.findMany({
    where: {
      tenantId: input.tenantId,
      serviceId: { in: input.serviceIds },
      appointment: {
        customerId: input.customerId,
        status: "COMPLETED",
        startAt: { lt: input.before },
      },
    },
    select: { serviceId: true, appointment: { select: { startAt: true } } },
    orderBy: { appointment: { startAt: "desc" } },
    distinct: ["serviceId"],
  });
  return new Map(
    items.map((item) => [
      item.serviceId,
      localDate(item.appointment.startAt, input.timeZone),
    ]),
  );
}

/**
 * Uma visita concluída, uma única vez. Marca a visita como olhada mesmo
 * quando ela não dá selo: serviço que não conta, segunda do dia, cliente fora
 * da Fidelidade ou visita anterior ao programa.
 */
export async function stampVisitWithin(
  transaction: Transaction,
  tenantId: string,
  appointmentId: string,
  now: Date,
): Promise<boolean> {
  await lockLoyalty(transaction, tenantId);
  const appointment = await transaction.appointment.findFirst({
    where: {
      tenantId,
      id: appointmentId,
      status: "COMPLETED",
      loyaltyCheckedAt: null,
    },
    select: {
      customerId: true,
      startAt: true,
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
      loyaltyReward: { select: { kind: true, itemId: true, serviceId: true } },
    },
  });
  if (!appointment) return false;
  // Fora do Prisma para não mover `updatedAt`, que é do atendimento em si.
  await transaction.$executeRaw(
    Prisma.sql`UPDATE "Appointment" SET "loyaltyCheckedAt" = ${now} WHERE "tenantId" = ${tenantId} AND "id" = ${appointmentId}`,
  );

  const holderId = await cardHolderId(
    transaction,
    tenantId,
    appointment.customerId,
  );
  const holder = await transaction.customer.findFirstOrThrow({
    where: { tenantId, id: holderId },
    select: { loyaltyOptOutAt: true, loyaltyReturnedAt: true },
  });
  if (holder.loyaltyOptOutAt) return false;
  if (
    holder.loyaltyReturnedAt &&
    appointment.startAt < holder.loyaltyReturnedAt
  ) {
    return false;
  }

  const existing = await transaction.loyaltyCard.findFirst({
    where: { tenantId, customerId: holderId, status: "OPEN" },
    select: { program: true },
  });
  const program =
    existing?.program ??
    (await transaction.loyaltyProgram.findFirst({
      where: { tenantId, endedAt: null },
    }));
  if (!program || appointment.startAt < program.activatedAt) return false;

  // O que ela pagou: o serviço que saiu de graça como prêmio não conta.
  const paid = appointment.items.filter(
    (item) => item.id !== appointment.loyaltyReward?.itemId,
  );
  const all = program.eligibleServiceIds.length === 0;
  const counts =
    appointment.items.length === 0
      ? all
      : paid.some(
          (item) => all || program.eligibleServiceIds.includes(item.serviceId),
        );
  if (!counts) return false;

  const timeZone = await tenantTimeZone(transaction, tenantId);
  const visitDate = localDate(appointment.startAt, timeZone);
  const sameDay = await transaction.loyaltyEntry.findFirst({
    where: {
      tenantId,
      attendedCustomerId: appointment.customerId,
      visitDate,
      kind: "VISIT",
      voidedAt: null,
    },
    select: { id: true },
  });
  if (sameDay) return false;

  const card = await openCardWithin(transaction, tenantId, holderId);
  if (!card) return false;
  const serviceIds = paid.map((item) => item.serviceId);
  const onTime =
    program.onTimeBonus > 0 &&
    returnedOnTime({
      promised: promisedDate(visitDate, rescheduleEvents(appointment.events)),
      serviceIds,
      lastVisitByService: await lastVisits(transaction, {
        tenantId,
        customerId: appointment.customerId,
        serviceIds,
        before: appointment.startAt,
        timeZone,
      }),
      intervalByService: new Map(
        paid.map((item) => [
          item.serviceId,
          item.service.recurrenceIntervalDays,
        ]),
      ),
    });
  const entry = {
    tenantId,
    cardId: card.id,
    appointmentId,
    attendedCustomerId: appointment.customerId,
    visitDate,
  };
  await transaction.loyaltyEntry.createMany({
    data: [
      { ...entry, kind: "VISIT", quantity: 1 },
      ...(onTime
        ? [{ ...entry, kind: "ON_TIME", quantity: program.onTimeBonus }]
        : []),
    ],
  });
  await settleCardWithin(transaction, tenantId, card.id, now);
  return true;
}

/**
 * A visita deixou de valer (falta marcada depois, atendimento excluído). Os
 * selos dela saem; se isso tirar o cartão da meta, o prêmio não usado é
 * cancelado e o cartão volta a contar. Prêmio já usado fica.
 */
export async function voidVisitWithin(
  transaction: Transaction,
  tenantId: string,
  appointmentId: string,
  reason: "APPOINTMENT_DELETED" | "NO_SHOW",
  now: Date,
): Promise<void> {
  await voidReferralWithin(transaction, tenantId, appointmentId, now);
  const entries = await transaction.loyaltyEntry.findMany({
    where: { tenantId, appointmentId, voidedAt: null },
    select: {
      id: true,
      cardId: true,
      attendedCustomerId: true,
      visitDate: true,
    },
  });
  if (entries.length === 0) return;
  await transaction.loyaltyEntry.updateMany({
    where: { tenantId, id: { in: entries.map((entry) => entry.id) } },
    data: { voidedAt: now, voidReason: reason },
  });
  for (const cardId of new Set(entries.map((entry) => entry.cardId))) {
    await reopenCardWithin(transaction, tenantId, cardId, now);
  }
  // Outra visita da mesma pessoa no mesmo dia, que não tinha dado selo por
  // ser a segunda, passa a ser a visita do dia.
  const { attendedCustomerId, visitDate } = entries[0];
  if (!attendedCustomerId || !visitDate) return;
  const timeZone = await tenantTimeZone(transaction, tenantId);
  await transaction.$executeRaw(
    Prisma.sql`UPDATE "Appointment" SET "loyaltyCheckedAt" = NULL
      WHERE "tenantId" = ${tenantId} AND "customerId" = ${attendedCustomerId}
        AND "id" <> ${appointmentId} AND "status" = 'COMPLETED'
        AND ("startAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date = ${visitDate}::date`,
  );
}

/** Cartão que perdeu selos: se saiu da meta, o prêmio não usado cai. */
export async function reopenCardWithin(
  transaction: Transaction,
  tenantId: string,
  cardId: string,
  now: Date,
): Promise<void> {
  const card = await transaction.loyaltyCard.findFirstOrThrow({
    where: { tenantId, id: cardId },
    include: {
      program: true,
      reward: { include: { appointment: { select: { status: true } } } },
    },
  });
  if (card.status !== "COMPLETED" || !card.reward) return;
  const stamps = await stampsOf(transaction, tenantId, cardId);
  if (stamps >= card.program.stampsRequired) return;
  const today = localDate(now, await tenantTimeZone(transaction, tenantId));
  if (rewardState(card.reward, today) === "USED") return;
  await restoreAppointmentWithin(transaction, tenantId, card.reward);
  await transaction.loyaltyReward.update({
    where: { tenantId_id: { tenantId, id: card.reward.id } },
    data: { cancelledAt: now, ...DETACHED },
  });
  const newer = await transaction.loyaltyCard.findFirst({
    where: { tenantId, customerId: card.customerId, status: "OPEN" },
    select: { id: true },
  });
  const where = { tenantId_id: { tenantId, id: cardId } };
  if (!newer) {
    await transaction.loyaltyCard.update({
      where,
      data: { status: "OPEN", closedAt: null },
    });
    return;
  }
  // Já havia outro cartão contando: os selos que sobraram vão para ele.
  await transaction.loyaltyEntry.updateMany({
    where: { tenantId, cardId, voidedAt: null },
    data: { cardId: newer.id },
  });
  await transaction.loyaltyCard.update({ where, data: { status: "MERGED" } });
  await settleCardWithin(transaction, tenantId, newer.id, now);
}

/** Prêmio solto de novo, sem nada do atendimento em que estava. */
export const DETACHED = {
  appointmentId: null,
  attachedAt: null,
  attachedBy: null,
  itemId: null,
  previousPriceType: null,
  previousPrice: null,
  appliedFinalValue: null,
  previousFinalValue: null,
} as const;

/** Devolve ao atendimento o preço e o valor final que a baixa tinha mudado. */
export async function restoreAppointmentWithin(
  transaction: Transaction,
  tenantId: string,
  reward: {
    appointmentId: string | null;
    itemId: string | null;
    previousPriceType: Prisma.LoyaltyRewardGetPayload<object>["previousPriceType"];
    previousPrice: Prisma.Decimal | null;
    appliedFinalValue: Prisma.Decimal | null;
    previousFinalValue: Prisma.Decimal | null;
  },
): Promise<void> {
  if (!reward.appointmentId) return;
  if (reward.itemId && reward.previousPriceType) {
    await transaction.appointmentItem.updateMany({
      where: { tenantId, id: reward.itemId },
      data: {
        priceTypeSnapshot: reward.previousPriceType,
        priceSnapshot: reward.previousPrice,
      },
    });
  }
  if (reward.appliedFinalValue) {
    // Só se ninguém registrou outro valor depois.
    await transaction.appointment.updateMany({
      where: {
        tenantId,
        id: reward.appointmentId,
        finalValue: reward.appliedFinalValue,
      },
      data: { finalValue: reward.previousFinalValue },
    });
  }
}

/**
 * O atendimento com prêmio mudou de serviços. Sem o serviço grátis, o prêmio
 * volta para a cliente em vez de contar como usado; incluído depois, o serviço
 * do prêmio sai de graça. Quem chama já tem a trava da Fidelidade.
 */
export async function syncRewardWithin(
  transaction: Transaction,
  tenantId: string,
  appointmentId: string,
): Promise<void> {
  const reward = await transaction.loyaltyReward.findFirst({
    where: { tenantId, appointmentId, cancelledAt: null, kind: "SERVICE" },
  });
  if (!reward) return;
  const items = await transaction.appointmentItem.findMany({
    where: { tenantId, appointmentId },
  });
  const where = { tenantId_id: { tenantId, id: reward.id } };
  if (reward.itemId) {
    if (items.some((item) => item.id === reward.itemId)) return;
    await transaction.loyaltyReward.update({ where, data: DETACHED });
    return;
  }
  const item = items.find((row) => row.serviceId === reward.serviceId);
  if (!item) return;
  await transaction.appointmentItem.updateMany({
    where: { tenantId, id: item.id },
    data: { priceTypeSnapshot: "FIXED", priceSnapshot: 0 },
  });
  await transaction.loyaltyReward.update({
    where,
    data: {
      itemId: item.id,
      previousPriceType: item.priceTypeSnapshot,
      previousPrice: item.priceSnapshot,
    },
  });
}

/** Último dia de visita do cartão, ou o dia em que ele nasceu. */
export async function lastStampDate(
  database: Pick<Transaction, "loyaltyEntry">,
  tenantId: string,
  card: { id: string; openedAt: Date },
  timeZone: string,
): Promise<string> {
  const last = await database.loyaltyEntry.findFirst({
    where: {
      tenantId,
      cardId: card.id,
      voidedAt: null,
      visitDate: { not: null },
    },
    orderBy: { visitDate: "desc" },
    select: { visitDate: true },
  });
  return last?.visitDate ?? localDate(card.openedAt, timeZone);
}

/**
 * Varredura de todos os negócios com Fidelidade. Só olha dia já terminado no
 * fuso do negócio: a falta que a profissional esqueceu de marcar ainda tem o
 * resto do dia para ser corrigida antes de virar selo.
 *
 * Quem chama abre o contexto de todos os negócios; cada um é tratado no seu.
 */
export async function runLoyaltySweep(
  prisma: PrismaClient,
  options: { onError?: (error: unknown) => void } = {},
): Promise<{ stamped: number }> {
  const [programs, cards] = await Promise.all([
    prisma.loyaltyProgram.findMany({
      where: { endedAt: null },
      select: { tenantId: true },
      distinct: ["tenantId"],
    }),
    prisma.loyaltyCard.findMany({
      where: { status: "OPEN" },
      select: { tenantId: true },
      distinct: ["tenantId"],
    }),
  ]);
  let stamped = 0;
  for (const tenantId of new Set(
    [...programs, ...cards].map((row) => row.tenantId),
  )) {
    try {
      stamped += await withDbScope(tenantId, () =>
        sweepTenant(prisma, tenantId, options),
      );
    } catch (error) {
      // Um negócio com problema não segura os outros.
      options.onError?.(error);
    }
  }
  // Depois dos selos: o cartão que a visita abriu já existe.
  await settleReferrals(prisma, options);
  return { stamped };
}

async function sweepTenant(
  prisma: PrismaClient,
  tenantId: string,
  options: { onError?: (error: unknown) => void },
): Promise<number> {
  const timeZone = await tenantTimeZone(prisma, tenantId);
  const now = await databaseNow(prisma);
  const today = localDate(now, timeZone);
  const first = await prisma.loyaltyProgram.findFirstOrThrow({
    where: { tenantId },
    orderBy: { activatedAt: "asc" },
    select: { activatedAt: true },
  });
  const visits = await prisma.appointment.findMany({
    where: {
      tenantId,
      status: "COMPLETED",
      loyaltyCheckedAt: null,
      startAt: { gte: first.activatedAt },
      endAt: { lt: now },
    },
    // A ordem das visitas decide o prazo e em qual cartão cada uma entra.
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    take: SWEEP_LIMIT,
    select: { id: true, endAt: true },
  });
  let stamped = 0;
  for (const visit of visits) {
    if (localDate(visit.endAt, timeZone) >= today) continue;
    try {
      const applied = await prisma.$transaction((transaction) =>
        stampVisitWithin(transaction, tenantId, visit.id, now),
      );
      if (applied) stamped += 1;
    } catch (error) {
      options.onError?.(error);
    }
  }
  await expireCards(prisma, tenantId, timeZone, today, now);
  return stamped;
}

async function expireCards(
  prisma: PrismaClient,
  tenantId: string,
  timeZone: string,
  today: string,
  now: Date,
): Promise<void> {
  // Nenhum cartão mais novo que isto pode estar vencido.
  const candidates = await prisma.loyaltyCard.findMany({
    where: {
      tenantId,
      status: "OPEN",
      openedAt: { lt: new Date(now.getTime() - 360 * 86_400_000) },
    },
    select: { id: true },
  });
  for (const { id } of candidates) {
    await prisma.$transaction(async (transaction) => {
      await lockLoyalty(transaction, tenantId);
      const card = await transaction.loyaltyCard.findFirst({
        where: { tenantId, id, status: "OPEN" },
        select: { id: true, openedAt: true },
      });
      if (!card) return;
      const last = await lastStampDate(transaction, tenantId, card, timeZone);
      if (stampsExpireOn(last) >= today) return;
      await transaction.loyaltyCard.update({
        where: { tenantId_id: { tenantId, id } },
        data: { status: "EXPIRED", closedAt: now },
      });
    });
  }
}
