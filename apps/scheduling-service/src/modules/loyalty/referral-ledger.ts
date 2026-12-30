import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import {
  addDays,
  instantToLocalDateTime,
} from "../../shared/date-time/calendar-date-time.js";
import { withDbScope } from "../../shared/db-scope.js";
import { phoneEquivalenceCandidates } from "../../shared/phone/phone.js";
import { databaseNow } from "../calendar/write-policy.js";
import {
  cardHolderId,
  DETACHED,
  lockLoyalty,
  openCardWithin,
  reopenCardWithin,
  restoreAppointmentWithin,
  settleCardWithin,
  tenantTimeZone,
} from "./loyalty-ledger.js";
import { rewardState } from "./loyalty-rules.js";
import { readTerms, type ReferralTerms } from "./referral-rules.js";

/**
 * O que a indicação libera e o que a desfaz (D-249). A amiga recebe quando se
 * sabe quem indicou; quem indicou, quando a primeira visita dela termina. Toda
 * escrita passa pela trava da Fidelidade do negócio.
 */

type Transaction = Prisma.TransactionClient;
type ReferralRow = Prisma.ReferralGetPayload<object>;
type Side = "FRIEND" | "REFERRER";

const SWEEP_LIMIT = 500;

async function giveWithin(
  transaction: Transaction,
  referral: ReferralRow,
  side: Side,
  customerId: string,
  now: Date,
): Promise<void> {
  const { id: referralId, tenantId } = referral;
  const terms = readTerms(
    side === "FRIEND" ? referral.friendReward : referral.referrerReward,
  );
  const holderId = await cardHolderId(transaction, tenantId, customerId);
  if (terms.kind === "STAMPS") {
    await giveStampsWithin(transaction, referral, terms, holderId, now);
    return;
  }
  const today = instantToLocalDateTime(
    now,
    await tenantTimeZone(transaction, tenantId),
  ).date;
  const where = {
    tenantId_referralId_referralSide: {
      tenantId,
      referralId,
      referralSide: side,
    },
  };
  const existing = await transaction.loyaltyReward.findUnique({ where });
  // Prêmio já usado sobrevive à falta marcada depois, e não sai de novo.
  if (existing && !existing.cancelledAt) return;
  const reward = {
    customerId: holderId,
    kind: terms.kind,
    serviceId: terms.serviceId,
    name: terms.name,
    amount: terms.amount,
    issuedAt: now,
    expiresOn: addDays(today, referral.rewardValidDays),
    cancelledAt: null,
    appointmentId: null,
  };
  await transaction.loyaltyReward.upsert({
    where,
    create: { tenantId, referralId, referralSide: side, ...reward },
    update: reward,
  });
}

async function giveStampsWithin(
  transaction: Transaction,
  referral: ReferralRow,
  terms: ReferralTerms,
  holderId: string,
  now: Date,
): Promise<void> {
  const { id: referralId, tenantId } = referral;
  const out = await transaction.customer.count({
    where: { tenantId, id: holderId, loyaltyOptOutAt: { not: null } },
  });
  if (out > 0 || !terms.stamps) return;
  const card = await openCardWithin(transaction, tenantId, holderId);
  if (!card) return;
  await transaction.loyaltyEntry.create({
    data: {
      tenantId,
      cardId: card.id,
      kind: "REFERRAL",
      quantity: terms.stamps,
      referralId,
    },
  });
  await settleCardWithin(transaction, tenantId, card.id, now);
}

/** O benefício da amiga já vale na primeira visita; selo só depois dela. */
export async function giveFriendWithin(
  transaction: Transaction,
  referral: ReferralRow,
  now: Date,
): Promise<void> {
  if (referral.status !== "CONFIRMED" || !referral.friendCustomerId) return;
  if (readTerms(referral.friendReward).kind === "STAMPS") return;
  await giveWithin(
    transaction,
    referral,
    "FRIEND",
    referral.friendCustomerId,
    now,
  );
}

