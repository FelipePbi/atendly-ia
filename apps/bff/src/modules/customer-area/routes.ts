import {
  customerAreaInputSchema,
  type FeatureKey,
} from "@avenly-ia/public-api-contract";
import type { FastifyInstance } from "fastify";

import { SchedulingClient } from "../../clients/scheduling/index.js";
import { withDbScope } from "../../lib/db-scope.js";
import { AppError } from "../../lib/errors.js";
import { dataResponse } from "../../lib/http.js";
import { phoneFromWhatsappJid } from "../../lib/phone.js";
import { getPrisma } from "../../lib/prisma.js";
import { anyFeatureEnabled } from "../features/features.js";
import { readAppearance } from "../loyalty/appearance.js";
import { readLogo } from "../loyalty/business-logo.js";
import { referralInviteUrl } from "../loyalty/routes.js";

/** Um link inválido não diz se não existe, foi trocado ou perdeu a validade. */
function linkNotFound(): AppError {
  return new AppError("NOT_FOUND", "This link does not open any page.", 404);
}

/**
 * Área da cliente (D-247): a única página pública com dado de cliente. Quem abre
 * é o código do link pessoal, no corpo — nunca na URL, que iria para o registro
 * do servidor. Só leitura; a sessão de quem chama, se houver, é ignorada.
 */
export async function registerV1CustomerAreaRoutes(
  app: FastifyInstance,
): Promise<void> {
  const scheduling = new SchedulingClient();

  app.post(
    "/v1/customer-area",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request) => {
      const body = customerAreaInputSchema.safeParse(request.body);
      if (!body.success) throw linkNotFound();
      const area = await scheduling.customerArea(body.data.token, request.id);
      if (!area) throw linkNotFound();
      const { referral, tenantId, ...shown } = area;
      const [business, appearance] = await withDbScope(tenantId, () =>
        Promise.all([businessOf(tenantId), readAppearance(tenantId)]),
      );
      if (!business) throw linkNotFound();
      return dataResponse(request, {
        ...business,
        ...shown,
        appearance,
        referral: referral && {
          friendOffer: referral.friendOffer,
          referrerOffer: referral.referrerOffer,
          inviteUrl: referralInviteUrl(referral.code),
          shareCode: referral.shareCode,
          came: referral.came,
        },
      });
    },
  );

  // Convite da indicação (D-249): a oferta e o número do negócio. De quem é o
  // convite não aparece em lugar nenhum da resposta.
  app.post(
    "/v1/referral-invite",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request) => {
      const body = customerAreaInputSchema.safeParse(request.body);
      if (!body.success) throw linkNotFound();
      const invite = await scheduling.referralInvite(
        body.data.token,
        request.id,
      );
      if (!invite) throw linkNotFound();
      const { offer, tenantId } = invite;
      const [business, { page }] = await withDbScope(tenantId, () =>
        Promise.all([
          businessOf(tenantId, ["REFERRAL"]),
          readAppearance(tenantId),
        ]),
      );
      if (!business) throw linkNotFound();
      return dataResponse(request, { ...business, offer, page });
    },
  );
}

/** Nome, logo e número do negócio; `null` se a conta não pode mostrar a área. */
async function businessOf(
  tenantId: string,
  anyOf: readonly FeatureKey[] = ["LOYALTY", "REFERRAL"],
) {
  const prisma = getPrisma();
  const [allowed, owner, profile, instance, businessLogo] = await Promise.all([
    anyFeatureEnabled(tenantId, anyOf),
    prisma.tenantMember.findFirst({
      where: { tenantId, role: "OWNER" },
      select: { user: { select: { suspendedAt: true } } },
    }),
    prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { businessName: true },
    }),
    prisma.whatsAppInstance.findUnique({
      where: { tenantId },
      select: { phoneNumber: true },
    }),
    readLogo(tenantId),
  ]);
  if (!allowed || !owner || owner.user.suspendedAt) return null;
  return {
    businessName: profile?.businessName ?? "",
    businessLogo,
    whatsappNumber: instance?.phoneNumber
      ? phoneFromWhatsappJid(instance.phoneNumber) || null
      : null,
  };
}
