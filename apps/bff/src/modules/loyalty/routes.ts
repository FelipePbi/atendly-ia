import {
  areaCoverInputSchema,
  businessLogoInputSchema,
  cardArtInputSchema,
  invitePhotoInputSchema,
  LOYALTY_APPOINTMENTS_MAX,
  loyaltyAdjustmentInputSchema,
  loyaltyAppearanceInputSchema,
  loyaltyAreaLinkInputSchema,
  loyaltyCancelStampInputSchema,
  loyaltyParticipationInputSchema,
  loyaltyProgramInputSchema,
  loyaltyUseRewardInputSchema,
  recapSettingsInputSchema,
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
import {
  currentTenantContext,
  requireTenantContext,
} from "../../lib/tenant-context.js";
import { requireFeature } from "../features/features.js";
import { internalContext } from "../tenant/context.js";
import {
  readAppearance,
  removeArt,
  removeCover,
  removeInvitePhoto,
  saveAppearance,
  saveArt,
  saveCover,
  saveInvitePhoto,
} from "./appearance.js";
import { readLogo, removeLogo, saveLogo } from "./business-logo.js";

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

/**
 * Convite da indicação (D-249): outra página, que não mostra nada dela. O código
 * vai no caminho (D-262), para o WhatsApp conseguir montar a prévia.
 */
export function referralInviteUrl(code: string): string {
  return `${new URL(env.FRONTEND_ORIGIN.trim()).origin}/i/${code}`;
}

export async function registerV1LoyaltyRoutes(
  app: FastifyInstance,
): Promise<void> {
  const scheduling = new SchedulingClient();
  /** Só do cartão. */
  const guarded = {
    preHandler: [requireTenantContext, requireFeature("LOYALTY")],
  };
  /** Só do indique e ganhe. */
  const referral = {
    preHandler: [requireTenantContext, requireFeature("REFERRAL")],
  };
  /** Prêmio, área da cliente e participação valem com qualquer uma (D-250). */
  const either = {
    preHandler: [requireTenantContext, requireFeature("LOYALTY", "REFERRAL")],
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

  // Logo do negócio (D-252): vale na hora para cartões, páginas e convites.
  app.get("/v1/loyalty/logo", either, async (request) =>
    dataResponse(request, {
      logo: await readLogo(currentTenantContext(request).tenantId),
    }),
  );

  app.put("/v1/loyalty/logo", either, async (request) => {
    const { logo } = parseBody(businessLogoInputSchema, request.body);
    await saveLogo(currentTenantContext(request).tenantId, logo);
    return dataResponse(request, { logo });
  });

  app.delete("/v1/loyalty/logo", either, async (request) => {
    await removeLogo(currentTenantContext(request).tenantId);
    return dataResponse(request, { logo: null });
  });

  // Visual do cartão e da página (D-254), com a foto de capa à parte.
  app.get("/v1/loyalty/appearance", either, async (request) =>
    dataResponse(
      request,
      await readAppearance(currentTenantContext(request).tenantId),
    ),
  );

  app.put("/v1/loyalty/appearance", either, async (request) => {
    const { tenantId } = currentTenantContext(request);
    await saveAppearance(
      tenantId,
      parseBody(loyaltyAppearanceInputSchema, request.body),
    );
    return dataResponse(request, await readAppearance(tenantId));
  });

  app.put("/v1/loyalty/cover", either, async (request) => {
    const { cover } = parseBody(areaCoverInputSchema, request.body);
    await saveCover(currentTenantContext(request).tenantId, cover);
    return dataResponse(request, { cover });
  });

  app.delete("/v1/loyalty/cover", either, async (request) => {
    await removeCover(currentTenantContext(request).tenantId);
    return dataResponse(request, { cover: null });
  });

  // Imagem dela no lugar da ilustração do cartão (D-261).
  app.put("/v1/loyalty/art", either, async (request) => {
    const { art } = parseBody(cardArtInputSchema, request.body);
    await saveArt(currentTenantContext(request).tenantId, art);
    return dataResponse(request, { art });
  });

  app.delete("/v1/loyalty/art", either, async (request) => {
    await removeArt(currentTenantContext(request).tenantId);
    return dataResponse(request, { art: null });
  });

  // Foto só do convite (D-262).
  app.put("/v1/loyalty/invite-photo", either, async (request) => {
    const { invitePhoto } = parseBody(invitePhotoInputSchema, request.body);
    await saveInvitePhoto(currentTenantContext(request).tenantId, invitePhoto);
    return dataResponse(request, { invitePhoto });
  });

  app.delete("/v1/loyalty/invite-photo", either, async (request) => {
    await removeInvitePhoto(currentTenantContext(request).tenantId);
    return dataResponse(request, { invitePhoto: null });
  });

  app.get("/v1/loyalty/overview", either, async (request) =>
    dataResponse(
      request,
      await scheduling.loyaltyOverview(internalContext(request)),
    ),
  );

  app.get("/v1/loyalty/customers/:id", either, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.customerLoyalty(internalContext(request), id),
    );
  });

  // Retrospectiva (D-267): a profissional pode esconder das clientes.
  const recap = {
    preHandler: [requireTenantContext, requireFeature("RECAP")],
  };
  app.get("/v1/loyalty/recap", recap, async (request) =>
    dataResponse(
      request,
      await scheduling.recapSettings(internalContext(request)),
    ),
  );
  app.put("/v1/loyalty/recap", recap, async (request) => {
    const { on } = parseBody(recapSettingsInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.chooseRecap(internalContext(request), on),
    );
  });

  // Quem abriu a própria página, até onde foi e o que tocou (D-260).
  app.get("/v1/loyalty/area-visits", either, async (request) =>
    dataResponse(
      request,
      await scheduling.recentAreaVisits(internalContext(request)),
    ),
  );

  app.get(
    "/v1/loyalty/customers/:id/area-visits",
    either,
    async (request) => {
      const { id } = parseParams(paramsSchema, request.params);
      return dataResponse(
        request,
        await scheduling.customerAreaVisits(internalContext(request), id),
      );
    },
  );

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

  app.post("/v1/loyalty/stamps/:id/cancel", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const body = parseBody(loyaltyCancelStampInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.cancelLoyaltyStamp(internalContext(request), id, body),
    );
  });

  app.get("/v1/loyalty/measurement", guarded, async (request) =>
    dataResponse(
      request,
      await scheduling.loyaltyMeasurement(internalContext(request)),
    ),
  );

  app.put(
    "/v1/loyalty/customers/:id/participation",
    either,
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

  app.post("/v1/loyalty/customers/:id/area-link", either, async (request) => {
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

  app.post("/v1/loyalty/rewards/:id/use", either, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const body = parseBody(loyaltyUseRewardInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.useLoyaltyReward(internalContext(request), id, body),
    );
  });

  app.post("/v1/loyalty/rewards/:id/undo", either, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.undoLoyaltyReward(internalContext(request), id),
    );
  });

  app.get("/v1/loyalty/appointments", either, async (request) => {
    const { ids } = parseQuery(appointmentsQuerySchema, request.query);
    return dataResponse(
      request,
      await scheduling.appointmentsLoyalty(internalContext(request), ids),
    );
  });

  // --- Indique e ganhe (D-249) ------------------------------------------------

  app.get("/v1/loyalty/referral-program", referral, async (request) =>
    dataResponse(
      request,
      await scheduling.referralProgram(internalContext(request)),
    ),
  );

  app.put("/v1/loyalty/referral-program", referral, async (request) => {
    const body = parseBody(referralProgramInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.saveReferralProgram(internalContext(request), body),
    );
  });

  app.delete("/v1/loyalty/referral-program", referral, async (request) =>
    dataResponse(
      request,
      await scheduling.turnOffReferrals(internalContext(request)),
    ),
  );

  app.get("/v1/loyalty/referrals", referral, async (request) =>
    dataResponse(
      request,
      await scheduling.referrals(internalContext(request)),
    ),
  );

  app.get("/v1/loyalty/referral-questions", referral, async (request) =>
    dataResponse(
      request,
      await scheduling.referralQuestions(internalContext(request)),
    ),
  );

  app.post("/v1/loyalty/referrals", referral, async (request) => {
    const body = parseBody(referralInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.registerReferral(internalContext(request), body),
    );
  });

  app.post("/v1/loyalty/referrals/:id/referrer", referral, async (request) => {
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

  // Era a outra Maria: só a profissional troca (D-250).
  app.put("/v1/loyalty/referrals/:id/referrer", referral, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const choice = parseBody(referralReferrerInputSchema, request.body);
    return dataResponse(
      request,
      await scheduling.changeReferrer(internalContext(request), id, choice),
    );
  });

  app.post("/v1/loyalty/referrals/:id/dismiss", referral, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.dismissReferral(internalContext(request), id),
    );
  });

  app.get("/v1/loyalty/customers/:id/referrals", referral, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.customerReferrals(internalContext(request), id),
    );
  });

  app.post(
    "/v1/loyalty/customers/:id/no-referrer",
    referral,
    async (request) => {
      const { id } = parseParams(paramsSchema, request.params);
      return dataResponse(
        request,
        await scheduling.noReferrer(internalContext(request), id),
      );
    },
  );

  app.post("/v1/loyalty/customers/:id/invite", referral, async (request) => {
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