/** Tira o que ainda não foi usado de um lado; o usado fica. */
export async function takeBackWithin(
  transaction: Transaction,
  tenantId: string,
  referralId: string,
  sides: Side[],
  now: Date,
  /** Só o cartão desta pessoa; sem ela, os dois lados. */
  onlyCardOf?: string,
): Promise<void> {
  const today = instantToLocalDateTime(
    now,
    await tenantTimeZone(transaction, tenantId),
  ).date;
  const rewards = await transaction.loyaltyReward.findMany({
    where: {
      tenantId,
      referralId,
      referralSide: { in: sides },
      cancelledAt: null,
    },
    include: { appointment: { select: { status: true } } },
  });
  for (const reward of rewards) {
    if (rewardState(reward, today) === "USED") continue;
    await restoreAppointmentWithin(transaction, tenantId, reward);
    await transaction.loyaltyReward.update({
      where: { tenantId_id: { tenantId, id: reward.id } },
      data: { cancelledAt: now, ...DETACHED },
    });
  }
  // Selo de indicação só sai na conclusão, dos dois lados juntos.
  if (!sides.includes("REFERRER")) return;
  const entries = await transaction.loyaltyEntry.findMany({
    where: {
      tenantId,
      referralId,
      voidedAt: null,
      ...(onlyCardOf ? { card: { customerId: onlyCardOf } } : {}),
    },
    select: { cardId: true, id: true },
  });
  await transaction.loyaltyEntry.updateMany({
    where: { tenantId, id: { in: entries.map((entry) => entry.id) } },
    data: { voidedAt: now, voidReason: "REFERRAL_UNDONE" },
  });
  for (const cardId of new Set(entries.map((entry) => entry.cardId))) {
    await reopenCardWithin(transaction, tenantId, cardId, now);
  }
}

/** Prêmio de quem indicou. Filho que virou dependente dela não conta. */
export async function giveReferrerWithin(
  transaction: Transaction,
  referral: ReferralRow,
  now: Date,
): Promise<void> {
  const { friendCustomerId, referrerId, tenantId } = referral;
  if (!referrerId) return;
  if (
    friendCustomerId &&
    (await cardHolderId(transaction, tenantId, friendCustomerId)) ===
      (await cardHolderId(transaction, tenantId, referrerId))
  ) {
    return;
  }
  await giveWithin(transaction, referral, "REFERRER", referrerId, now);
}

/**
 * Tira de quem foi anotada por engano o que ela não usou. O que usou fica com
 * ela, solto da indicação, para a pessoa certa poder receber o seu.
 */
export async function releaseReferrerWithin(
  transaction: Transaction,
  referral: ReferralRow,
  now: Date,
): Promise<void> {
  const { id: referralId, referrerId, tenantId } = referral;
  if (!referrerId) return;
  await takeBackWithin(
    transaction,
    tenantId,
    referralId,
    ["REFERRER"],
    now,
    await cardHolderId(transaction, tenantId, referrerId),
  );
  await transaction.loyaltyReward.updateMany({
    where: {
      tenantId,
      referralId,
      referralSide: "REFERRER",
      cancelledAt: null,
    },
    data: { referralId: null },
  });
}

/**
 * A visita que completou a indicação deixou de valer: quem indicou perde o que
 * não usou, e a indicação volta a esperar a amiga.
 */
export async function voidReferralWithin(
  transaction: Transaction,
  tenantId: string,
  appointmentId: string,
  now: Date,
): Promise<void> {
  const referral = await transaction.referral.findFirst({
    where: {
      tenantId,
      completedAppointmentId: appointmentId,
      status: "COMPLETED",
    },
    select: { id: true },
  });
  if (!referral) return;
  await takeBackWithin(transaction, tenantId, referral.id, ["REFERRER"], now);
  await transaction.referral.update({
    where: { tenantId_id: { tenantId, id: referral.id } },
    data: {
      status: "CONFIRMED",
      completedAt: null,
      completedAppointmentId: null,
    },
  });
}

/**
 * Liga a indicação feita pelo telefone à cliente que passou a existir, e libera
 * o benefício dela. Pessoas com o mesmo número: vale a cadastrada primeiro.
 */
