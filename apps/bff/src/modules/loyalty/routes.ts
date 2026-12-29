import {
  LOYALTY_APPOINTMENTS_MAX,
  loyaltyAdjustmentInputSchema,
  loyaltyAreaLinkInputSchema,
  loyaltyParticipationInputSchema,
  loyaltyProgramInputSchema,
  loyaltyUseRewardInputSchema,
} from "@avenly-ia/public-api-contract";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { SchedulingClient } from "../../clients/scheduling/index.js";
import { env } from "../../config/env.js";
import { currentUser } from "../../lib/auth.js";
import {
  dataResponse,
  parseBody,
  parseParams,
  parseQuery,
} from "../../lib/http.js";
import { requireTenantContext } from "../../lib/tenant-context.js";
import { internalContext } from "../tenant/context.js";
import { loyaltyEnabledFor, requireLoyaltyAccess } from "./access.js";

/**
 * Fidelidade (D-247). Os selos e prêmios moram na Agenda; aqui fica quem pode
 * ver. `access` responde a todas, para o app saber o que mostrar.
 */
const idSchema = z.string().min(1).max(128);
const paramsSchema = z.object({ id: idSchema });
const appointmentsQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => [...new Set(value.split(",").filter(Boolean))])
    .pipe(z.array(idSchema).min(1).max(LOYALTY_APPOINTMENTS_MAX)),
});

/**
 * O código vai depois do `#`: o navegador não manda essa parte a servidor
 * nenhum, então ela não fica em registro de acesso nem em `Referer`.
 */
function customerAreaUrl(code: string): string {
  return `${new URL(env.FRONTEND_ORIGIN.trim()).origin}/c#${code}`;
}

export async function registerV1LoyaltyRoutes(
  app: FastifyInstance,
): Promise<void> {
  const scheduling = new SchedulingClient();
  const guarded = { preHandler: [requireTenantContext, requireLoyaltyAccess] };

  app.get(
    "/v1/loyalty/access",
    { preHandler: requireTenantContext },
    async (request) =>
      dataResponse(request, {
        enabled: loyaltyEnabledFor(currentUser(request).email),
      }),
  );

  app.get("/v1/loyalty/program", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.loyaltyProgram(internalContext(request)),
    ),
  );

  app.put("/v1/loyalty/program", guarded, async (request) => {
    const body = parseBody(loyaltyProgramInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.saveLoyaltyProgram(internalContext(request), body),
    );
  });

  app.delete("/v1/loyalty/program", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.turnOffLoyalty(internalContext(request)),
    ),
  );

  app.get("/v1/loyalty/overview", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.loyaltyOverview(internalContext(request)),
    ),
  );

  app.get("/v1/loyalty/customers/:id", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.customerLoyalty(internalContext(request), id),
    );
  });

  app.post(
    "/v1/loyalty/customers/:id/adjustments",
    guarded,
    async (request) => {
      const { id } = parseParams(paramsSchema, request.params);
      const body = parseBody(loyaltyAdjustmentInputSchema, request.body);
      return dataResponse(
        request,
        await scheduling.adjustLoyalty(internalContext(request), id, body),
      );
    },
  );

  app.put(
    "/v1/loyalty/customers/:id/participation",
    guarded,
    async (request) => {
      const { id } = parseParams(paramsSchema, request.params);
      const { participates } = parseBody(
        loyaltyParticipationInputSchema,
        request.body,
      );
      return dataResponse(
        request,
        await scheduling.setLoyaltyParticipation(
          internalContext(request),
          id,
          participates,
        ),
      );
    },
  );

  app.post("/v1/loyalty/customers/:id/area-link", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const { rotate } = parseBody(
      loyaltyAreaLinkInputSchema,
      request.body ?? {},
    );
    const code = await scheduling.customerAreaCode(
      internalContext(request),
      id,
      rotate ?? false,
    );
    return dataResponse(request, { url: customerAreaUrl(code) });
  });

  app.post("/v1/loyalty/rewards/:id/use", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const body = parseBody(loyaltyUseRewardInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.useLoyaltyReward(internalContext(request), id, body),
    );
  });

  app.post("/v1/loyalty/rewards/:id/undo", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.undoLoyaltyReward(internalContext(request), id),
    );
  });

  app.get("/v1/loyalty/appointments", guarded, async (request) => {
    const { ids } = parseQuery(appointmentsQuerySchema, request.query);
    return dataResponse(
      request,
      await scheduling.appointmentsLoyalty(internalContext(request), ids),
    );
  });
}
