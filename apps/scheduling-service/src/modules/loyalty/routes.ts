import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";

import type { PrismaClient } from "../../generated/prisma/client.js";
import { getPrisma } from "../../infrastructure/database/prisma.js";
import {
  currentInternalContext,
  requireAiCaller,
  requireCustomerAreaAuth,
  requireHumanCaller,
  requireInternalAuth,
} from "../../shared/auth/internal-auth.js";
import { registerRequestDbScope } from "../../shared/db-scope.js";
import { AppError } from "../../shared/errors/app-error.js";
import { readCustomerArea } from "./customer-area.js";
import { chooseAreaLook } from "./customer-area-look.js";
import { chooseAreaPhoto, readAreaPhoto } from "./customer-area-photo.js";
import {
  AREA_ACTIONS,
  AREA_PARTS,
  customerAreaVisits,
  recentAreaVisits,
  recordAreaVisit,
} from "./customer-area-visits.js";
import { chooseRecap, recapByPhone, recapSettings } from "./customer-recap.js";
import { loyaltyByPhone } from "./loyalty-conversation.js";
import { loyaltyMeasurement } from "./loyalty-measurement.js";
import { LoyaltyService } from "./loyalty-service.js";
import { readReferralInvite, ReferralService } from "./referral-service.js";

/**
 * Rotas internas da Fidelidade (D-247). A IA só alcança as de
 * `/internal/loyalty/conversation`: lê o cartão de quem escreve, guarda prêmio
 * para um horário marcado e registra a saída. Não dá selo nem dá baixa.
 */

const idSchema = z.string().min(1).max(128);
const paramsSchema = z.object({ id: idSchema });

const programBodySchema = z
  .object({
    stampsRequired: z.number().int().min(3).max(30),
    reward: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("DISCOUNT"),
          amount: z.number().positive().max(99_999),
        })
        .strict(),
      z.object({ kind: z.literal("SERVICE"), serviceId: idSchema }).strict(),
    ]),
    eligibleServiceIds: z.array(idSchema).max(200),
    onTimeBonus: z.number().int().min(0).max(5),
    expiryNoticeDays: z.number().int().min(1).max(180),
    rewardValidDays: z.number().int().min(7).max(365),
    reminderLine: z.boolean(),
    cardColor: z.string().regex(/^#[0-9a-f]{6}$/iu),
  })
  .strict();
const adjustmentBodySchema = z
  .object({
    quantity: z
      .number()
      .int()
      .min(-30)
      .max(30)
      .refine((value) => value !== 0),
    reason: z.string().trim().min(1).max(200),
    requestKey: z.string().min(8).max(64),
  })
  .strict();
const cancelStampBodySchema = z
  .object({ reason: z.string().trim().min(1).max(200) })
  .strict();
const participationBodySchema = z
  .object({ participates: z.boolean() })
  .strict();
const recapBodySchema = z.object({ on: z.boolean() }).strict();
const phoneQuerySchema = z.object({ phone: z.string().trim().min(6).max(40) });
const reserveBodySchema = z.object({ appointmentId: idSchema }).strict();
const areaLinkBodySchema = z
  .object({ rotate: z.boolean().optional() })
  .strict();
const areaBodySchema = z.object({ token: z.string().max(128) }).strict();
const areaLookBodySchema = z
  .object({
    token: z.string().max(128),
    look: z
      .object({
        color: z.string().regex(/^#[0-9a-f]{6}$/iu),
        theme: z.string().regex(/^[a-z]{1,20}$/u),
      })
      .strict()
      .nullable(),
  })
  .strict();
const areaPhotoBodySchema = z
  .object({
    token: z.string().max(128),
    choice: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("WHATSAPP") }).strict(),
      z.object({ kind: z.literal("HIDDEN") }).strict(),
      z
        .object({
          kind: z.literal("OWN"),
          image: z.base64().min(1).max(350_000),
        })
        .strict(),
    ]),
  })
  .strict();
const areaVisitBodySchema = z
  .object({
    token: z.string().max(128),
    parts: z.array(z.enum(AREA_PARTS)).max(AREA_PARTS.length),
    actions: z.array(z.enum(AREA_ACTIONS)).max(AREA_ACTIONS.length),
    viewerTenantId: idSchema.nullable(),
  })
  .strict();
const useRewardBodySchema = z
  .object({
    appointmentId: idSchema,
    finalValue: z.number().min(0).max(999_999).optional(),
    standalone: z.boolean().optional(),
  })
  .strict();
const referralRewardSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("DISCOUNT"),
      amount: z.number().positive().max(99_999),
    })
    .strict(),
  z.object({ kind: z.literal("SERVICE"), serviceId: idSchema }).strict(),
  z
    .object({ kind: z.literal("STAMPS"), stamps: z.number().int().min(1).max(10) })
    .strict(),
  z
    .object({ kind: z.literal("TEXT"), text: z.string().trim().min(3).max(80) })
    .strict(),
]);
const referralProgramBodySchema = z
  .object({
    friend: referralRewardSchema,
    referrer: referralRewardSchema,
    rewardValidDays: z.number().int().min(7).max(365),
  })
  .strict();
const referrerCodeSchema = z.string().trim().min(4).max(40);
const referralBodySchema = z.union([
  z.object({ friendCustomerId: idSchema, referrerId: idSchema }).strict(),
  z
    .object({ friendCustomerId: idSchema, referrerCode: referrerCodeSchema })
    .strict(),
]);
const resolveBodySchema = z.union([
  z.object({ referrerId: idSchema }).strict(),
  z.object({ referrerCode: referrerCodeSchema }).strict(),
]);
const conversationReferralBodySchema = z
  .object({
    phone: z.string().trim().min(6).max(40),
    name: z.string().trim().max(120).nullish(),
    code: z.string().trim().max(20).optional(),
    referredBy: z.string().trim().min(2).max(80).optional(),
  })
  .strict();
const appointmentsQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => [...new Set(value.split(",").filter(Boolean))])
    .pipe(z.array(idSchema).min(1).max(100)),
});

function parse<TSchema extends z.ZodType>(
  schema: TSchema,
  value: unknown,
): z.output<TSchema> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Request validation failed.",
      400,
      z.flattenError(parsed.error).fieldErrors,
    );
  }
  return parsed.data;
}

function areaFound<T>(area: T | null): T {
  if (area) return area;
  throw new AppError(
    "CUSTOMER_AREA_NOT_FOUND",
    "Customer area was not found.",
    404,
  );
}

function data<T>(request: FastifyRequest, value: T) {
  return { data: value, requestId: request.id };
}

