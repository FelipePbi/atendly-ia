import { createHash, createHmac } from "node:crypto";

import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors/app-error.js";

export const AREA_CODE_PATTERN = /^[\w-]{32}$/u;

/**
 * Código do link. Sai de um segredo do servidor, da cliente e da versão: dá
 * para mostrar o mesmo link de novo sem guardá-lo, e trocar é subir a versão.
 */
export function customerAreaCode(
  tenantId: string,
  customerId: string,
  version: number,
): string {
  if (!env.INTERNAL_SERVICE_TOKEN) {
    throw new AppError(
      "CONFIGURATION_ERROR",
      "The customer area needs INTERNAL_SERVICE_TOKEN.",
      500,
    );
  }
  return createHmac("sha256", env.INTERNAL_SERVICE_TOKEN)
    .update(
      JSON.stringify(["avenly:customer-area:v1", tenantId, customerId, version]),
    )
    .digest("base64url")
    .slice(0, 32);
}

export function customerAreaHash(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}
