import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors.js";
import { dataResponse } from "../../lib/http.js";
import { requireTenantContext } from "../../lib/tenant-context.js";
import { lookupPostalCode } from "./postal-code.js";

const paramsSchema = z.object({
  postalCode: z.string().regex(/^\d{5}-?\d{3}$/u),
});

/**
 * Endereço pelo CEP (D-215). Nunca é erro de tela: CEP inexistente e serviço
 * fora do ar voltam como `address: null`, e a pessoa digita.
 */
export async function registerV1AddressRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get(
    "/v1/address/postal-code/:postalCode",
    { preHandler: requireTenantContext },
    async (request) => {
      const params = paramsSchema.safeParse(request.params);
      if (!params.success) {
        throw new AppError("VALIDATION_ERROR", "Invalid postal code.", 400);
      }
      const lookup = env.POSTAL_CODE_LOOKUP_ENABLED
        ? await lookupPostalCode(params.data.postalCode.replace("-", ""))
        : ({ status: "UNAVAILABLE" } as const);
      if (lookup.status === "UNAVAILABLE" && env.POSTAL_CODE_LOOKUP_ENABLED) {
        request.log.warn("Postal code lookup is unavailable.");
      }
      return dataResponse(request, {
        address: lookup.status === "FOUND" ? lookup.address : null,
        status: lookup.status,
      });
    },
  );
}
