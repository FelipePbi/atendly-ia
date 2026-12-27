import { z } from "zod";

export const BUSINESS_MODALITIES = ["ON_SITE", "AT_HOME", "ONLINE"] as const;
export type BusinessModality = (typeof BUSINESS_MODALITIES)[number];

// Rotulos usados no prompt (tenant-context.ts); vocabulario alinhado ao enum
// "BusinessModality" do Postgres (Goal018/WU-01).
export const BUSINESS_MODALITY_LABELS: Record<BusinessModality, string> = {
  ON_SITE: "atendimento presencial no endereco do negocio",
  AT_HOME: "atendimento a domicilio",
  ONLINE: "atendimento online",
};

export const businessContextSchema = z.object({
  // Incrementado a cada mudanca de dado de negocio no BFF; usado para saber
  // se a projecao gravada em AiTenantConfig.settings esta atrasada.
  version: z.number().int().nonnegative().default(1),
  businessName: z.string().trim().default(""),
  timezone: z.string().trim().default("America/Sao_Paulo"),
  segment: z.string().trim().default(""),
  modalities: z.array(z.enum(BUSINESS_MODALITIES)).default([]),
  address: z.string().trim().default(""),
  directions: z.string().trim().default(""),
  parking: z.string().trim().default(""),
  accessibility: z.string().trim().default(""),
  paymentMethods: z.string().trim().default(""),
  instagram: z.string().trim().default(""),
});

export type BusinessContext = z.infer<typeof businessContextSchema>;

export const DEFAULT_BUSINESS_CONTEXT: BusinessContext = {
  version: 1,
  businessName: "",
  timezone: "America/Sao_Paulo",
  segment: "",
  modalities: [],
  address: "",
  directions: "",
  parking: "",
  accessibility: "",
  paymentMethods: "",
  instagram: "",
};

/** Textos opcionais que a IA responde; vazio nao vira linha no prompt. */
export function businessDetails(
  context: BusinessContext,
): Array<[label: string, value: string]> {
  const instagram = context.instagram ? `@${context.instagram}` : "";
  return (
    [
      ["Como chegar", context.directions],
      ["Estacionamento", context.parking],
      ["Acessibilidade", context.accessibility],
      ["Formas de pagamento e parcelamento", context.paymentMethods],
      ["Instagram", instagram],
    ] as Array<[string, string | undefined]>
  ).flatMap(([label, value]) =>
    value ? [[label, value.replace(/\s+/g, " ")] as [string, string]] : [],
  );
}

export function normalizeBusinessContext(value: unknown): BusinessContext {
  const parsed = businessContextSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_BUSINESS_CONTEXT;
}

export function businessContextConfigured(context: BusinessContext): boolean {
  return context.businessName.length >= 2;
}
