import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { InternalRequestContext } from "../../shared/auth/internal-auth.js";
import { instantToLocalDateTime } from "../../shared/date-time/calendar-date-time.js";
import {
  normalizePhone,
  phoneEquivalenceCandidates,
} from "../../shared/phone/phone.js";
import { databaseNow } from "../calendar/write-policy.js";
import {
  accountAccess,
  cardHolderId,
  tenantTimeZone,
} from "./loyalty-ledger.js";
import { discreetServices } from "./referral-service.js";

/**
 * Retrospectiva da cliente (D-267): o ano dela no negócio, de dezembro a 10 de
 * janeiro. Conta também o histórico importado, e só as visitas dela: quem
 * depende dela fica fora, porque isto vira imagem pública.
 */

export const RECAP_MIN_VISITS = 3;
const LAST_JANUARY_DAY = 10;
/** Uma vez só não é preferência nem mês de destaque. */
const MIN_TO_STAND_OUT = 2;
/** O mesmo número pode ser de mais de uma pessoa. */
const PEOPLE_LIMIT = 5;

export interface CustomerRecap {
  year: number;
  visits: number;
  /** De 1 a 12; nulo sem um mês à frente dos outros. */
  topMonth: number | null;
  /** Nulo quando falta dado, há empate ou o preferido é discreto. */
  favoriteService: string | null;
  /** Mês da primeira visita registrada, `AAAA-MM`. */
  since: string;
}

export interface RecapVisit {
  /** Dia no fuso do negócio, `AAAA-MM-DD`. */
  date: string;
  services: Array<{ id: string; name: string }>;
}

/** Ano que a retrospectiva conta neste dia, ou nulo fora da época. */
export function recapYear(date: string): number | null {
  const [year, month, day] = date.split("-").map(Number);
  if (month === 12) return year;
  return month === 1 && day <= LAST_JANUARY_DAY ? year - 1 : null;
}

/** O que está sozinho na frente, ou nulo. */
function leader<T>(counts: Map<T, number>): T | null {
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] < MIN_TO_STAND_OUT) return null;
  return second && second[1] === first[1] ? null : first[0];
}

const count = <T>(items: T[]) => {
  const counts = new Map<T, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return counts;
};

/** Dois atendimentos no mesmo dia são uma visita, como no cartão. */
export function buildRecap(
  year: number,
  visits: readonly RecapVisit[],
  firstDate: string,
  hidden: ReadonlySet<string>,
): CustomerRecap | null {
  const own = visits.filter((visit) => visit.date.startsWith(`${year}-`));
  const days = [...new Set(own.map((visit) => visit.date))];
  if (days.length < RECAP_MIN_VISITS) return null;
  const names = new Map<string, string>();
  const used = own.flatMap((visit) => {
    const ids = new Set(visit.services.map((service) => service.id));
    for (const service of visit.services) names.set(service.id, service.name);
    return [...ids];
  });
  // Conta o discreto também: escondê-lo e mostrar o segundo seria mentira.
  const favorite = leader(count(used));
  return {
    year,
    visits: days.length,
    topMonth: leader(count(days.map((day) => Number(day.slice(5, 7))))),
    favoriteService:
      favorite && !hidden.has(favorite) ? (names.get(favorite) ?? null) : null,
    since: firstDate.slice(0, 7),
  };
}

/** A retrospectiva de uma cliente, se for época, houver função e visitas. */
export async function customerRecap(
  prisma: PrismaClient,
  tenantId: string,
  customerId: string,
  now?: Date,
): Promise<CustomerRecap | null> {
  if (!(await accountAccess(prisma, tenantId)).recap) return null;
  const [timeZone, instant] = [
    await tenantTimeZone(prisma, tenantId),
    now ?? (await databaseNow(prisma)),
  ];
  const day = (value: Date) => instantToLocalDateTime(value, timeZone).date;
  const year = recapYear(day(instant));
  if (year === null) return null;
  const done = { tenantId, customerId, status: "COMPLETED" };
  const [rows, first, hidden] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        ...done,
        // Um dia de folga de cada lado: quem corta o ano é o fuso do negócio.
        startAt: {
          gte: new Date(Date.UTC(year - 1, 11, 31)),
          lt: new Date(Date.UTC(year + 1, 0, 2)),
        },
      },
      select: {
        startAt: true,
        items: { select: { serviceId: true, serviceNameSnapshot: true } },
      },
      orderBy: { startAt: "asc" },
    }),
    prisma.appointment.findFirst({
      where: done,
      orderBy: { startAt: "asc" },
      select: { startAt: true },
    }),
    discreetServices(prisma, tenantId),
  ]);
  if (!first) return null;
  return buildRecap(
    year,
    rows.map((row) => ({
      date: day(row.startAt),
      services: row.items.map((item) => ({
        id: item.serviceId,
        name: item.serviceNameSnapshot,
      })),
    })),
    day(first.startAt),
    hidden,
  );
}