export async function registerLoyaltyRoutes(
  app: FastifyInstance,
  prisma: PrismaClient = getPrisma(),
): Promise<void> {
  registerRequestDbScope(app);
  const internalOnly = { preHandler: requireInternalAuth };
  const service = (request: FastifyRequest) => {
    const context = currentInternalContext(request);
    requireHumanCaller(context);
    return new LoyaltyService(prisma, context);
  };
  /** Negócio de quem pede, quando é a profissional; a IA não lê acesso. */
  const ownerTenant = (request: FastifyRequest) => {
    const context = currentInternalContext(request);
    requireHumanCaller(context);
    return context.tenantId;
  };
  const id = (request: FastifyRequest) =>
    parse(paramsSchema, request.params).id;

  app.get("/internal/loyalty/program", internalOnly, async (request) =>
    data(request, await service(request).program()),
  );

  app.put("/internal/loyalty/program", internalOnly, async (request) => {
    const body = parse(programBodySchema, request.body);
    return data(request, await service(request).saveProgram(body));
  });

  app.delete("/internal/loyalty/program", internalOnly, async (request) =>
    data(request, await service(request).turnOff()),
  );

  app.get("/internal/loyalty/overview", internalOnly, async (request) =>
    data(request, await service(request).overview()),
  );

  app.get("/internal/loyalty/customers/:id", internalOnly, async (request) =>
    data(request, await service(request).customer(id(request))),
  );

  app.post(
    "/internal/loyalty/customers/:id/adjustments",
    internalOnly,
    async (request) => {
      const body = parse(adjustmentBodySchema, request.body);
      const loyalty = service(request);
      await loyalty.adjust(id(request), body);
      return data(request, await loyalty.customer(id(request)));
    },
  );

  app.post(
    "/internal/loyalty/stamps/:id/cancel",
    internalOnly,
    async (request) => {
      const { reason } = parse(cancelStampBodySchema, request.body);
      const loyalty = service(request);
      const { customerId } = await loyalty.cancelStamp(id(request), reason);
      return data(request, await loyalty.customer(customerId));
    },
  );

  app.get("/internal/loyalty/measurement", internalOnly, async (request) => {
    const context = currentInternalContext(request);
    requireHumanCaller(context);
    return data(request, await loyaltyMeasurement(prisma, context.tenantId));
  });

  app.put(
    "/internal/loyalty/customers/:id/participation",
    internalOnly,
    async (request) => {
      const body = parse(participationBodySchema, request.body);
      const loyalty = service(request);
      await loyalty.setParticipation(id(request), body.participates);
      return data(request, await loyalty.customer(id(request)));
    },
  );

  // --- Indique e ganhe (D-249) ------------------------------------------------
  const referrals = (request: FastifyRequest) => {
    const context = currentInternalContext(request);
    requireHumanCaller(context);
    return new ReferralService(prisma, context);
  };

  app.get("/internal/loyalty/referral-program", internalOnly, async (request) =>
    data(request, await referrals(request).program()),
  );

  app.put(
    "/internal/loyalty/referral-program",
    internalOnly,
    async (request) => {
      const body = parse(referralProgramBodySchema, request.body);
      return data(request, await referrals(request).saveProgram(body));
    },
  );

  app.delete(
    "/internal/loyalty/referral-program",
    internalOnly,
    async (request) => data(request, await referrals(request).turnOff()),
  );

  app.get("/internal/loyalty/referrals", internalOnly, async (request) =>
    data(request, await referrals(request).overview()),
  );

  app.get(
    "/internal/loyalty/referral-questions",
    internalOnly,
    async (request) => data(request, await referrals(request).questions()),
  );

  app.post("/internal/loyalty/referrals", internalOnly, async (request) => {
    const body = parse(referralBodySchema, request.body);
    return data(request, await referrals(request).register(body));
  });

  app.post(
    "/internal/loyalty/referrals/:id/referrer",
    internalOnly,
    async (request) => {
      const choice = parse(resolveBodySchema, request.body);
      return data(
        request,
        await referrals(request).resolve(id(request), choice),
      );
    },
  );

  app.put(
    "/internal/loyalty/referrals/:id/referrer",
    internalOnly,
    async (request) => {
      const choice = parse(resolveBodySchema, request.body);
      return data(
        request,
        await referrals(request).changeReferrer(id(request), choice),
      );
    },
  );

  app.post(
    "/internal/loyalty/referrals/:id/dismiss",
    internalOnly,
    async (request) => {
      await referrals(request).dismiss(id(request));
      return data(request, { dismissed: true });
    },
  );

  app.get(
    "/internal/loyalty/customers/:id/referrals",
    internalOnly,
    async (request) =>
      data(request, await referrals(request).customer(id(request))),
  );

  app.post(
    "/internal/loyalty/customers/:id/no-referrer",
    internalOnly,
    async (request) => {
      await referrals(request).nobody(id(request));
      return data(request, { dismissed: true });
    },
  );

  app.post(
    "/internal/loyalty/customers/:id/invite",
    internalOnly,
    async (request) =>
      data(request, await referrals(request).inviteCodes(id(request))),
  );

  // --- Conversa (IA) --------------------------------------------------------
  const conversation = (request: FastifyRequest) => {
    const context = currentInternalContext(request);
    requireAiCaller(context);
    return new LoyaltyService(prisma, context);
  };

  app.get("/internal/loyalty/conversation", internalOnly, async (request) => {
    const context = currentInternalContext(request);
    requireAiCaller(context);
    const { phone } = parse(phoneQuerySchema, request.query);
    return data(request, await loyaltyByPhone(prisma, context, phone));
  });

  // Só quando ela pede a retrospectiva (D-267).
  app.get(
    "/internal/loyalty/conversation/recap",
    internalOnly,
    async (request) => {
      const context = currentInternalContext(request);
      requireAiCaller(context);
      const { phone } = parse(phoneQuerySchema, request.query);
      return data(request, await recapByPhone(prisma, context, phone));
    },
  );

  app.post(
    "/internal/loyalty/conversation/rewards/:id/reserve",
    internalOnly,
    async (request) => {
      const { appointmentId } = parse(reserveBodySchema, request.body);
      return data(
        request,
        await conversation(request).reserveReward(id(request), appointmentId),
      );
    },
  );

  app.post(
    "/internal/loyalty/conversation/customers/:id/participation",
    internalOnly,
    async (request) => {
      const { participates } = parse(participationBodySchema, request.body);
      await conversation(request).setParticipation(
        id(request),
        participates,
        "CUSTOMER",
      );
      return data(request, { participates });
    },
  );

  app.post(
    "/internal/loyalty/conversation/customers/:id/area-link",
    internalOnly,
    async (request) =>
      data(request, { code: await conversation(request).areaCode(id(request)) }),
  );

  const conversationReferral = (request: FastifyRequest) => {
    const context = currentInternalContext(request);
    requireAiCaller(context);
    return new ReferralService(prisma, context);
  };

  app.get(
    "/internal/loyalty/conversation/referral",
    internalOnly,
    async (request) => {
      const { phone } = parse(phoneQuerySchema, request.query);
      return data(request, await conversationReferral(request).byPhone(phone));
    },
  );

  // O telefone é o de quem escreve, posto pelo código da IA: nenhum modelo
  // escolhe por quem registrar.
  app.post(
    "/internal/loyalty/conversation/referral",
    internalOnly,
    async (request) => {
      const body = parse(conversationReferralBodySchema, request.body);
      return data(
        request,
        await conversationReferral(request).fromConversation(body),
      );
    },
  );

  app.post(
    "/internal/loyalty/conversation/customers/:id/invite",
    internalOnly,
    async (request) =>
      data(
        request,
        await conversationReferral(request).inviteCodes(id(request)),
      ),
  );

  app.post(
    "/internal/loyalty/customers/:id/area-link",
    internalOnly,
    async (request) => {
      const { rotate } = parse(areaLinkBodySchema, request.body ?? {});
      const code = await service(request).areaCode(id(request), { rotate });
      return data(request, { code });
    },
  );

  // Credencial própria: abre só esta leitura. O código vem no corpo, que não
  // vai para o registro do servidor.
  app.post(
    "/internal/customer-area",
    { preHandler: requireCustomerAreaAuth },
    async (request) => {
      const { token } = parse(areaBodySchema, request.body);
      return data(
        request,
        areaFound(await readCustomerArea(prisma, token, request.id)),
      );
    },
  );

  // Acessos à página (D-260). A resposta é a mesma para qualquer código.
  app.post(
    "/internal/customer-area/visit",
    { preHandler: requireCustomerAreaAuth },
    async (request) => {
      await recordAreaVisit(prisma, parse(areaVisitBodySchema, request.body));
      return data(request, { received: true });
    },
  );

  // A foto dela na página (D-263): ler, e escolher pelo mesmo link.
  app.post(
    "/internal/customer-area/photo",
    { preHandler: requireCustomerAreaAuth },
    async (request) => {
      const { token } = parse(areaBodySchema, request.body);
      return data(request, areaFound(await readAreaPhoto(prisma, token)));
    },
  );
  app.post(
    "/internal/customer-area/photo/choice",
    { preHandler: requireCustomerAreaAuth },
    async (request) => {
      const { choice, token } = parse(areaPhotoBodySchema, request.body);
      return data(
        request,
        areaFound(await chooseAreaPhoto(prisma, token, choice)),
      );
    },
  );

  // O visual dela (D-265).
  app.post(
    "/internal/customer-area/look",
    { preHandler: requireCustomerAreaAuth },
    async (request) => {
      const { look, token } = parse(areaLookBodySchema, request.body);
      return data(request, areaFound(await chooseAreaLook(prisma, token, look)));
    },
  );

  // Retrospectiva (D-267): a escolha da profissional e quantas clientes a têm.
  app.get("/internal/loyalty/recap", internalOnly, async (request) =>
    data(request, await recapSettings(prisma, ownerTenant(request))),
  );
  app.put("/internal/loyalty/recap", internalOnly, async (request) => {
    const { on } = parse(recapBodySchema, request.body);
    return data(request, await chooseRecap(prisma, ownerTenant(request), on));
  });

  app.get("/internal/loyalty/area-visits", internalOnly, async (request) =>
    data(request, await recentAreaVisits(prisma, ownerTenant(request))),
  );

  app.get(
    "/internal/loyalty/customers/:id/area-visits",
    internalOnly,
    async (request) =>
      data(
        request,
        await customerAreaVisits(prisma, ownerTenant(request), id(request)),
      ),
  );

  app.post(
    "/internal/customer-area/invite",
    { preHandler: requireCustomerAreaAuth },
    async (request) => {
      const { token } = parse(areaBodySchema, request.body);
      const invite = await readReferralInvite(prisma, token);
      if (!invite) {
        throw new AppError(
          "REFERRAL_INVITE_NOT_FOUND",
          "Invite was not found.",
          404,
        );
      }
      return data(request, invite);
    },
  );

  app.post(
    "/internal/loyalty/rewards/:id/use",
    internalOnly,
    async (request) => {
      const body = parse(useRewardBodySchema, request.body);
      return data(request, await service(request).useReward(id(request), body));
    },
  );

  app.post(
    "/internal/loyalty/rewards/:id/undo",
    internalOnly,
    async (request) =>
      data(request, await service(request).undoReward(id(request))),
  );

  app.get("/internal/loyalty/appointments", internalOnly, async (request) => {
    const { ids } = parse(appointmentsQuerySchema, request.query);
    return data(request, await service(request).appointments(ids));
  });
}
