/**
 * Resposta da cliente a uma cobranca (D-244).
 *
 * Sem este bloco a IA lia "ja paguei" sem saber do que se tratava. Ela tambem
 * nao tem como conferir pagamento: quem da baixa e a profissional.
 */

/** Marca as saidas de cobranca; o resto do id e a cobranca e a tentativa. */
export const CHARGE_CORRELATION_PREFIX = "charge:";

/** Por quanto tempo a cobranca segue no contexto da conversa. */
const CONTEXT_MS = 14 * 86_400_000;

/** O texto da ultima cobranca ainda recente nas mensagens da conversa. */
export function recentChargeText(
  messages: ReadonlyArray<{
    body: string;
    correlationId?: string | null;
    createdAt: Date;
  }>,
  now: Date,
): string | null {
  const charges = messages
    .filter(
      (message) =>
        message.correlationId?.startsWith(CHARGE_CORRELATION_PREFIX) &&
        now.getTime() - message.createdAt.getTime() <= CONTEXT_MS,
    )
    .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
  return charges.at(-1)?.body ?? null;
}

export function buildChargePrompt(text: string | null | undefined): string[] {
  if (!text) return [];
  return [
    "COBRANCA ENVIADA NESTA CONVERSA:",
    `- A profissional pediu para lembrar esta cliente de um valor em aberto, e ela recebeu: "${text}"`,
    "- Voce nao tem como conferir pagamento. Nunca diga que o pagamento foi recebido, confirmado ou que esta tudo certo com o valor.",
    "- Se a cliente disser que ja pagou, ou combinar um dia ou um jeito de pagar, chame ask_owner com o que ela disse (exemplo: Fulana diz que paga dia 10, tudo bem?), agradeca e diga que vai avisar a profissional.",
    "- Se ela contestar o valor ou se incomodar, nao discuta nem insista: chame request_human_handoff.",
    "- Nao repita a cobranca, nao mude o valor e nao ofereca desconto ou parcelamento. Se ela falar de outro assunto, atenda normalmente.",
  ];
}
