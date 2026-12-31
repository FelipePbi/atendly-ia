import {
  AREA_COVER_MAX_BYTES,
  AREA_COVER_MAX_SIDE,
  type AreaDesign,
  CARD_ART_MAX_BYTES,
  CARD_ART_MAX_SIDE,
  DEFAULT_APPEARANCE,
  type LoyaltyAppearance,
  type LoyaltyAppearanceInput,
  loyaltyAppearanceInputSchema,
} from "@avenly-ia/public-api-contract";

import { getPrisma } from "../../lib/prisma.js";
import { jpegBytes, PNG, pngBytes, toDataUrl } from "./business-logo.js";

/**
 * Visual do cartão e da página da cliente (D-254). É do negócio, como a logo:
 * trocar vale na hora, também para os cartões abertos.
 */
export async function readAppearance(
  tenantId: string,
): Promise<LoyaltyAppearance> {
  const row = await getPrisma().loyaltyAppearance.findUnique({
    where: { tenantId },
    select: { art: true, cover: true, design: true, invitePhoto: true },
  });
  // Modelo que saiu do contrato volta ao padrão, em vez de derrubar a página.
  const design = loyaltyAppearanceInputSchema.safeParse(row?.design);
  return {
    ...(design.success ? design.data : DEFAULT_APPEARANCE),
    cover: row?.cover ? toDataUrl(row.cover) : null,
    art: row?.art ? PNG + Buffer.from(row.art).toString("base64") : null,
    invitePhoto: row?.invitePhoto ? toDataUrl(row.invitePhoto) : null,
  };
}

/**
 * Página de uma cliente: a que ela escolheu, se a profissional deixa (D-270).
 * Travar não apaga a escolha; ela volta a valer se for liberada de novo.
 */
export function pageOf(
  { customerLook, page }: LoyaltyAppearance,
  look: AreaDesign | null,
): AreaDesign {
  return (customerLook && look) || page;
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

/** A foto do convite (D-262). */
export async function saveInvitePhoto(
  tenantId: string,
  photo: string,
): Promise<void> {
  const invitePhoto = jpegBytes(photo, {
    bytes: AREA_COVER_MAX_BYTES,
    field: "invitePhoto",
    side: AREA_COVER_MAX_SIDE,
  });
  await getPrisma().loyaltyAppearance.upsert({
    where: { tenantId },
    create: { tenantId, invitePhoto },
    update: { invitePhoto },
  });
}

export async function removeInvitePhoto(tenantId: string): Promise<void> {
  await getPrisma().loyaltyAppearance.updateMany({
    where: { tenantId },
    data: { invitePhoto: null },
  });
}

/** A imagem que ela escolheu para o convite; nula é a do modelo. */
export function invitePicture(
  { art, cover, invite, invitePhoto }: LoyaltyAppearance,
  logo: string | null,
): { fit: "contain" | "cover"; image: string } | null {
  const image = { art, cover, logo, own: invitePhoto, theme: null }[
    invite.picture
  ];
  if (!image) return null;
  const whole = invite.picture === "art" || invite.picture === "logo";
  return { fit: whole ? "contain" : "cover", image };
}

/** A imagem dela no cartão (D-261). */
export async function saveArt(tenantId: string, art: string): Promise<void> {
  const image = pngBytes(art, {
    bytes: CARD_ART_MAX_BYTES,
    field: "art",
    side: CARD_ART_MAX_SIDE,
  });
  await getPrisma().loyaltyAppearance.upsert({
    where: { tenantId },
    create: { tenantId, art: image },
    update: { art: image },
  });
}

export async function removeArt(tenantId: string): Promise<void> {
  await getPrisma().loyaltyAppearance.updateMany({
    where: { tenantId },
    data: { art: null },
  });
}
