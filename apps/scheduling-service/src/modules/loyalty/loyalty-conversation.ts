import type { PrismaClient } from "../../generated/prisma/client.js";
import type { InternalRequestContext } from "../../shared/auth/internal-auth.js";
import { withDbScope } from "../../shared/db-scope.js";
import {
  normalizePhone,
  phoneEquivalenceCandidates,
} from "../../shared/phone/phone.js";
import {
  accountAccess,
  cardHolderId,
  loyaltyWithdrawn,
  tenantTimeZone,
} from "./loyalty-ledger.js";
import { projectCards } from "./loyalty-projection.js";
import { visitsLeft } from "./loyalty-rules.js";
import { LoyaltyService } from "./loyalty-service.js";

/**
 * O que a conversa sabe da Fidelidade (D-247): o cartão de quem escreve, a
 * linha do lembrete e a do Retorno. Negócio que nunca ligou a Fidelidade não
 * tem linha nenhuma nas tabelas, e tudo aqui devolve vazio.
 */

/** Pessoas com o mesmo número que entram na conversa. */
const PEOPLE_LIMIT = 5;

export interface ConversationLoyalty {
  customerId: string;
  customerName: string | null;
  /** `false` quando ela mesma pediu para sair. */
  participates: boolean;
  /** `false` com o cartão desligado: ela só tem prêmio ou cartão antigo. */
  cardEnabled: boolean;
  card: {
    stamps: number;
    stampsRequired: number;
    visitsLeft: number;
    rewardName: string;
    expiresOn: string;
    expiringSoon: boolean;
  } | null;
  rewards: Array<{
    id: string;
    name: string;
    kind: "DISCOUNT" | "SERVICE" | "TEXT";
    origin: "CARD" | "REFERRAL";
    serviceId: string | null;
    amount: number | null;
    expiresOn: string;
    /** Dia do horário em que já está reservado. */
    reservedFor: string | null;
  }>;
}

/**
 * Cartões de quem escreve por este número. Só donas do cartão: quem depende de
 * outra pessoa e tem número próprio não recebe os dados da responsável, e quem
 * a profissional tirou não é lembrada do cartão.
 */
export async function loyaltyByPhone(
  prisma: PrismaClient,
  context: InternalRequestContext,
  phone: string,
): Promise<ConversationLoyalty[]> {
  const { tenantId } = context;
  const uses = await usesLoyalty(prisma, tenantId);
  if (!uses.card && !uses.referral) return [];
  const customers = await prisma.customer.findMany({
    where: {
      tenantId,
      normalizedPhone: { in: phoneEquivalenceCandidates(normalizePhone(phone)) },
    },
    orderBy: { createdAt: "asc" },
    take: PEOPLE_LIMIT,
    select: { id: true },
  });
  const service = new LoyaltyService(prisma, context);
  const found: ConversationLoyalty[] = [];
  for (const { id } of customers) {
    const loyalty = await service.customer(id);
    const rewards = loyalty.rewards.filter((reward) =>
      ["AVAILABLE", "RESERVED"].includes(reward.state),
    );
    if (
      loyalty.isDependent ||
      loyalty.leftBy === "OWNER" ||
      // Com a indicação ligada, até quem não tem prêmio pode pedir para sair.
      (!uses.referral &&
        !loyalty.enabled &&
        !loyalty.card &&
        rewards.length === 0)
    ) {
      continue;
    }
    const { card } = loyalty;
    found.push({
      customerId: id,
      customerName: loyalty.holderName,
      participates: loyalty.participates,
      cardEnabled: loyalty.enabled,
      card:
        card && loyalty.participates
          ? {
              stamps: card.stamps,
              stampsRequired: card.stampsRequired,
              visitsLeft: card.visitsLeft,
              rewardName: card.rewardName,
              expiresOn: card.expiresOn,
              expiringSoon: card.expiringSoon,
            }
          : null,
      rewards: loyalty.participates
        ? rewards
            .map((reward) => ({
              id: reward.id,
              name: reward.name,
              kind: reward.kind,
              origin: reward.origin,
              serviceId: reward.serviceId,
              amount: reward.amount,
              expiresOn: reward.expiresOn,
              reservedFor: reward.appointmentDate,
            }))
            .sort((left, right) => left.expiresOn.localeCompare(right.expiresOn))
        : [],
    });
  }
  return found;
}

