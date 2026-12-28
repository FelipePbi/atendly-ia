import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { AiOrchestratorClient } from "../../clients/ai-orchestrator/index.js";
import { SchedulingClient } from "../../clients/scheduling/index.js";
import { AppError } from "../../lib/errors.js";
import { dataResponse, parseBody, parseParams } from "../../lib/http.js";
import { requireTenantContext } from "../../lib/tenant-context.js";
import { internalContext } from "../tenant/context.js";

/**
 * Cobranças (D-244). A dívida mora na Agenda; a mensagem sai pela IA. O BFF
 * junta as duas pontas: só conta como lembrada a cobrança cuja mensagem
 * chegou ao WhatsApp.
 */
const idSchema = z.string().min(1).max(128);
const amountSchema = z.number().positive().max(999_999);
const dueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u)
  .nullable();
const noteSchema = z.string().trim().max(500).nullable();

const querySchema = z.object({
  status: z.enum(["open", "paid"]).default("open"),
  customerId: idSchema.optional(),
  appointmentId: idSchema.optional(),
});
const createSchema = z
  .object({
    appointmentId: idSchema.optional(),
    customerId: idSchema.optional(),
    amount: amountSchema,
    dueDate: dueDateSchema.optional(),
    note: noteSchema.optional(),
  })
  .strict();
const updateSchema = z
  .object({
    amount: amountSchema.optional(),
    dueDate: dueDateSchema.optional(),
    note: noteSchema.optional(),
  })
  .strict();
const paymentSchema = z.object({ amount: amountSchema }).strict();
const messageSchema = z
  .object({ text: z.string().trim().min(1).max(1_000) })
  .strict();
const paramsSchema = z.object({ id: idSchema });

export async function registerV1ChargeRoutes(
  app: FastifyInstance,
): Promise<void> {
  const ai = new AiOrchestratorClient();
  const scheduling = new SchedulingClient();
  const guarded = { preHandler: requireTenantContext };

  app.get("/v1/charges", guarded, async (request) => {
    const parsed = querySchema.safeParse(request.query ?? {});
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Invalid charges query.",
        400,
        z.flattenError(parsed.error).fieldErrors,
      );
    }
    return dataResponse(
      request,
      await scheduling.listCharges(internalContext(request), parsed.data),
    );
  });

  app.post("/v1/charges", guarded, async (request, reply) => {
    const body = parseBody(createSchema, request.body);
    const charge = await scheduling.createCharge(
      internalContext(request),
      body,
    );
    return reply.code(201).send(dataResponse(request, charge));
  });

  app.patch("/v1/charges/:id", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const body = parseBody(updateSchema, request.body);
    return dataResponse(
      request,
      await scheduling.updateCharge(internalContext(request), id, body),
    );
  });

  app.post("/v1/charges/:id/payments", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const { amount } = parseBody(paymentSchema, request.body);
    return dataResponse(
      request,
      await scheduling.payCharge(internalContext(request), id, amount),
    );
  });

  app.post("/v1/charges/:id/cancel", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    return dataResponse(
      request,
      await scheduling.cancelCharge(internalContext(request), id),
    );
  });

  app.post("/v1/charges/:id/message", guarded, async (request) => {
    const { id } = parseParams(paramsSchema, request.params);
    const { text } = parseBody(messageSchema, request.body);
    const context = internalContext(request);
    // Relida agora: quem pagou há um minuto não recebe cobrança.
    const charge = await scheduling.getCharge(context, id);
    if (charge.status !== "OPEN") {
      throw new AppError(
        "CONFLICT",
        "This charge is no longer open.",
        409,
        { upstreamCode: "CHARGE_NOT_OPEN" },
      );
    }
    if (!charge.customerPhone) {
      throw new AppError(
        "CONFLICT",
        "The customer has no valid phone.",
        409,
        { upstreamCode: "CHARGE_INVALID_PHONE" },
      );
    }
    const sent = await ai.sendChargeMessage(context, {
      chargeId: charge.id,
      sequence: charge.remindCount,
      customerName: charge.customerName,
      phone: charge.customerPhone,
      text,
    });
    return dataResponse(request, {
      ...sent,
      charge:
        sent.outcome === "SENT"
          ? await scheduling.markChargeReminded(context, id)
          : charge,
    });
  });
}
