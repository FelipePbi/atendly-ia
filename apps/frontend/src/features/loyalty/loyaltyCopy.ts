import {
  type AppointmentLoyalty,
  BffHttpError,
  type LoyaltyCard,
  type LoyaltyReward,
  type Service,
} from "@/data";
import { CARD_SWATCH_HEX, readableInk } from "@/features/agenda/weekBarLabel";
import { SERVICE_COLOR_OPTIONS } from "@/shared/serviceColor";

/** As seis cores do produto, já no tom que aceita texto branco por cima. */
export const CARD_COLORS = SERVICE_COLOR_OPTIONS.map((option) => ({
  hex: CARD_SWATCH_HEX[option.value],
  label: option.label,
}));

export function cardInk(color: string): string {
  return readableInk([color]);
}

/** "Studio Bella" → "SB". */
export function businessInitials(name: string): string {
  return name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase("pt-BR"))
    .join("");
}

export function plural(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}

/** "15/01". */
export function dayMonth(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

export function customerName(name: string | null): string {
  return name?.trim() || "Cliente sem nome";
}

/** "Falta 1 selo", "Faltam 3 selos". */
export function missingLabel(
  card: Pick<LoyaltyCard, "stamps" | "stampsRequired">,
): string {
  const left = Math.max(0, card.stampsRequired - card.stamps);
  return left === 1 ? "Falta 1 selo" : `Faltam ${left} selos`;
}

/** Quando a cliente completa, ou o que falta para saber. */
export function progressDetail(card: LoyaltyCard): string {
  if (card.completesOn) return `Completa em ${dayMonth(card.completesOn)}`;
  if (card.nextVisitDate) return `Volta em ${dayMonth(card.nextVisitDate)}`;
  return "Sem horário marcado";
}

export function rewardDetail(reward: LoyaltyReward): string {
  switch (reward.state) {
    case "RESERVED":
      return reward.appointmentDate
        ? `Reservado para ${dayMonth(reward.appointmentDate)}`
        : "Reservado";
    case "USED":
      return reward.appointmentDate
        ? `Usado em ${dayMonth(reward.appointmentDate)}`
        : "Usado";
    case "EXPIRED":
      return `Venceu em ${dayMonth(reward.expiresOn)}`;
    case "CANCELLED":
      return "Cancelado";
    default:
      return `Vale até ${dayMonth(reward.expiresOn)}`;
  }
}

/** A etiqueta de um atendimento na agenda do dia. */
export function appointmentTag(
  loyalty: AppointmentLoyalty | undefined,
): string | null {
  if (!loyalty) return null;
  if (loyalty.attached || loyalty.available.length > 0) return "Tem prêmio";
  if (loyalty.completesCard) return "Completa o cartão";
  return loyalty.referredBy ? "Veio por indicação" : null;
}

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function monthName(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
}

/** "45 min", "4 horas", "1h30". */
export function hoursLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return plural(hours, "hora", "horas");
  return `${hours}h${String(rest).padStart(2, "0")}`;
}

/** Selos iniciais de quem já era cliente, no primeiro cartão. */
const WELCOME_STAMPS = 2;

export interface CostLine {
  label: string;
  visits: number;
  /** Quanto o prêmio representa do que ela pagou; nulo sem preço certo. */
  percent: number | null;
}

/**
 * O custo do prêmio nas três situações que mudam a conta. O selo por voltar no
 * prazo dobra a velocidade de quem é pontual: sem ele à vista, uma meta de 6
 * parece custar 11% e custa 22%.
 */
export function costLines(input: {
  onTimeBonus: number;
  rewardValue: number | null;
  stampsRequired: number;
  visitValue: number | null;
}): CostLine[] {
  const pace = 1 + input.onTimeBonus;
  const line = (label: string, visits: number): CostLine => ({
    label,
    visits,
    percent:
      input.rewardValue && input.visitValue
        ? Math.round((input.rewardValue / (visits * input.visitValue)) * 100)
        : null,
  });
  return [
    line("Volta sempre no prazo", Math.ceil(input.stampsRequired / pace)),
    ...(input.onTimeBonus > 0
      ? [line("Sempre atrasa", input.stampsRequired)]
      : []),
    line(
      "Já era cliente, no primeiro cartão",
      Math.max(
        1,
        Math.ceil((input.stampsRequired - WELCOME_STAMPS) / pace),
      ),
    ),
  ];
}

/** Preço de uma visita comum: a média dos serviços de preço fixo que contam. */
export function averageVisitValue(
  services: readonly Service[],
  eligibleIds: readonly string[],
): number | null {
  const prices = services.flatMap((service) =>
    service.active &&
    service.priceType === "FIXED" &&
    service.price &&
    (eligibleIds.length === 0 || eligibleIds.includes(service.id))
      ? [service.price]
      : [],
  );
  return prices.length === 0
    ? null
    : prices.reduce((sum, price) => sum + price, 0) / prices.length;
}

/** O texto que a profissional publica, se quiser: não há disparo. */
export function announcement(input: {
  businessName: string;
  rewardName: string;
  stampsRequired: number;
}): string {
  return `Novidade no ${input.businessName}! Agora toda visita vale selo no seu cartão fidelidade. Completou ${input.stampsRequired}, ganhou: ${input.rewardName}. E quem volta no prazo ganha selo a mais. Quer ver o seu? Me chama no WhatsApp 💛`;
}

export function loyaltyErrorCode(caught: unknown): string | null {
  if (!(caught instanceof BffHttpError)) return null;
  const details = caught.details as { upstreamCode?: unknown } | undefined;
  return typeof details?.upstreamCode === "string"
    ? details.upstreamCode
    : null;
}

export function loyaltyError(caught: unknown, fallback: string): string {
  switch (loyaltyErrorCode(caught)) {
    case "LOYALTY_ADJUSTMENT_OUT_OF_RANGE":
      return "Esse total não cabe no cartão. Confira a quantidade.";
    case "LOYALTY_APPOINTMENT_NOT_ATTENDED":
      return "Atendimento cancelado ou com falta não usa prêmio.";
    case "LOYALTY_REQUEST_ALREADY_APPLIED":
      return "A correção anterior já tinha entrado. Feche e confira o total antes de fazer outra.";
    case "LOYALTY_STAMP_SPENT":
      return "Este selo já virou um prêmio usado, e não dá mais para cancelar.";
    case "LOYALTY_NOT_ENABLED":
      return "O cartão fidelidade está desligado.";
    case "LOYALTY_NOT_PARTICIPATING":
      return "Esta cliente está fora da fidelidade.";
    case "LOYALTY_REWARD_ALREADY_ATTACHED":
      return "Este atendimento já tem um prêmio.";
    case "LOYALTY_REWARD_NOT_ATTACHED":
    case "LOYALTY_REWARD_NOT_AVAILABLE":
      return "Este prêmio mudou enquanto a tela estava aberta. Confira de novo.";
    case "LOYALTY_REWARD_SERVICE_INACTIVE":
      return "O serviço do prêmio está desativado. Escolha outro.";
    default:
      return fallback;
  }
}
