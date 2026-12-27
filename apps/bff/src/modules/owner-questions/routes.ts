import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { AiOrchestratorClient } from "../../clients/ai-orchestrator/index.js";
import { SchedulingClient } from "../../clients/scheduling/index.js";
import { dataResponse, parseBody, parseParams } from "../../lib/http.js";
import { requireTenantContext } from "../../lib/tenant-context.js";
import { reconcileNotificationCenter } from "../notifications/reconcile.js";
import { internalContext } from "../tenant/context.js";

/**
 * Pergunta da IA à profissional (D-237): a cliente pediu algo fora do padrão,
 * e um Sim ou um Não daqui sai para ela pela própria IA.
 *
 * Sim com dia e hora libera aquele horário na Agenda, só para esse caso. A
 * liberação nasce **antes** da resposta: horário já ocupado recusa aqui, com a
 * pergunta ainda aberta, e nenhuma cliente ouve um sim que não cabe.
 */
const paramsSchema = z.object({ id: z.string().min(1).max(128) });
const answerSchema = z
  .object({
    answer: z.enum(["NO", "YES"]),
    text: z.string().trim().min(1).max(1_000),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    startTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/u)
      .optional(),
  })
  .refine((value) => Boolean(value.date) === Boolean(value.startTime), {
    path: ["startTime"],
    message: "Date and start time go together.",
  });

export async function registerV1OwnerQuestionRoutes(
  app: FastifyInstance,
): Promise<void> {
  const ai = new AiOrchestratorClient();
  const scheduling = new SchedulingClient();

  app.get(
    "/v1/owner-questions",
    { preHandler: requireTenantContext },
    async (request) =>
      dataResponse(
        request,
        await ai.listOwnerQuestions(internalContext(request), { limit: 20 }),
      ),
  );

  app.post(
    "/v1/owner-questions/:id/answer",
    { preHandler: requireTenantContext },
    async (request) => {
      const { id } = parseParams(paramsSchema, request.params);
      const body = parseBody(answerSchema, request.body);
      const context = internalContext(request);
      const grant =
        body.answer === "YES" && body.date && body.startTime
          ? {
              ...(await scheduling.createBookingGrant(context, {
                date: body.date,
                startTime: body.startTime,
              })),
              date: body.date,
              time: body.startTime,
            }
          : undefined;
      const result = await ai.answerOwnerQuestion(context, id, {
        answer: body.answer,
        grant,
        text: body.text,
      });
      // A pergunta respondida sai da central agora, e não na próxima janela.
      await reconcileNotificationCenter(
        request,
        { ai, scheduling },
        { force: true },
      );
      return dataResponse(request, result);
    },
  );
}
