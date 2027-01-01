import type { PrismaClient } from "../../generated/prisma/client.js";
import { instantToLocalDateTime } from "../../shared/date-time/calendar-date-time.js";
import {
  normalizePhone,
  phoneEquivalenceCandidates,
} from "../../shared/phone/phone.js";

/**
 * O que a cliente costuma fazer e o que ela já tem marcado (D-281), para a IA
 * não perguntar o serviço a quem vem sempre. Vale o histórico inteiro da
 * agenda, inclusive o importado, e não só o que a IA marcou.
 */

/** O mesmo número pode ser de mais de uma pessoa. */
const PEOPLE_LIMIT = 5;
/** Visitas recentes que definem o costume, e quantas precisam ser iguais. */
const HABIT_WINDOW = 5;
const HABIT_MIN = 3;
/** Atendimentos lidos: sobra para visitas com serviço que saiu do catálogo. */
const READ_LIMIT = 30;

export interface CustomerHistory {
  customerId: string;
  name: string | null;
  /** Serviços da última visita com serviço ainda no catálogo. */
  last: { date: string; services: string[] } | null;
  /** A combinação que se repete nas visitas recentes, ou nulo. */
  usual: string[] | null;
  /** Próximo horário marcado. Sem nome de serviço quando ele é discreto. */
  next: { date: string; startTime: string; services: string[] } | null;
}

export interface HistoryVisit {
  /** Dia no fuso do negócio, `AAAA-MM-DD`. */
  date: string;
  services: string[];
}

/** Visitas da mais nova para a mais antiga. Empate fica com a mais recente. */
export function usualServices(
  visits: readonly HistoryVisit[],
): string[] | null {
  const counts = new Map<string, { count: number; services: string[] }>();
  for (const { services } of visits.slice(0, HABIT_WINDOW)) {
    const key = JSON.stringify([...services].sort());
    const current = counts.get(key);
    counts.set(key, { count: (current?.count ?? 0) + 1, services });
  }
  const [best] = [...counts.values()].sort((a, b) => b.count - a.count);
  return best && best.count >= HABIT_MIN ? best.services : null;
}

export async function customerHistoryByPhone(
  prisma: PrismaClient,
  tenantId: string,
  phone: string,
  options: { timezone: string; now?: Date },
): Promise<CustomerHistory[]> {
  const now = options.now ?? new Date();
  const people = await prisma.customer.findMany({
    where: {
      tenantId,
      normalizedPhone: { in: phoneEquivalenceCandidates(normalizePhone(phone)) },
    },
    orderBy: { createdAt: "asc" },
    take: PEOPLE_LIMIT,
    select: { id: true, name: true },
  });
  const items = {
    select: {
      service: { select: { active: true, discreet: true, name: true } },
    },
    orderBy: { createdAt: "asc" as const },
  };
  return Promise.all(
    people.map(async ({ id, name }) => {
      const [past, future] = await Promise.all([
        prisma.appointment.findMany({
          where: {
            tenantId,
            customerId: id,
            status: { in: ["COMPLETED", "CONFIRMED"] },
            startAt: { lt: now },
          },
          orderBy: { startAt: "desc" },
          take: READ_LIMIT,
          select: { startAt: true, items },
        }),
        prisma.appointment.findFirst({
          where: {
            tenantId,
            customerId: id,
            status: "CONFIRMED",
            startAt: { gte: now },
          },
          orderBy: { startAt: "asc" },
          select: { startAt: true, items },
        }),
      ]);
      // Dois atendimentos no mesmo dia são uma visita, como no cartão. Serviço
      // que saiu do catálogo não pode ser oferecido, e o discreto não é citado
      // sem ela falar dele.
      const byDay = new Map<string, Set<string>>();
      for (const row of past) {
        const { date } = instantToLocalDateTime(row.startAt, options.timezone);
        const services = byDay.get(date) ?? new Set<string>();
        for (const { service } of row.items) {
          if (service.active && !service.discreet) services.add(service.name);
        }
        byDay.set(date, services);
      }
      const visits = [...byDay]
        .map(([date, services]) => ({ date, services: [...services] }))
        .filter((visit) => visit.services.length > 0);
      const start =
        future && instantToLocalDateTime(future.startAt, options.timezone);
      return {
        customerId: id,
        name,
        last: visits[0] ?? null,
        usual: usualServices(visits),
        next: start
          ? {
              date: start.date,
              startTime: start.time,
              services: future.items
                .filter(({ service }) => !service.discreet)
                .map(({ service }) => service.name),
            }
          : null,
      };
    }),
  );
}