/** Fatos da linha de selos do lembrete. A frase é da entrega. */
export interface ReminderLoyalty {
  stamps: number;
  stampsRequired: number;
  rewardName: string;
  completes: boolean;
  /** Prêmio reservado para esta visita. */
  reserved: string | null;
  /** Prêmio liberado que ainda não tem dia. */
  available: string | null;
  /** Dia em que os selos venceriam, só quando está perto. */
  expiresOn: string | null;
  /** Código do link pessoal, só quando é hora de mandá-lo. */
  areaCode: string | null;
  /** Momentos que este link cobre; gravados quando a mensagem sai. */
  announces: string[];
}

interface ReminderIntent {
  id: string;
  tenantId: string;
  appointmentId: string;
  kind: string;
  facts: object;
}

/**
 * Põe a linha de selos nos lembretes reivindicados. Falhar aqui não segura o
 * lembrete: ele sai sem a linha.
 */
export async function attachReminderLoyalty(
  prisma: PrismaClient,
  intents: ReminderIntent[],
  onError: (error: unknown) => void,
): Promise<void> {
  for (const intent of intents) {
    if (intent.kind !== "REMINDER") continue;
    try {
      await withDbScope(intent.tenantId, async () => {
        const loyalty = await reminderLoyalty(
          prisma,
          intent.tenantId,
          intent.appointmentId,
        );
        if (!loyalty) return;
        Object.assign(intent.facts, { loyalty });
        // Gravada junto dos outros fatos: a liquidação lê daqui o que o link
        // anunciou.
        await prisma.appointmentNotificationIntent.update({
          where: {
            tenantId_id: { tenantId: intent.tenantId, id: intent.id },
          },
          data: { facts: intent.facts },
        });
      });
    } catch (error) {
      onError(error);
    }
  }
}

export async function reminderLoyalty(
  prisma: PrismaClient,
  tenantId: string,
  appointmentId: string,
): Promise<ReminderLoyalty | null> {
  const appointment = await prisma.appointment.findFirst({
    where: { tenantId, id: appointmentId },
    select: {
      id: true,
      customerId: true,
      startAt: true,
      customer: { select: { normalizedPhone: true } },
      loyaltyReward: { select: { name: true } },
    },
  });
  if (!appointment) return null;
  const [program, latest] = await Promise.all([
    prisma.loyaltyProgram.findFirst({ where: { tenantId, endedAt: null } }),
    prisma.loyaltyProgram.findFirst({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      select: { reminderLine: true },
    }),
  ]);
  if (!latest?.reminderLine || (await loyaltyWithdrawn(prisma, tenantId))) {
    return null;
  }
  const holderId = await cardHolderId(prisma, tenantId, appointment.customerId);
  const holder = await prisma.customer.findFirst({
    where: { tenantId, id: holderId },
    select: { normalizedPhone: true, loyaltyOptOutAt: true },
  });
  // O lembrete vai para o número de quem é atendida: o cartão e o link de
  // outra pessoa só entram se o número for o dela.
  if (
    !holder ||
    holder.loyaltyOptOutAt ||
    holder.normalizedPhone !== appointment.customer.normalizedPhone
  ) {
    return null;
  }
  const service = new LoyaltyService(prisma, {
    tenantId,
    userId: "reminder",
    requestId: `reminder-loyalty-${appointmentId}`,
    caller: "bff",
  });
  if (!program) {
    const open = await prisma.loyaltyCard.count({
      where: { tenantId, customerId: holderId, status: "OPEN" },
    });
    if (open === 0) return null;
  }
  // O cartão nasce quando o link é enviado; pedir o código já o abre.
  const areaCode = await service.areaCode(holderId);
  const timeZone = await tenantTimeZone(prisma, tenantId);
  const [projection] = await projectCards(prisma, {
    tenantId,
    timeZone,
    holderIds: [holderId],
    until: appointment.startAt,
  });
  const reached = projection?.stampsAfter.get(appointment.id);
  // Visita que não dá selo, ou que já cai no cartão seguinte.
  if (
    !projection ||
    reached === undefined ||
    (projection.completingAppointmentId !== null &&
      projection.completingAppointmentId !== appointment.id)
  ) {
    return null;
  }
  const { card, rewards } = await service.customer(holderId);
  const available = rewards
    .filter((reward) => reward.state === "AVAILABLE")
    .sort((left, right) => left.expiresOn.localeCompare(right.expiresOn));
  const left = visitsLeft(
    projection.stamps,
    projection.stampsRequired,
    projection.onTimeBonus,
  );
  const due = [
    "first",
    ...(left === 1 ? [`near:${projection.cardId}`] : []),
    ...available.map((reward) => `reward:${reward.id}`),
  ];
  const link = await prisma.customerAreaLink.findUnique({
    where: { tenantId_customerId: { tenantId, customerId: holderId } },
    select: { announced: true },
  });
  const announces = due.filter((key) => !link?.announced.includes(key));
  return {
    stamps: Math.min(reached, projection.stampsRequired),
    stampsRequired: projection.stampsRequired,
    rewardName: projection.rewardName,
    completes: projection.completingAppointmentId === appointment.id,
    reserved: appointment.loyaltyReward?.name ?? null,
    available: available[0]?.name ?? null,
    expiresOn: card?.expiringSoon ? card.expiresOn : null,
    areaCode: announces.length > 0 ? areaCode : null,
    announces,
  };
}

