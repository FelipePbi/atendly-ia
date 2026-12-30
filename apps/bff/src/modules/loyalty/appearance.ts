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

import { AppError } from "../../lib/errors.js";
import { getPrisma } from "../../lib/prisma.js";
import { jpegBytes, toDataUrl } from "./business-logo.js";

const PNG = "data:image/png;base64,";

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
  const image = Buffer.from(art.slice(PNG.length), "base64");
  const size = pngSize(image);
  if (
    !size ||
    image.length > CARD_ART_MAX_BYTES ||
    Math.max(size.width, size.height) > CARD_ART_MAX_SIDE
  ) {
    throw new AppError("VALIDATION_ERROR", "This is not a valid image.", 400, {
      art: ["Expected a small PNG image."],
    });
  }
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

const PNG_START = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const PNG_END = Buffer.from("0000000049454e44ae426082", "hex");

/** Medidas do cabeçalho; `null` para o que não é PNG inteiro. */
export function pngSize(
  bytes: Buffer,
): { height: number; width: number } | null {
  if (
    bytes.length < 45 ||
    !bytes.subarray(0, 16).equals(PNG_START) ||
    !bytes.subarray(-12).equals(PNG_END)
  ) {
    return null;
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  return width > 0 && height > 0 ? { height, width } : null;
}
