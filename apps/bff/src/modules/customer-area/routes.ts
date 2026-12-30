import {
  customerAreaInputSchema,
  customerAreaLookInputSchema,
  customerAreaPhotoInputSchema,
  customerAreaVisitInputSchema,
  type FeatureKey,
} from "@avenly-ia/public-api-contract";
import type { FastifyInstance, FastifyRequest } from "fastify";

import { SchedulingClient } from "../../clients/scheduling/index.js";
import { presentedCredential, verifySessionToken } from "../../lib/auth.js";
import { ALL_TENANTS, withDbScope } from "../../lib/db-scope.js";
import { AppError } from "../../lib/errors.js";
import { dataResponse, parseBody } from "../../lib/http.js";
import { phoneFromWhatsappJid } from "../../lib/phone.js";
import { getPrisma } from "../../lib/prisma.js";
import { loadActiveSession } from "../../lib/session.js";
import { anyFeatureEnabled } from "../features/features.js";
import { invitePicture, pageOf, readAppearance } from "../loyalty/appearance.js";
import { readLogo } from "../loyalty/business-logo.js";
import { referralInviteUrl } from "../loyalty/routes.js";
import { photoBase64, shownPhoto, usesCustomerPhoto } from "./customer-photo.js";

/** Um link inválido não diz se não existe, foi trocado ou perdeu a validade. */
function linkNotFound(): AppError {
  return new AppError("NOT_FOUND", "This link does not open any page.", 404);
}

/**
 * Área da cliente (D-247): a única página pública com dado de cliente. Quem abre
 * é o código do link pessoal, no corpo — nunca na URL, que iria para o registro
 * do servidor. Fora o visual e a foto dela, é só leitura, e ignora a sessão de quem chama; o aviso
 * de acesso (D-260) só a usa para não contar a própria profissional.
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
      const { look, referral, tenantId, ...shown } = area;
      const [business, appearance] = await withDbScope(tenantId, () =>
        Promise.all([businessOf(tenantId), readAppearance(tenantId)]),
      );
      if (!business) throw linkNotFound();
      return dataResponse(request, {
        ...business,
        ...shown,
        // A escolha dela vence; a da profissional é o ponto de partida.
        appearance: { ...appearance, page: pageOf(appearance, look) },
        businessPage: appearance.page,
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

  // Modelo e cor da página dela, com o mesmo link (D-265). Só afeta o que ela
  // vê e o convite que ela manda.
  app.put(
    "/v1/customer-area/look",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request) => {
      const { look, token } = parseBody(
        customerAreaLookInputSchema,
        request.body,
      );
      // De quem é o link, antes de gravar: a profissional pode ter travado o
      // visual com a página da cliente já aberta (D-270).
      const open = await scheduling.customerAreaPhoto(token, request.id);
      if (!open) throw linkNotFound();
      const { customerLook } = await withDbScope(open.tenantId, () =>
        readAppearance(open.tenantId),
      );
      if (!customerLook) {
        throw new AppError("CONFLICT", "The business sets this page's look.", 409);
      }
      const saved = await scheduling.chooseCustomerAreaLook(
        token,
        look,
        request.id,
      );
      if (!saved) throw linkNotFound();
      const { tenantId } = saved;
      const [business, appearance] = await withDbScope(tenantId, () =>
        Promise.all([businessOf(tenantId), readAppearance(tenantId)]),
      );
      if (!business) throw linkNotFound();
      return dataResponse(request, { page: pageOf(appearance, saved.look) });
    },
  );

  // A foto dela no topo da página (D-263). À parte da página, porque a do
  // WhatsApp pode demorar: a página abre antes, com a imagem do modelo.
  app.post(
    "/v1/customer-area/photo",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request) => {
      const body = customerAreaInputSchema.safeParse(request.body);
      const found =
        body.success &&
        (await scheduling.customerAreaPhoto(body.data.token, request.id));
      if (!found || !(await opensWithCustomerPhoto(found.tenantId))) {
        throw linkNotFound();
      }
      return dataResponse(request, await shownPhoto(request, found));
    },
  );

  app.put(
    "/v1/customer-area/photo",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (request) => {
      const { choice, token } = parseBody(
        customerAreaPhotoInputSchema,
        request.body,
      );
      const image = choice.kind === "OWN" ? photoBase64(choice.photo) : null;
      const open = await scheduling.customerAreaPhoto(token, request.id);
      if (!open || !(await opensWithCustomerPhoto(open.tenantId))) {
        throw linkNotFound();
      }
      const saved = await scheduling.chooseCustomerAreaPhoto(
        token,
        image
          ? { image, kind: "OWN" }
          : { kind: choice.kind === "HIDDEN" ? "HIDDEN" : "WHATSAPP" },
        request.id,
      );
      if (!saved) throw linkNotFound();
      return dataResponse(request, await shownPhoto(request, saved));
    },
  );

  // Acesso à página (D-260): partes que apareceram e botões tocados. A resposta
  // é sempre a mesma, então não serve para descobrir se um código existe.
  app.post(
    "/v1/customer-area/visit",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (request) => {
      const input = parseBody(customerAreaVisitInputSchema, request.body);
      await scheduling.recordAreaVisit(
        { ...input, viewerTenantId: await viewerTenant(request) },
        request.id,
      );
      return dataResponse(request, { received: true });
    },
  );

  // Convite da indicação (D-249): a oferta, o número do negócio e o código que
  // quem convidou também manda por escrito (D-262). Nada mais sobre ela.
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
      const { look, offer, shareCode, tenantId } = invite;
      const [business, appearance] = await withDbScope(tenantId, () =>
        Promise.all([
          businessOf(tenantId, ["REFERRAL"]),
          readAppearance(tenantId),
        ]),
      );
      if (!business) throw linkNotFound();
      return dataResponse(request, {
        ...business,
        offer,
        // O convite sai com a cara da página de quem o manda (D-265).
        page: pageOf(appearance, look),
        picture: invitePicture(appearance, business.businessLogo),
        shareCode,
        showName: appearance.invite.showName,
      });
    },
  );
}

/**
 * Negócio de quem está com a Avenly aberta neste navegador, para a olhada da
 * profissional não virar acesso da cliente. Não autoriza nada: sem sessão, ou
 * com uma vencida, é só `null`.
 */
async function viewerTenant(request: FastifyRequest): Promise<string | null> {
  const credential = presentedCredential(request);
  if (!credential) return null;
  const claims = await verifySessionToken(credential.token).catch(() => null);
  const session = claims && (await loadActiveSession(claims.sessionId));
  if (!session || session.userId !== claims.userId) return null;
  const membership = await withDbScope(ALL_TENANTS, async () =>
    getPrisma().tenantMember.findFirst({
      where: { userId: session.userId },
      select: { tenantId: true },
    }),
  );
  return membership?.tenantId ?? null;
}

/** A conta mostra a página, e a profissional escolheu a foto da cliente. */
async function opensWithCustomerPhoto(tenantId: string): Promise<boolean> {
  return (
    (await withDbScope(tenantId, () => businessOf(tenantId))) !== null &&
    (await usesCustomerPhoto(tenantId))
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
