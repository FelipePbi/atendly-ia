import {
  LOYALTY_APPOINTMENTS_MAX,
  loyaltyAdjustmentInputSchema,
  loyaltyAreaLinkInputSchema,
  loyaltyParticipationInputSchema,
  loyaltyProgramInputSchema,
  loyaltyUseRewardInputSchema,
  referralInputSchema,
  referralProgramInputSchema,
  referralReferrerInputSchema,
} from "@avenly-ia/public-api-contract";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { SchedulingClient } from "../../clients/scheduling/index.js";
import { env } from "../../config/env.js";
import {
  dataResponse,
  parseBody,
  parseParams,
  parseQuery,
} from "../../lib/http.js";
import { requireTenantContext } from "../../lib/tenant-context.js";
import { requireFeature } from "../features/features.js";
import { internalContext } from "../tenant/context.js";

/**
 * Fidelidade (D-247). Os selos e prêmios moram na Agenda; aqui fica quem pode
 * ver: só conta com a função `LOYALTY` (D-248).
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

/** Convite da indicação (D-249): outra página, que não mostra nada dela. */
export function referralInviteUrl(code: string): string {
  return `${new URL(env.FRONTEND_ORIGIN.trim()).origin}/i#${code}`;
}

export async function registerV1LoyaltyRoutes(
  app: FastifyInstance,
): Promise<void> {
  const scheduling = new SchedulingClient();
  const guarded = {
    preHandler: [requireTenantContext, requireFeature("LOYALTY")],
  };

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

  // --- Indique e ganhe (D-249) ------------------------------------------------

  app.get("/v1/loyalty/referral-program", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.referralProgram(internalContext(request)),
    ),
  );

  app.put("/v1/loyalty/referral-program", guarded, async (request) => {
    const body = parseBody(referralProgramInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.saveReferralProgram(internalContext(request), body),
    );
  });

  app.delete("/v1/loyalty/referral-program", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.turnOffReferrals(internalContext(request)),
    ),
  );

  app.get("/v1/loyalty/referrals", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.referrals(internalContext(request)),
    ),
  );

  app.get("/v1/loyalty/referral-questions", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.referralQuestions(internalContext(request)),
    ),
  );

  app.post("/v1/loyalty/referrals", guarded, async (request) => {
    const body = parseBody(referralInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.registerReferral(internalContext(request), body),
    );
  });

  app.post("/v1/loyalty/referrals/:id/referrer", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const choice = parseBody(referralReferrerInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.resolveReferral(
        internalContext(request),
        id,
        choice,
      ),
    );
  });

  app.post("/v1/loyalty/referrals/:id/dismiss", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.dismissReferral(internalContext(request), id),
    );
  });

  app.get("/v1/loyalty/customers/:id/referrals", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.customerReferrals(internalContext(request), id),
    );
  });

  app.post(
    "/v1/loyalty/customers/:id/no-referrer",
    guarded,
    async (request) => {
      const { id } = parseParams(paramsSchema, request.params);
      return dataResponse(
        request,
        await scheduling.noReferrer(internalContext(request), id),
      );
    },
  );

  app.post("/v1/loyalty/customers/:id/invite", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const { code, shareCode } = await scheduling.referralInviteCodes(
      internalContext(request),
      id,
    );
    return dataResponse(request, {
      url: referralInviteUrl(code),
      shareCode,
    });
  });
}
