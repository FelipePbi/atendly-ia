import { z } from "zod";

/**
 * Funções que a administração libera por conta (D-248). Uma função nova entra
 * aqui e ganha nome e descrição em `FEATURES`; tudo nasce desligado.
 */
export const featureKeySchema = z.enum([
  "LOYALTY",
  "REFERRAL",
  "RECAP",
  "TIME_BUTTONS",
]);
export type FeatureKey = z.infer<typeof featureKeySchema>;

/** O texto é um só para a área administrativa e para o aviso à profissional. */
export const FEATURES: Record<
  FeatureKey,
  { name: string; description: string; enabledText: string; disabledText: string }
> = {
  LOYALTY: {
    name: "Cartão fidelidade",
    description: "Selos por visita e prêmio ao completar o cartão.",
    enabledText:
      "Monte seu cartão: suas clientes ganham selos por visita e acompanham tudo em uma página só delas.",
    disabledText:
      "O cartão saiu do ar para você e para as clientes. Selos e prêmios ficam guardados.",
  },
  REFERRAL: {
    name: "Indique e ganhe",
    description: "Código e link de presente de cada cliente, e prêmio para as duas.",
    enabledText:
      "Escolha o que cada uma ganha: suas clientes recebem um código para indicar amigas.",
    disabledText:
      "O indique e ganhe saiu do ar para você e para as clientes. Indicações e prêmios ficam guardados.",
  },
  RECAP: {
    name: "Retrospectiva",
    description:
      "O ano da cliente, na área dela, de dezembro a 10 de janeiro. Precisa do cartão ou do indique e ganhe.",
    enabledText:
      "Suas clientes podem ver como foi o ano delas com você e criar um story. O texto para divulgar está em Fidelidade.",
    disabledText:
      "A retrospectiva saiu do ar para você e para as clientes. As visitas continuam guardadas.",
  },
  TIME_BUTTONS: {
    name: "Horários em botões",
    description:
      "A IA oferece os horários também em botões de toque no WhatsApp. Em teste: alguns celulares podem não mostrar os botões.",
    enabledText:
      "Ao oferecer 2 ou 3 horários de um dia, a IA manda botões no WhatsApp, e a cliente pode só tocar em um.",
    disabledText:
      "A IA voltou a oferecer os horários só em texto. Nada muda na sua agenda.",
  },
};

export const FEATURE_KEYS = featureKeySchema.options;

/**
 * A área da cliente não tem função própria: existe com qualquer uma destas duas e
 * some sozinha sem nenhuma (D-250).
 */
export function customerAreaEnabled(enabled: Iterable<FeatureKey>): boolean {
  const on = new Set(enabled);
  return on.has("LOYALTY") || on.has("REFERRAL");
}

/** `GET /v1/features`: o que esta conta tem liberado. */
export const featureListSchema = z.object({
  enabled: z.array(featureKeySchema),
});
export type FeatureList = z.infer<typeof featureListSchema>;