export async function linkFriends(
  prisma: PrismaClient,
  tenantId: string,
  customerIds?: string[],
): Promise<void> {
  const people = customerIds
    ? await prisma.customer.findMany({
        where: { tenantId, id: { in: customerIds } },
        select: { normalizedPhone: true },
      })
    : null;
  const phones = people?.flatMap((row) =>
    row.normalizedPhone ? phoneEquivalenceCandidates(row.normalizedPhone) : [],
  );
  if (phones?.length === 0) return;
  const waiting = await prisma.referral.findMany({
    where: {
      tenantId,
      friendCustomerId: null,
      status: { in: ["CONFIRMED", "PENDING"] },
      ...(phones ? { friendPhone: { in: phones } } : {}),
    },
    take: SWEEP_LIMIT,
    orderBy: { createdAt: "desc" },
    select: { id: true, friendPhone: true },
  });
  for (const { friendPhone, id } of waiting) {
    if (!friendPhone) continue;
    const customer = await prisma.customer.findFirst({
      where: {
        tenantId,
        normalizedPhone: { in: phoneEquivalenceCandidates(friendPhone) },
        referredBy: null,
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!customer) continue;
    await prisma.$transaction(async (transaction) => {
      await lockLoyalty(transaction, tenantId);
      await linkFriendWithin(
        transaction,
        tenantId,
        id,
        customer.id,
        await databaseNow(transaction),
      );
    });
  }
}

export async function linkFriendWithin(
  transaction: Transaction,
  tenantId: string,
  referralId: string,
  customerId: string,
  now: Date,
): Promise<void> {
  const taken = await transaction.referral.count({
    where: { tenantId, friendCustomerId: customerId },
  });
  if (taken > 0) return;
  const linked = await transaction.referral.updateMany({
    where: {
      tenantId,
      id: referralId,
      friendCustomerId: null,
      // Quem indicou não pode ser a própria amiga.
      OR: [{ referrerId: null }, { referrerId: { not: customerId } }],
    },
    data: { friendCustomerId: customerId },
  });
  if (linked.count === 0) return;
  await giveFriendWithin(
    transaction,
    await transaction.referral.findFirstOrThrow({
      where: { tenantId, id: referralId },
    }),
    now,
  );
}

/** Um negócio por vez, chamado pela varredura dos selos. */
export async function settleReferrals(
  prisma: PrismaClient,
  options: { onError?: (error: unknown) => void } = {},
): Promise<void> {
  const tenants = await prisma.referral.findMany({
    where: { status: { in: ["CONFIRMED", "PENDING"] } },
    select: { tenantId: true },
    distinct: ["tenantId"],
  });
  for (const { tenantId } of tenants) {
    try {
      await withDbScope(tenantId, async () => {
        await linkFriends(prisma, tenantId);
        await completeReferrals(prisma, tenantId, options);
      });
    } catch (error) {
      options.onError?.(error);
    }
  }
}

async function completeReferrals(
  prisma: PrismaClient,
  tenantId: string,
  options: { onError?: (error: unknown) => void },
): Promise<void> {
  const [now, timeZone] = await Promise.all([
    databaseNow(prisma),
    tenantTimeZone(prisma, tenantId),
  ]);
  const today = instantToLocalDateTime(now, timeZone).date;
  const came = { status: "COMPLETED", endAt: { lt: now } };
  const waiting = await prisma.referral.findMany({
    where: {
      tenantId,
      status: "CONFIRMED",
      friend: { appointments: { some: came } },
    },
    take: SWEEP_LIMIT,
    select: {
      id: true,
      friend: {
        select: {
          appointments: {
            where: came,
            orderBy: { startAt: "asc" },
            take: 1,
            select: { id: true, startAt: true, endAt: true },
          },
        },
      },
    },
  });
  for (const { friend, id } of waiting) {
    const visit = friend?.appointments[0];
    // Como o selo: a falta esquecida ainda tem o resto do dia.
    if (
      !visit ||
      instantToLocalDateTime(visit.endAt, timeZone).date >= today
    ) {
      continue;
    }
    try {
      await prisma.$transaction((transaction) =>
        completeWithin(transaction, tenantId, id, visit, now),
      );
    } catch (error) {
      options.onError?.(error);
    }
  }
}

async function completeWithin(
  transaction: Transaction,
  tenantId: string,
  referralId: string,
  visit: { id: string; startAt: Date },
  now: Date,
): Promise<void> {
  await lockLoyalty(transaction, tenantId);
  const stillCame = await transaction.appointment.count({
    where: { tenantId, id: visit.id, status: "COMPLETED" },
  });
  if (stillCame === 0) return;
  const done = await transaction.referral.updateMany({
    where: { tenantId, id: referralId, status: "CONFIRMED" },
    data: {
      status: "COMPLETED",
      completedAt: visit.startAt,
      completedAppointmentId: visit.id,
    },
  });
  if (done.count === 0) return;
  const referral = await transaction.referral.findFirstOrThrow({
    where: { tenantId, id: referralId },
  });
  if (
    referral.friendCustomerId &&
    readTerms(referral.friendReward).kind === "STAMPS"
  ) {
    await giveWithin(
      transaction,
      referral,
      "FRIEND",
      referral.friendCustomerId,
      now,
    );
  }
  await giveReferrerWithin(transaction, referral, now);
}
