import { z } from "zod";

// --- Logo do negócio (D-252) --------------------------------------------------
// Vai dentro da própria resposta, como `data:`: não existe endereço público de
// imagem para adivinhar, e a página da cliente não faz outro pedido.

export const BUSINESS_LOGO_MAX_BYTES = 100 * 1024;
/** Maior lado aceito. O app já reduz antes de enviar. */
export const BUSINESS_LOGO_MAX_SIDE = 512;
const PREFIX = "data:image/jpeg;base64,";

/** Só JPEG: o app converte, e um formato só é um formato só para conferir. */
export const businessLogoImageSchema = z
  .string()
  .max(PREFIX.length + Math.ceil(BUSINESS_LOGO_MAX_BYTES / 3) * 4)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/);

export const businessLogoInputSchema = z
  .object({ logo: businessLogoImageSchema })
  .strict();
export const businessLogoSchema = z.object({
  logo: businessLogoImageSchema.nullable(),
});

export type BusinessLogo = z.output<typeof businessLogoSchema>;
