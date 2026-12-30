import {
  AREA_COVER_MAX_BYTES,
  AREA_COVER_MAX_SIDE,
  type CustomerAreaPhoto,
} from "@avenly-ia/public-api-contract";
import type { FastifyRequest } from "fastify";

import type { SchedulingClient } from "../../clients/scheduling/index.js";
import { withDbScope } from "../../lib/db-scope.js";
import { readAppearance } from "../loyalty/appearance.js";
import { jpegBytes } from "../loyalty/business-logo.js";
import { contactPhoto } from "../whatsapp/contact-photo.js";

type Internal = NonNullable<
  Awaited<ReturnType<SchedulingClient["customerAreaPhoto"]>>
>;

/** O que a página mostra: a que ela pôs, a do WhatsApp ou nenhuma (D-263). */
export async function shownPhoto(
  request: FastifyRequest,
  { choice, phone, tenantId }: Internal,
): Promise<CustomerAreaPhoto> {
  if (choice.kind === "OWN") {
    return {
      photo: `data:image/jpeg;base64,${choice.image}`,
      source: "OWN",
    };
  }
  if (choice.kind === "HIDDEN") return { photo: null, source: "HIDDEN" };
  const found = await withDbScope(tenantId, () =>
    contactPhoto(
      request,
      { role: "OWNER", tenantId, userId: "customer-area" },
      phone,
      "full",
    ),
  );
  // Só o que toda tela sabe abrir e nenhuma executa.
  const type = /^image\/(?:jpeg|png|webp)\b/u.exec(found?.contentType ?? "")?.[0];
  return {
    photo:
      found && type
        ? `data:${type};base64,${found.body.toString("base64")}`
        : null,
    source: "WHATSAPP",
  };
}

/** A profissional deixou a página usar a foto da cliente. */
export async function usesCustomerPhoto(tenantId: string): Promise<boolean> {
  const { heroPhoto } = await withDbScope(tenantId, () =>
    readAppearance(tenantId),
  );
  return heroPhoto === "customer";
}

/** O JPEG que ela mandou, conferido, em base64 puro. */
export function photoBase64(photo: string): string {
  return jpegBytes(photo, {
    bytes: AREA_COVER_MAX_BYTES,
    field: "photo",
    side: AREA_COVER_MAX_SIDE,
  }).toString("base64");
}
