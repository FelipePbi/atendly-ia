import type { FastifyInstance } from "fastify";

import { dataResponse } from "../../lib/http.js";
import {
  currentTenantContext,
  requireTenantContext,
} from "../../lib/tenant-context.js";
import { featureStates } from "./features.js";

/** O que a conta tem liberado (D-248). O app relê isto para mudar sozinho. */
export async function registerV1FeatureRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get(
    "/v1/features",
    { preHandler: requireTenantContext },
    async (request) => {
      const states = await featureStates(
        currentTenantContext(request).tenantId,
      );
      return dataResponse(request, {
        enabled: states
          .filter((state) => state.enabled)
          .map((state) => state.feature),
      });
    },
  );
}
