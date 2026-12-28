import type { Charge } from "@/data";
import { BffHttpError } from "@/data";
import {
  formatMoney,
  weekdayOf,
  weekdayShort,
} from "@/features/revenue/revenueFormat";

const DAY_MS = 86_400_000;

export type ChargeView = "all" | "overdue" | "paid" | "today" | "week";
export type DueState = "later" | "none" | "overdue" | "today" | "week";

function days(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** Domingo da semana de `today` (a semana do app vai de segunda a domingo). */
function endOfWeek(today: string): string {
  const left = (7 - weekdayOf(today)) % 7;
  return new Date(Date.parse(today) + left * DAY_MS).toISOString().slice(0, 10);
}

export function dueState(dueDate: string | null, today: string): DueState {
  if (!dueDate) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return dueDate <= endOfWeek(today) ? "week" : "later";
}

/** "21/12". */
export function shortDate(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** "Atrasada há 3 dias", "Vence hoje", "Vence sex, 10/01", "Sem prazo". */
export function dueLabel(dueDate: string | null, today: string): string {
  if (!dueDate) return "Sem prazo";
  const distance = days(today, dueDate);
  if (distance === 0) return "Vence hoje";
  if (distance === 1) return "Vence amanhã";
  if (distance === -1) return "Venceu ontem";
  if (distance < 0) return `Atrasada há ${-distance} dias`;
  return `Vence ${weekdayShort(weekdayOf(dueDate))}, ${shortDate(dueDate)}`;
}

export function chargeName(charge: Charge): string {
  return charge.customerName?.trim() || "Cliente sem nome";
}

/** "Manicure · 21/12", ou o que houver. */
export function chargeOrigin(charge: Charge): string {
  return [
    charge.services.join(" + "),
    charge.appointmentDate ? shortDate(charge.appointmentDate) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Atrasadas, de hoje e desta semana: "esta semana" inclui hoje. */
export function matchesView(
  charge: Charge,
  view: ChargeView,
  today: string,
): boolean {
  if (view === "all" || view === "paid") return true;
  const state = dueState(charge.dueDate, today);
  if (view === "week") return state === "week" || state === "today";
  return state === view;
}

export function totalRemaining(charges: readonly Charge[]): number {
  // Em centavos: 0,1 + 0,2 não vira 0,30000000000000004 na tela.
  return (
    charges.reduce((sum, item) => sum + Math.round(item.remaining * 100), 0) /
    100
  );
}

/**
 * O texto que sai para a cliente. Os três campos entre colchetes viram o que é
 * dela na hora do envio; com uma cliente só, a tela já os mostra trocados.
 */
export const MESSAGE_TEMPLATE =
  "Oi, [nome]! Tudo bem? Passando pra lembrar do valor de [valor] [atendimento]. Quando puder acertar, me avisa por aqui.";

export function fillMessage(template: string, charge: Charge): string {
  const services = charge.services.join(" + ");
  const visit = charge.appointmentDate
    ? `do dia ${shortDate(charge.appointmentDate)}${services ? ` (${services})` : ""}`
    : "que ficou em aberto";
  const first = charge.customerName?.trim().split(/\s+/u)[0] ?? "";
  return template
    .replace(/,? ?\[nome\]/gu, (match) =>
      first ? match.replace("[nome]", () => first) : "",
    )
    .replaceAll("[valor]", () =>
      // Espaço comum: o "não quebrável" do formatador não é de quem digita.
      formatMoney(charge.remaining).replace(/\s/gu, " "),
    )
    .replaceAll("[atendimento]", () => visit)
    .replace(/ {2,}/gu, " ")
    .trim();
}

export function chargeErrorCode(caught: unknown): string | null {
  if (!(caught instanceof BffHttpError)) return null;
  const details = caught.details as { upstreamCode?: unknown } | undefined;
  return typeof details?.upstreamCode === "string"
    ? details.upstreamCode
    : null;
}

export function chargeError(caught: unknown, fallback: string): string {
  switch (chargeErrorCode(caught)) {
    case "CHARGE_ALREADY_OPEN":
      return "Este atendimento já tem uma cobrança em aberto.";
    case "CHARGE_AMOUNT_BELOW_PAID":
      return "O valor precisa ser maior do que ela já pagou.";
    case "CHARGE_APPOINTMENT_NOT_ATTENDED":
      return "Atendimento cancelado ou com falta não tem o que cobrar.";
    case "CHARGE_CHANGED":
    case "CHARGE_NOT_OPEN":
      return "Esta cobrança mudou enquanto a tela estava aberta. Confira de novo.";
    case "CHARGE_INVALID_PHONE":
      return "Esta cliente está sem um telefone válido no cadastro.";
    case "CHARGE_PAYMENT_ABOVE_REMAINING":
      return "O valor é maior do que o que falta pagar.";
    case "CHANNEL_NOT_CONNECTED":
      return "O WhatsApp está desconectado. Reconecte para enviar.";
    default:
      return fallback;
  }
}
