import { z } from "zod";

/**
 * Funções que a administração libera por conta (D-248). Uma função nova entra
 * aqui e ganha nome e descrição em `FEATURES`; tudo nasce desligado.
 */
export const featureKeySchema = z.enum(["LOYALTY"]);
export type FeatureKey = z.infer<typeof featureKeySchema>;

/** O texto é um só para a área administrativa e para o aviso à profissional. */
export const FEATURES: Record<
  FeatureKey,
  { name: string; description: string; enabledText: string; disabledText: string }
> = {
  LOYALTY: {
    name: "Fidelidade",
    description:
      "Cartão fidelidade e área da cliente. Indique e ganhe entra aqui quando ficar pronto.",
    enabledText:
      "Monte seu cartão fidelidade: suas clientes ganham selos por visita e acompanham tudo em uma página só delas.",
    disabledText:
      "O cartão fidelidade e a página das clientes saíram do ar. Selos e prêmios ficam guardados.",
  },
};

export const FEATURE_KEYS = featureKeySchema.options;

/** `GET /v1/features`: o que esta conta tem liberado. */
export const featureListSchema = z.object({
  enabled: z.array(featureKeySchema),
});
export type FeatureList = z.infer<typeof featureListSchema>;
