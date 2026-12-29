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
import { loyaltyByPhone } from "./loyalty-conversation.js";
import { LoyaltyService } from "./loyalty-service.js";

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
  })
  .strict();
const participationBodySchema = z
  .object({ participates: z.boolean() })
  .strict();
const phoneQuerySchema = z.object({ phone: z.string().trim().min(6).max(40) });
const reserveBodySchema = z.object({ appointmentId: idSchema }).strict();
const areaLinkBodySchema = z
  .object({ rotate: z.boolean().optional() })
  .strict();
const areaBodySchema = z.object({ token: z.string().max(128) }).strict();
const useRewardBodySchema = z
  .object({
    appointmentId: idSchema,
    finalValue: z.number().min(0).max(999_999).optional(),
    standalone: z.boolean().optional(),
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
      const area = await readCustomerArea(prisma, token, request.id);
      if (!area) {
        throw new AppError(
          "CUSTOMER_AREA_NOT_FOUND",
          "Customer area was not found.",
          404,
        );
      }
      return data(request, area);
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