/** O lembrete saiu: o link não vai de novo pelo mesmo motivo. */
export async function rememberAnnouncedLink(
  prisma: PrismaClient,
  tenantId: string,
  intentId: string,
): Promise<void> {
  const intent = await prisma.appointmentNotificationIntent.findUnique({
    where: { tenantId_id: { tenantId, id: intentId } },
    select: { facts: true, appointment: { select: { customerId: true } } },
  });
  const loyalty = (
    intent?.facts as { loyalty?: ReminderLoyalty } | null | undefined
  )?.loyalty;
  if (!intent || !loyalty?.areaCode) return;
  const customerId = await cardHolderId(
    prisma,
    tenantId,
    intent.appointment.customerId,
  );
  await prisma.customerAreaLink.updateMany({
    where: { tenantId, customerId },
    data: { announced: { push: loyalty.announces } },
  });
}

/** Quem está a uma visita do prêmio, e qual é ele (Retorno). */
export async function oneVisitFromReward(
  prisma: PrismaClient,
  tenantId: string,
  customerIds: string[],
): Promise<Map<string, string>> {
  if (customerIds.length === 0 || (await loyaltyWithdrawn(prisma, tenantId))) {
    return new Map();
  }
  const projections = await projectCards(prisma, {
    tenantId,
    timeZone: await tenantTimeZone(prisma, tenantId),
    holderIds: customerIds,
    until: new Date(),
  });
  return new Map(
    projections
      .filter(
        (card) =>
          visitsLeft(card.stamps, card.stampsRequired, card.onTimeBonus) === 1,
      )
      .map((card) => [card.customerId, card.rewardName]),
  );
}

async function usesLoyalty(
  prisma: PrismaClient,
  tenantId: string,
): Promise<{ card: boolean; referral: boolean }> {
  const [program, referral, access] = await Promise.all([
    prisma.loyaltyProgram.findFirst({
      where: { tenantId },
      select: { id: true },
    }),
    prisma.referralProgram.findUnique({
      where: { tenantId },
      select: { tenantId: true },
    }),
    accountAccess(prisma, tenantId),
  ]);
  return {
    card: program !== null && access.card,
    referral: referral !== null && access.referral,
  };
}
