import type { PrismaClient } from "../../generated/prisma/client.js";
import {
  instantToLocalDateTime,
} from "../../shared/date-time/calendar-date-time.js";
import { databaseNow } from "../calendar/write-policy.js";
import { tenantTimeZone } from "./loyalty-ledger.js";
import { addMonths } from "./loyalty-rules.js";

/**
 * Medição do teste (D-247, D-250): as clientes com cartão voltam mais cedo do
 * que elas mesmas voltavam? Conta por pessoa, e não por visita, e vale a cliente
 * do meio (mediana): quem vem toda semana, ou uma só que sumiu, não decide o
 * resultado sozinha.
 */

/** O teste dura quatro meses, e a meta é voltar 10% mais cedo. */
export const TEST_MONTHS = 4;
export const GOAL_PERCENT = -10;
/** Antes de três meses o número engana; com menos pessoas, é só indício. */
export const READY_MONTHS = 3;
export const SOLID_PEOPLE = 10;

export interface PersonPace {
  before: number;
  after: number | null;
}

/**
 * Ritmo de uma pessoa, em dias entre visitas. `null` sem duas visitas antes do
 * cartão: não há com o que comparar. Quem está demorando mais do que
 * costumava entra com a demora até hoje; sem isto, só apareceria quem voltou,
 * e o resultado sairia melhor do que é.
 */
export function personPace(
  visits: readonly string[],
  start: string,
  today: string,
): PersonPace | null {
  const days = [...new Set(visits)].sort();
  const before: number[] = [];
  const after: number[] = [];
  for (const [index, day] of days.entries()) {
    if (index === 0) continue;
    (day < start ? before : after).push(daysBetween(days[index - 1], day));
  }
  if (before.length === 0) return null;
  const usual = average(before);
  const last = days.at(-1) ?? start;
  const waiting = daysBetween(last < start ? start : last, today);
  if (waiting > usual) after.push(waiting);
  return { before: usual, after: after.length > 0 ? average(after) : null };
}

export interface LoyaltyMeasurement {
  /** `null` enquanto o cartão nunca foi ligado. */
  startedOn: string | null;
  endsOn: string | null;
  /** Já passaram três meses. */
  ready: boolean;
  /** Dez pessoas ou mais comparadas. */
  solid: boolean;
  goalPercent: number;
  customersWithCard: number;
  /** Com duas visitas antes e pelo menos uma volta (ou atraso) depois. */
  compared: number;
  /** Com cartão, mas sem histórico para comparar ou sem volta ainda. */
  notCompared: number;
  beforeDays: number | null;
  afterDays: number | null;
  /** Negativo é voltar mais cedo. */
  changePercent: number | null;
  earlier: number;
  later: number;
  rewardsIssued: number;
  rewardsUsed: number;
  leftProgram: number;
  friendsCame: number;
}

export async function loyaltyMeasurement(
  prisma: PrismaClient,
  tenantId: string,
): Promise<LoyaltyMeasurement> {
  const timeZone = await tenantTimeZone(prisma, tenantId);
  const local = (instant: Date) =>
    instantToLocalDateTime(instant, timeZone).date;
  const today = local(await databaseNow(prisma));
  const [program, cards, rewards, leftProgram, friendsCame] = await Promise.all([
    // A primeira vez que foi ligado: mudar a regra não recomeça o teste.
    prisma.loyaltyProgram.findFirst({
      where: { tenantId },
      orderBy: { activatedAt: "asc" },
      select: { activatedAt: true },
    }),
    prisma.loyaltyCard.findMany({
      where: { tenantId, customer: { loyaltyOptOutAt: null } },
      distinct: ["customerId"],
      select: { customerId: true },
    }),
    prisma.loyaltyReward.findMany({
      where: { tenantId, cancelledAt: null },
      select: { appointment: { select: { status: true } } },
    }),
    prisma.customer.count({
      where: { tenantId, loyaltyOptOutAt: { not: null } },
    }),
    prisma.referral.count({ where: { tenantId, status: "COMPLETED" } }),
  ]);
  const start = program && local(program.activatedAt);
  const holders = cards.map((card) => card.customerId);
  const paces: PersonPace[] = [];
  if (start && holders.length > 0) {
    const dependents = await prisma.customerRelation.findMany({
      where: {
        tenantId,
        relatedCustomerId: { in: holders },
        status: "CONFIRMED",
      },
      select: { customerId: true },
    });
    const people = [
      ...new Set([...holders, ...dependents.map((row) => row.customerId)]),
    ];
    const visits = await prisma.appointment.findMany({
      where: { tenantId, customerId: { in: people }, status: "COMPLETED" },
      select: { customerId: true, startAt: true },
    });
    const byPerson = new Map<string, string[]>();
    for (const visit of visits) {
      const day = local(visit.startAt);
      if (day > today) continue;
      byPerson.set(visit.customerId, [
        ...(byPerson.get(visit.customerId) ?? []),
        day,
      ]);
    }
    for (const days of byPerson.values()) {
      const pace = personPace(days, start, today);
      if (pace) paces.push(pace);
    }
  }
  const compared = paces.flatMap(({ after, before }) =>
    after === null ? [] : [{ after, before }],
  );
  return {
    startedOn: start,
    endsOn: start && addMonths(start, TEST_MONTHS),
    ready: start !== null && today >= addMonths(start, READY_MONTHS),
    solid: compared.length >= SOLID_PEOPLE,
    goalPercent: GOAL_PERCENT,
    customersWithCard: holders.length,
    compared: compared.length,
    notCompared: Math.max(0, holders.length - compared.length),
    beforeDays: middle(compared.map((pace) => pace.before)),
    afterDays: middle(compared.map((pace) => pace.after)),
    changePercent: middle(
      compared.map((pace) => (pace.after / pace.before - 1) * 100),
    ),
    earlier: compared.filter((pace) => pace.after < pace.before).length,
    later: compared.filter((pace) => pace.after > pace.before).length,
    rewardsIssued: rewards.length,
    rewardsUsed: rewards.filter(
      (reward) => reward.appointment?.status === "COMPLETED",
    ).length,
    leftProgram,
    friendsCame,
  };
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) /
      86_400_000,
  );
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Mediana, com uma casa; `null` sem ninguém. */
export function middle(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const half = Math.floor(sorted.length / 2);
  return round(
    sorted.length % 2 === 1
      ? sorted[half]
      : (sorted[half - 1] + sorted[half]) / 2,
  );
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
