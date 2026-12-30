import {
  AREA_COVER_MAX_BYTES,
  AREA_COVER_MAX_SIDE,
  DEFAULT_APPEARANCE,
  type LoyaltyAppearance,
  type LoyaltyAppearanceInput,
  loyaltyAppearanceInputSchema,
} from "@avenly-ia/public-api-contract";

import { getPrisma } from "../../lib/prisma.js";
import { jpegBytes, toDataUrl } from "./business-logo.js";

/**
 * Visual do cartão e da página da cliente (D-254). É do negócio, como a logo:
 * trocar vale na hora, também para os cartões abertos.
 */
export async function readAppearance(
  tenantId: string,
): Promise<LoyaltyAppearance> {
  const row = await getPrisma().loyaltyAppearance.findUnique({
    where: { tenantId },
    select: { cover: true, design: true },
  });
  // Modelo que saiu do contrato volta ao padrão, em vez de derrubar a página.
  const design = loyaltyAppearanceInputSchema.safeParse(row?.design);
  return {
    ...(design.success ? design.data : DEFAULT_APPEARANCE),
    cover: row?.cover ? toDataUrl(row.cover) : null,
  };
}

export async function saveAppearance(
  tenantId: string,
  design: LoyaltyAppearanceInput,
): Promise<void> {
  await getPrisma().loyaltyAppearance.upsert({
    where: { tenantId },
    create: { tenantId, design },
    update: { design },
  });
}

export async function saveCover(
  tenantId: string,
  cover: string,
): Promise<void> {
  const image = jpegBytes(cover, {
    bytes: AREA_COVER_MAX_BYTES,
    field: "cover",
    side: AREA_COVER_MAX_SIDE,
  });
  await getPrisma().loyaltyAppearance.upsert({
    where: { tenantId },
    create: { tenantId, cover: image },
    update: { cover: image },
  });
}

export async function removeCover(tenantId: string): Promise<void> {
  await getPrisma().loyaltyAppearance.updateMany({
    where: { tenantId },
    data: { cover: null },
  });
}
