import { addDays } from "../../shared/date-time/calendar-date-time.js";

/**
 * Regras puras da Fidelidade (D-247, `08-Area-da-Cliente.md`). Nada aqui lê
 * banco nem relógio: datas chegam no fuso do negócio (`YYYY-MM-DD`).
 */

/** "No prazo" vai até uma semana depois da data esperada. */
export const ON_TIME_TOLERANCE_DAYS = 7;
/** Selos iniciais: um por visita anterior, no máximo dois. */
export const WELCOME_STAMPS_MAX = 2;
/** Sem visita por 12 meses, o cartão aberto vence. */
export const STAMPS_VALID_MONTHS = 12;

export interface RescheduleEvent {
  source: string;
  beforeDate: string;
  afterDate: string;
}

/**
 * Data que vale para o prazo. Quando a profissional adia, vale a data de
 * antes; quando a cliente muda (pela IA), vale a nova.
 */
export function promisedDate(
  visitDate: string,
  events: RescheduleEvent[],
): string {
  if (events.length === 0) return visitDate;
  let promised = events[0].beforeDate;
  for (const event of events) {
    const postponedByOwner =
      event.source === "USER" && event.afterDate > event.beforeDate;
    if (!postponedByOwner) promised = event.afterDate;
  }
  return promised < visitDate ? promised : visitDate;
}

/**
 * Voltou no prazo em pelo menos um serviço da visita. Serviço sem prazo, ou
 * que ela nunca fez, não dá o selo extra.
 */
export function returnedOnTime(input: {
  promised: string;
  serviceIds: string[];
  /** Última visita concluída de cada serviço, antes desta. */
  lastVisitByService: ReadonlyMap<string, string>;
  /** Prazo de volta de cada serviço, em dias. */
  intervalByService: ReadonlyMap<string, number | null>;
}): boolean {
  return input.serviceIds.some((id) => {
    const last = input.lastVisitByService.get(id);
    const interval = input.intervalByService.get(id);
    if (!last || !interval) return false;
    return input.promised <= addDays(last, interval + ON_TIME_TOLERANCE_DAYS);
  });
}

/** Selos iniciais, sem nunca completar o cartão sozinhos. */
export function welcomeStamps(
  previousVisits: number,
  stampsRequired: number,
): number {
  return Math.min(previousVisits, WELCOME_STAMPS_MAX, stampsRequired - 1);
}

/** Quantas visitas faltam, voltando sempre no prazo. */
export function visitsLeft(
  stamps: number,
  stampsRequired: number,
  onTimeBonus: number,
): number {
  return Math.ceil(Math.max(0, stampsRequired - stamps) / (1 + onTimeBonus));
}

export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export function stampsExpireOn(lastVisitDate: string): string {
  return addMonths(lastVisitDate, STAMPS_VALID_MONTHS);
}

export type RewardState =
  | "AVAILABLE"
  | "CANCELLED"
  | "EXPIRED"
  | "RESERVED"
  | "USED";

/**
 * Situação do prêmio, lida do atendimento ligado a ele: horário cancelado ou
 * com falta devolve o prêmio, sem outra escrita que possa ficar para trás.
 */
export function rewardState(
  reward: {
    cancelledAt: Date | null;
    expiresOn: string;
    appointment: { status: string } | null;
  },
  today: string,
): RewardState {
  if (reward.cancelledAt) return "CANCELLED";
  if (reward.appointment?.status === "COMPLETED") return "USED";
  if (reward.appointment?.status === "CONFIRMED") return "RESERVED";
  return reward.expiresOn < today ? "EXPIRED" : "AVAILABLE";
}
