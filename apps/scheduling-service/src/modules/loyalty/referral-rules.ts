import { randomInt } from "node:crypto";

import { z } from "zod";

/** Regras puras do Indique e ganhe (D-249, `08-Area-da-Cliente.md`). */

/** Indicação esquecida pode ser anotada até 30 dias depois da primeira visita. */
export const LATE_REFERRAL_DAYS = 30;
/** O Início pergunta "alguém indicou?" só na primeira semana. */
export const ASK_REFERRAL_DAYS = 7;

const INVITE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_PATTERN = /^[A-HJ-KMNP-Z2-9]{10}$/u;

/** Vai escrito na mensagem da amiga: sem letra que se confunde com número. */
export function newInviteCode(): string {
  return Array.from(
    { length: 10 },
    () => INVITE_LETTERS[randomInt(INVITE_LETTERS.length)],
  ).join("");
}

/** `MARIA4821`: o primeiro nome e quatro números, para dizer em voz alta. */
export function newShareCode(name: string | null): string {
  const first = foldCode(name?.trim().split(/\s+/u)[0] ?? "").replace(/\d/gu, "");
  const word = first.length >= 2 ? first.slice(0, 10) : "AMIGA";
  return `${word}${randomInt(1_000, 10_000)}`;
}

/** Como a pessoa escreve: "maria 4821", "María-4821". */
export function foldCode(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[^\p{L}\d]/gu, "")
    .toUpperCase()
    .replace(/[^A-Z\d]/gu, "");
}

const termsSchema = z.object({
  kind: z.enum(["DISCOUNT", "SERVICE", "STAMPS", "TEXT"]),
  /** Nome do serviço congelado, o texto do desconto, dos selos ou o livre. */
  name: z.string(),
  serviceId: z.string().nullable(),
  amount: z.number().nullable(),
  stamps: z.number().nullable(),
});

/** O que um lado ganha, como valia no dia em que a indicação foi registrada. */
export type ReferralTerms = z.output<typeof termsSchema>;

export function readTerms(value: unknown): ReferralTerms {
  return termsSchema.parse(value);
}

export function money(amount: number): string {
  const value = new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `R$ ${value}`;
}

export function stampsName(stamps: number): string {
  return `${stamps} ${stamps === 1 ? "selo" : "selos"} no cartão fidelidade`;
}

/** Como a oferta é dita para a cliente e para a amiga. */
export function offerText(
  terms: ReferralTerms,
  hiddenServices: ReadonlySet<string> = new Set(),
): string {
  if (terms.kind !== "SERVICE") return terms.name;
  return terms.serviceId && hiddenServices.has(terms.serviceId)
    ? "Um atendimento grátis"
    : `${terms.name} grátis`;
}
