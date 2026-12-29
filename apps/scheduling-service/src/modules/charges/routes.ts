import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";

import type { PrismaClient } from "../../generated/prisma/client.js";
import { getPrisma } from "../../infrastructure/database/prisma.js";
import {
  currentInternalContext,
  requireHumanCaller,
  requireInternalAuth,
} from "../../shared/auth/internal-auth.js";
import { registerRequestDbScope } from "../../shared/db-scope.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ChargeService } from "./charge-service.js";

/**
 * Rotas internas de Cobranças (D-244). Todas são de pessoa: a IA entrega a
 * mensagem, mas não vê, cria nem baixa dívida de ninguém.
 */

const idSchema = z.string().min(1).max(128);
const amountSchema = z
  .number()
  .positive()
  .max(999_999)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: "Expected at most two decimal places.",
  });
const dueDateSchema = z.iso.date().nullable();
const noteSchema = z.string().trim().max(500).nullable();

const listQuerySchema = z.object({
  status: z.enum(["open", "paid"]).default("open"),
  customerId: idSchema.optional(),
  appointmentId: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
const createBodySchema = z
  .object({
    appointmentId: idSchema.optional(),
    customerId: idSchema.optional(),
    amount: amountSchema,
    dueDate: dueDateSchema.optional(),
    note: noteSchema.optional(),
  })
  .strict()
  .refine((value) => Boolean(value.appointmentId) !== Boolean(value.customerId), {
    path: ["customerId"],
    message: "Send either an appointment or a customer.",
  });
const updateBodySchema = z
  .object({
    amount: amountSchema.optional(),
    dueDate: dueDateSchema.optional(),
    note: noteSchema.optional(),
  })
  .strict();
const payBodySchema = z.object({ amount: amountSchema }).strict();
const paramsSchema = z.object({ id: idSchema });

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

export async function registerChargeRoutes(
  app: FastifyInstance,
  prisma: PrismaClient = getPrisma(),
): Promise<void> {
  registerRequestDbScope(app);
  const internalOnly = { preHandler: requireInternalAuth };
  const service = async (request: FastifyRequest) => {
    const context = currentInternalContext(request);
    requireHumanCaller(context);
    const calendar = await prisma.calendarSettings.findUnique({
      where: { tenantId: context.tenantId },
      select: { timezone: true },
    });
    return new ChargeService(
      prisma,
      context,
      calendar?.timezone ?? "America/Sao_Paulo",
    );
  };
  const id = (request: FastifyRequest) =>
    parse(paramsSchema, request.params).id;

  app.get("/internal/charges", internalOnly, async (request) => {
    const query = parse(listQuerySchema, request.query ?? {});
    return data(request, await (await service(request)).list(query));
  });

  app.post("/internal/charges", internalOnly, async (request, reply) => {
    const body = parse(createBodySchema, request.body);
    return reply
      .code(201)
      .send(data(request, await (await service(request)).create(body)));
  });

  app.get("/internal/charges/:id", internalOnly, async (request) =>
    data(request, await (await service(request)).get(id(request))),
  );

  app.patch("/internal/charges/:id", internalOnly, async (request) => {
    const body = parse(updateBodySchema, request.body);
    return data(
      request,
      await (await service(request)).update(id(request), body),
    );
  });

  app.post("/internal/charges/:id/payments", internalOnly, async (request) => {
    const body = parse(payBodySchema, request.body);
    return data(
      request,
      await (await service(request)).pay(id(request), body.amount),
    );
  });

  app.post("/internal/charges/:id/cancel", internalOnly, async (request) =>
    data(request, await (await service(request)).cancel(id(request))),
  );

  app.post("/internal/charges/:id/reminded", internalOnly, async (request) =>
    data(request, await (await service(request)).reminded(id(request))),
  );
}
