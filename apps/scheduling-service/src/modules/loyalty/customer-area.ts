import type { PrismaClient } from "../../generated/prisma/client.js";
import { instantToLocalDateTime } from "../../shared/date-time/calendar-date-time.js";
import { ALL_TENANTS, withDbScope } from "../../shared/db-scope.js";
import { databaseNow } from "../calendar/write-policy.js";
import { AREA_CODE_PATTERN, customerAreaHash } from "./customer-area-code.js";
import { type AreaLook, lookOf } from "./customer-area-look.js";
import { type CustomerRecap, customerRecap } from "./customer-recap.js";
import { familyIds, tenantTimeZone } from "./loyalty-ledger.js";
import { LoyaltyService } from "./loyalty-service.js";
import { areaReferral, discreetServices } from "./referral-service.js";

/**
 * Área da cliente (D-247): a página que ela abre pelo link pessoal, só de
 * consulta. O que sai daqui é uma lista fechada: nada de preço, valor pago,
 * dívida, telefone, observação ou etiqueta.
 */

export const AREA_HISTORY_LIMIT = 10;
const AREA_UPCOMING_LIMIT = 10;
/** Serviço marcado como discreto e atendimento avulso, sem o texto livre. */
const HIDDEN_SERVICE = "Atendimento";
const HIDDEN_REWARD = "Um atendimento grátis";
/** Negócio que só tem a indicação não escolheu cor de cartão. */
const DEFAULT_COLOR = "#0f5e63";

export interface AreaVisit {
  date: string;
  time: string;
  services: string[];
  /** Primeiro nome de quem é atendido, quando não é a dona do link. */
  person: string | null;
}

export interface CustomerArea {
  tenantId: string;
  customerName: string | null;
  cardColor: string;
  /** `false` com o cartão desligado: a página não promete selo. */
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
    name: string;
    expiresOn: string;
    /** Dia do horário em que o prêmio já está reservado. */
    reservedFor: string | null;
  }>;
  /** Indique e ganhe (D-249): quantas amigas vieram, nunca quais. */
  referral: {
    friendOffer: string;
    referrerOffer: string;
    code: string;
    shareCode: string;
    came: number;
  } | null;
  /** O ano dela no negócio (D-267); nulo fora da época ou sem a função. */
  recap: CustomerRecap | null;
  upcoming: AreaVisit[];
  history: AreaVisit[];
  /** O visual que ela escolheu; nulo é o da profissional (D-265). */
  look: AreaLook | null;
}

/**
 * O que o link mostra, ou `null`. Código inexistente, trocado, de quem saiu, de
 * quem virou dependente ou de negócio sem Fidelidade dão o mesmo `null`: a
 * resposta não conta qual foi o caso.
 */
export async function readCustomerArea(
  prisma: PrismaClient,
  code: string,
  requestId: string,
): Promise<CustomerArea | null> {
  if (!AREA_CODE_PATTERN.test(code)) return null;
  // Única leitura sem negócio definido: a que descobre de quem é o código.
  const link = await withDbScope(ALL_TENANTS, async () =>
    prisma.customerAreaLink.findUnique({
      where: { tokenHash: customerAreaHash(code) },
      select: {
        tenantId: true,
        customerId: true,
        lookColor: true,
        lookTheme: true,
      },
    }),
  );
  if (!link) return null;
  const area = await withDbScope(link.tenantId, () =>
    areaOf(prisma, link.tenantId, link.customerId, requestId),
  );
  return area && { ...area, look: lookOf(link) };
}

async function areaOf(
  prisma: PrismaClient,
  tenantId: string,
  customerId: string,
  requestId: string,
): Promise<Omit<CustomerArea, "look"> | null> {
  const context = {
    tenantId,
    userId: "customer-area",
    requestId,
    caller: "bff" as const,
  };
  const loyalty = await new LoyaltyService(prisma, context).customer(customerId);
  const rewards = loyalty.rewards.filter((reward) =>
    ["AVAILABLE", "RESERVED"].includes(reward.state),
  );
  if (!loyalty.participates || loyalty.isDependent) return null;
  const hidden = await discreetServices(prisma, tenantId);
  const referral = await areaReferral(prisma, context, customerId, hidden);
  if (
    !loyalty.enabled &&
    !loyalty.card &&
    rewards.length === 0 &&
    !referral
  ) {
    return null;
  }

  const [timeZone, now, family, card, current] = await Promise.all([
    tenantTimeZone(prisma, tenantId),
    databaseNow(prisma),
    familyIds(prisma, tenantId, customerId),
    prisma.loyaltyCard.findFirst({
      where: { tenantId, customerId },
      orderBy: { openedAt: "desc" },
      select: { program: { select: { cardColor: true, rewardServiceId: true } } },
    }),
    prisma.loyaltyProgram.findFirst({
      where: { tenantId, endedAt: null },
      select: { cardColor: true, rewardServiceId: true },
    }),
  ]);
  const program = card?.program ?? current;

  const rewardName = (serviceId: string | null, name: string) =>
    serviceId && hidden.has(serviceId) ? HIDDEN_REWARD : name;
  const visits = (
    where: { status: string; startAt?: { gte: Date } },
    order: "asc" | "desc",
    take: number,
  ) =>
    prisma.appointment.findMany({
      where: { tenantId, customerId: { in: family }, ...where },
      orderBy: { startAt: order },
      take,
      select: {
        customerId: true,
        startAt: true,
        customer: { select: { name: true } },
        items: {
          select: { serviceId: true, serviceNameSnapshot: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });
  const [upcoming, history, recap] = await Promise.all([
    visits(
      { status: "CONFIRMED", startAt: { gte: now } },
      "asc",
      AREA_UPCOMING_LIMIT,
    ),
    visits({ status: "COMPLETED" }, "desc", AREA_HISTORY_LIMIT),
    customerRecap(prisma, tenantId, customerId, now),
  ]);
  const visit = (row: (typeof upcoming)[number]): AreaVisit => {
    const { date, time } = instantToLocalDateTime(row.startAt, timeZone);
    const services = row.items.map((item) =>
      hidden.has(item.serviceId) ? HIDDEN_SERVICE : item.serviceNameSnapshot,
    );
    return {
      date,
      time,
      services: services.length > 0 ? [...new Set(services)] : [HIDDEN_SERVICE],
      person: row.customerId === customerId ? null : firstName(row.customer.name),
    };
  };

  return {
    tenantId,
    customerName: firstName(loyalty.holderName),
    cardColor: program?.cardColor ?? DEFAULT_COLOR,
    cardEnabled: loyalty.enabled,
    card: loyalty.card && {
      stamps: loyalty.card.stamps,
      stampsRequired: loyalty.card.stampsRequired,
      visitsLeft: loyalty.card.visitsLeft,
      rewardName: rewardName(
        program?.rewardServiceId ?? null,
        loyalty.card.rewardName,
      ),
      expiresOn: loyalty.card.expiresOn,
      expiringSoon: loyalty.card.expiringSoon,
    },
    rewards: rewards.map((reward) => ({
      name: rewardName(reward.serviceId, reward.name),
      expiresOn: reward.expiresOn,
      reservedFor: reward.appointmentDate,
    })),
    referral,
    recap,
    upcoming: upcoming.map(visit),
    history: history.map(visit),
  };
}

function firstName(name: string | null): string | null {
  return name?.trim().split(/\s+/u)[0] || null;
}
