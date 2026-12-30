import {
  BUSINESS_LOGO_MAX_BYTES,
  BUSINESS_LOGO_MAX_SIDE,
} from "@avenly-ia/public-api-contract";

import { AppError } from "../../lib/errors.js";
import { getPrisma } from "../../lib/prisma.js";

/**
 * Logo do negócio (D-252). O app manda um JPEG já reduzido; aqui se confere o
 * que chegou, porque a imagem abre no celular de quem não tem conta nenhuma.
 */
const PREFIX = "data:image/jpeg;base64,";

export function toDataUrl(image: Uint8Array): string {
  return PREFIX + Buffer.from(image).toString("base64");
}

/** Os bytes de um JPEG inteiro dentro dos limites, ou a recusa. */
export function jpegBytes(
  dataUrl: string,
  limits: { bytes: number; field: string; side: number },
): Buffer<ArrayBuffer> {
  const image = Buffer.from(dataUrl.slice(PREFIX.length), "base64");
  const size = jpegSize(image);
  if (
    !size ||
    image.length > limits.bytes ||
    Math.max(size.width, size.height) > limits.side
  ) {
    throw new AppError("VALIDATION_ERROR", "This is not a valid image.", 400, {
      [limits.field]: ["Expected a small JPEG image."],
    });
  }
  return image;
}

export async function readLogo(tenantId: string): Promise<string | null> {
  const row = await getPrisma().businessLogo.findUnique({
    where: { tenantId },
    select: { image: true },
  });
  return row ? toDataUrl(row.image) : null;
}

export async function saveLogo(tenantId: string, logo: string): Promise<void> {
  const image = jpegBytes(logo, {
    bytes: BUSINESS_LOGO_MAX_BYTES,
    field: "logo",
    side: BUSINESS_LOGO_MAX_SIDE,
  });
  await getPrisma().businessLogo.upsert({
    where: { tenantId },
    create: { tenantId, image },
    update: { image },
  });
}

export async function removeLogo(tenantId: string): Promise<void> {
  await getPrisma().businessLogo.deleteMany({ where: { tenantId } });
}

/**
 * Largura e altura lidas do cabeçalho, sem abrir a imagem. `null` para o que não
 * é JPEG inteiro: outro arquivo com o nome trocado, ou envio cortado no meio.
 */
export function jpegSize(
  bytes: Buffer,
): { height: number; width: number } | null {
  if (
    bytes.length < 4 ||
    bytes.readUInt16BE(0) !== 0xffd8 ||
    bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
  ) {
    return null;
  }
  let at = 2;
  while (at + 9 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    // Quadro (SOF0 a SOF15), menos as tabelas que usam a mesma faixa.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = bytes.readUInt16BE(at + 5);
      const width = bytes.readUInt16BE(at + 7);
      return height > 0 && width > 0 ? { height, width } : null;
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}