/**
 * Quem escreve pediu a retrospectiva. Nulo quando ela não existe agora, e a
 * conversa segue como sempre. `customerId` nulo é "não há uma para este
 * número", sem dizer por quê; `areaCustomerId` é a cliente deste número que
 * tem página própria, para a resposta levar ao menos o link dela.
 */
export async function recapByPhone(
  prisma: PrismaClient,
  { tenantId }: InternalRequestContext,
  phone: string,
  now?: Date,
): Promise<{
  year: number;
  customerId: string | null;
  areaCustomerId: string | null;
} | null> {
  const access = await accountAccess(prisma, tenantId);
  if (!access.recap || (!access.card && !access.referral)) return null;
  const timeZone = await tenantTimeZone(prisma, tenantId);
  const instant = now ?? (await databaseNow(prisma));
  const year = recapYear(instantToLocalDateTime(instant, timeZone).date);
  if (year === null) return null;
  const people = await prisma.customer.findMany({
    where: {
      tenantId,
      loyaltyOptOutAt: null,
      normalizedPhone: { in: phoneEquivalenceCandidates(normalizePhone(phone)) },
    },
    orderBy: { createdAt: "asc" },
    take: PEOPLE_LIMIT,
    select: { id: true },
  });
  let areaCustomerId: string | null = null;
  for (const { id } of people) {
    // Quem tem responsável não tem página própria.
    if ((await cardHolderId(prisma, tenantId, id)) !== id) continue;
    if (await customerRecap(prisma, tenantId, id, instant)) {
      return { year, customerId: id, areaCustomerId: id };
    }
    areaCustomerId ??= id;
  }
  return { year, customerId: null, areaCustomerId };
}

export interface RecapSettings {
  on: boolean;
  /** Se as clientes já podem ver. */
  open: boolean;
  year: number;
  /** Quantas têm visitas bastantes. */
  customers: number;
  /** Visitas do ano sem serviço: contam, mas não para o preferido. */
  visitsWithoutService: number;
  /** Clientes, e não toques, que usaram esta edição (D-274). */
  used: { opened: number; ownPhoto: number; shared: number };
}

/** O que a profissional vê em Fidelidade. */
export async function recapSettings(
  prisma: PrismaClient,
  tenantId: string,
  now?: Date,
): Promise<RecapSettings> {
  const [timeZone, instant, access] = [
    await tenantTimeZone(prisma, tenantId),
    now ?? (await databaseNow(prisma)),
    await accountAccess(prisma, tenantId),
  ];
  const today = instantToLocalDateTime(instant, timeZone).date;
  const season = recapYear(today);
  const year = season ?? Number(today.slice(0, 4));
  const [totals] = await prisma.$queryRaw<
    Array<{ customers: number; visitsWithoutService: number }>
  >(Prisma.sql`
    WITH visits AS (
      SELECT a."id", a."customerId",
        (a."startAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date AS day
      FROM "Appointment" a
      JOIN "Customer" c ON c."tenantId" = a."tenantId" AND c."id" = a."customerId"
      WHERE a."tenantId" = ${tenantId} AND a."status" = 'COMPLETED'
        AND c."loyaltyOptOutAt" IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM "CustomerRelation" r
          WHERE r."tenantId" = a."tenantId" AND r."customerId" = a."customerId"
            AND r."status" = 'CONFIRMED')
    ), of_year AS (
      SELECT * FROM visits WHERE extract(year FROM day) = ${year}
    )
    SELECT
      (SELECT count(*)::int FROM (
        SELECT "customerId" FROM of_year GROUP BY "customerId"
        HAVING count(DISTINCT day) >= ${RECAP_MIN_VISITS}) ready) AS "customers",
      (SELECT count(*)::int FROM of_year v WHERE NOT EXISTS (
        SELECT 1 FROM "AppointmentItem" i
        WHERE i."tenantId" = ${tenantId} AND i."appointmentId" = v."id"
      )) AS "visitsWithoutService"`);
  const [used] = await prisma.$queryRaw<
    Array<{ opened: number; ownPhoto: number; shared: number }>
  >(Prisma.sql`
    SELECT
      count(DISTINCT "customerId") FILTER (WHERE 'RECAP' = ANY("actions"))::int AS "opened",
      count(DISTINCT "customerId") FILTER (WHERE 'OWN_PHOTO' = ANY("actions"))::int AS "ownPhoto",
      count(DISTINCT "customerId") FILTER (WHERE 'SHARE' = ANY("actions"))::int AS "shared"
    FROM "CustomerAreaVisit"
    WHERE "tenantId" = ${tenantId}
      AND ("openedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date
        BETWEEN make_date(${year}::int, 12, 1) AND make_date(${year + 1}::int, 1, ${LAST_JANUARY_DAY}::int)`);
  return { on: access.recap, open: season !== null, year, ...totals, used };
}

/** A escolha da profissional. Só chega aqui conta com a função liberada. */
export async function chooseRecap(
  prisma: PrismaClient,
  tenantId: string,
  on: boolean,
): Promise<RecapSettings> {
  await prisma.loyaltyAccess.updateMany({
    where: { tenantId },
    data: { recapHidden: !on },
  });
  return recapSettings(prisma, tenantId);
}
