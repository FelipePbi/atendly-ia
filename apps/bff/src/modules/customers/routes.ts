import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { AiOrchestratorClient } from "../../clients/ai-orchestrator/index.js";
import { SchedulingClient } from "../../clients/scheduling/index.js";
import { CALENDAR_SOURCE } from "../../lib/calendar-source.js";
import {
  dataResponse,
  parseBody,
  parseParams,
  parseQuery,
} from "../../lib/http.js";
import { normalizeBrazilianWhatsappPhone } from "../../lib/phone.js";
import { requireTenantContext } from "../../lib/tenant-context.js";
import { internalContext } from "../tenant/context.js";
import {
  CONTACT_PHOTO_RATE_LIMIT,
  replyContactPhoto,
} from "../whatsapp/contact-photo.js";

const idSchema = z.object({ id: z.string().trim().min(1).max(128) });
const childSchema = z.object({
  id: z.string().trim().min(1).max(128),
  childId: z.string().trim().min(1).max(128),
});
const memoryChildSchema = z.object({
  id: z.string().trim().min(1).max(128),
  memoryId: z.string().trim().min(1).max(128),
});
// Mesmo vocabulario de `CustomerMemory.kind` fixado pelo WU-01 da IA.
const CUSTOMER_MEMORY_KINDS = [
  "PREFERRED_PERIOD",
  "PREFERRED_DAY",
  "RECURRING_SERVICE",
  "OBSERVATION",
] as const;
const createMemorySchema = z
  .object({
    kind: z.enum(CUSTOMER_MEMORY_KINDS),
    value: z.string().trim().min(1).max(500),
    // Cadastro pela profissional nasce negado, como as notas do cliente.
    aiAllowed: z.boolean().default(false),
  })
  .strict();
const memoryPermissionSchema = z.object({ aiAllowed: z.boolean() }).strict();
const listQuerySchema = z.object({
  // Busca por telefone devolve candidatos, não uma pessoa: o número não prova
  // identidade (D-005).
  phone: z.string().trim().min(6).max(32).optional(),
  // Busca por nome ou telefone, feita no Scheduling sobre a lista inteira.
  q: z.string().trim().max(100).optional(),
  // `limit` ou `cursor` liga a paginação; sem eles a lista sai inteira.
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().trim().min(1).max(1_024).optional(),
  // Abas Ativos/Inativos e ordem da tela de Clientes (2026-10-18). Ausentes,
  // todos por nome — o que a agenda e os formulários sempre receberam.
  status: z.enum(["active", "inactive"]).optional(),
  sort: z.enum(["name", "last", "frequency", "next"]).optional(),
});
/**
 * Telefone digitado pela profissional: só número do Brasil, com DDD. Antes,
 * "119999" era gravado como veio e "+1 415 555 0100" virava "+5514155550100",
 * o número de outra pessoa (revisão de 2026-12-25). Vale só para estas rotas:
 * quem chega pelo WhatsApp ou pela importação não passa por aqui.
 */
const customerPhoneSchema = z
  .string()
  .trim()
  .min(6)
  .max(32)
  .refine(
    (value) =>
      !/^\+(?!55)/u.test(value.replace(/[^\d+]/gu, "")) &&
      normalizeBrazilianWhatsappPhone(value) !== "",
    { message: "Informe um telefone do Brasil, com DDD." },
  );
// Telefone deixou de ser obrigatório: cliente sem telefone existe (criança,
// pessoa agendada presencialmente). O que não pode é nascer sem nada.
const customerSchema = z
  .object({
    name: z.string().trim().min(1).max(200).nullable().optional(),
    phone: customerPhoneSchema.nullable().optional(),
  })
  .refine((value) => Boolean(value.name ?? value.phone), {
    path: ["name"],
    message: "Informe ao menos um nome ou um telefone.",
  });
const customerPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(200).nullable().optional(),
    phone: customerPhoneSchema.nullable().optional(),
    // Desativar tira da lista principal; reativar devolve (2026-10-18).
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Informe ao menos um campo.",
  });
// `actor` nunca vem do corpo: o identificador de proveniência é sempre
// derivado da sessão autenticada (`internalContext(request).userId`), para
// que o corpo da requisição não possa se passar por outra pessoa.
const primaryGuardianSchema = z.object({
  guardianCustomerId: z.string().trim().min(1).max(128),
  // O painel é a profissional: a relação criada aqui pode nascer confirmada,
  // mas isso continua sendo uma decisão explícita de quem chamou.
  proposedBy: z.enum(["PROFESSIONAL", "CUSTOMER"]).default("PROFESSIONAL"),
  confirmedBy: z.enum(["PROFESSIONAL", "CUSTOMER"]).nullable().optional(),
});
const primaryGuardianConfirmSchema = z.object({
  confirmedBy: z.enum(["PROFESSIONAL", "CUSTOMER"]).default("PROFESSIONAL"),
});
const noteSchema = z.object({
  body: z.string().trim().min(1).max(2_000),
  // Autorização de uso pela IA nasce negada e é atributo do registro.
  aiAuthorized: z.boolean().default(false),
});
const tagSchema = z.object({
  label: z.string().trim().min(1).max(60),
  aiAuthorized: z.boolean().default(false),
});
const authorizationSchema = z.object({
  aiAuthorized: z.boolean(),
});

export async function registerV1CustomerRoutes(
  app: FastifyInstance,
): Promise<void> {
  const scheduling = new SchedulingClient();
  const ai = new AiOrchestratorClient();
  const authenticated = { preHandler: requireTenantContext };

  app.get("/v1/customers", authenticated, async (request) => {
    const query = parseQuery(listQuerySchema, request.query);
    const result = await scheduling.listCustomers(
      internalContext(request),
      query,
    );
    return dataResponse(request, {
      ...result,
      source: CALENDAR_SOURCE,
    });
  });

  // Desativação em massa (2026-10-18): candidatas e confirmação.
  app.get(
    "/v1/customers/inactivity-candidates",
    authenticated,
    async (request) => {
      const query = parseQuery(
        z.object({
          months: z.coerce.number().int().min(1).max(60).default(6),
        }),
        request.query,
      );
      return dataResponse(
        request,
        await scheduling.customerInactivityCandidates(
          internalContext(request),
          query,
        ),
      );
    },
  );

  app.post("/v1/customers/deactivate", authenticated, async (request) => {
    const body = parseBody(
      z
        .object({
          customerIds: z
            .array(z.string().trim().min(1).max(128))
            .min(1)
            .max(1_000),
        })
        .strict(),
      request.body,
    );
    return dataResponse(
      request,
      await scheduling.deactivateCustomers(
        internalContext(request),
        body.customerIds,
      ),
    );
  });

  app.get("/v1/customers/:id", authenticated, async (request) => {
    const { id } = parseParams(idSchema, request.params);
    return dataResponse(
      request,
      await scheduling.getCustomer(internalContext(request), id),
    );
  });

  /**
   * Foto de perfil do WhatsApp pelo telefone da própria pessoa; sem
   * telefone (dependente), `204`.
   */
  app.get(
    "/v1/customers/:id/avatar",
    { ...authenticated, config: CONTACT_PHOTO_RATE_LIMIT },
    async (request, reply) => {
      const { id } = parseParams(idSchema, request.params);
      const customer = await scheduling.getCustomer(
        internalContext(request),
        id,
      );
      return replyContactPhoto(request, reply, customer.phone);
    },
  );

  app.post("/v1/customers", authenticated, async (request, reply) => {
    const customer = await scheduling.createCustomer(
      internalContext(request),
      parseBody(customerSchema, request.body),
    );
    return reply.code(201).send(dataResponse(request, customer));
  });

  /** Nome e telefone só mudam aqui. Nenhuma outra rota renomeia uma pessoa. */
  app.patch("/v1/customers/:id", authenticated, async (request) => {
    const { id } = parseParams(idSchema, request.params);
    return dataResponse(
      request,
      await scheduling.updateCustomer(
        internalContext(request),
        id,
        parseBody(customerPatchSchema, request.body),
      ),
    );
  });

  app.put(
    "/v1/customers/:id/primary-guardian",
    authenticated,
    async (request) => {
      const { id } = parseParams(idSchema, request.params);
      const context = internalContext(request);
      const body = parseBody(primaryGuardianSchema, request.body);
      return dataResponse(
        request,
        await scheduling.setCustomerPrimaryGuardian(context, id, {
          ...body,
          proposedByActor: context.userId,
          confirmedByActor: body.confirmedBy ? context.userId : null,
        }),
      );
    },
  );

  app.post(
    "/v1/customers/:id/primary-guardian/confirm",
    authenticated,
    async (request) => {
      const { id } = parseParams(idSchema, request.params);
      const context = internalContext(request);
      const body = parseBody(primaryGuardianConfirmSchema, request.body ?? {});
      return dataResponse(
        request,
        await scheduling.confirmCustomerPrimaryGuardian(context, id, {
          ...body,
          actor: context.userId,
        }),
      );
    },
  );

  app.delete(
    "/v1/customers/:id/primary-guardian",
    authenticated,
    async (request) => {
      const { id } = parseParams(idSchema, request.params);
      return dataResponse(
        request,
        await scheduling.clearCustomerPrimaryGuardian(
          internalContext(request),
          id,
        ),
      );
    },
  );

  app.post("/v1/customers/:id/notes", authenticated, async (request, reply) => {
    const { id } = parseParams(idSchema, request.params);
    const context = internalContext(request);
    const note = await scheduling.createCustomerNote(context, id, {
      ...parseBody(noteSchema, request.body),
      actor: context.userId,
    });
    return reply.code(201).send(dataResponse(request, note));
  });

  app.patch(
    "/v1/customers/:id/notes/:childId",
    authenticated,
    async (request) => {
      const params = parseParams(childSchema, request.params);
      const context = internalContext(request);
      return dataResponse(
        request,
        await scheduling.updateCustomerNote(context, params.id, params.childId, {
          ...parseBody(authorizationSchema, request.body),
          actor: context.userId,
        }),
      );
    },
  );

  app.delete(
    "/v1/customers/:id/notes/:childId",
    authenticated,
    async (request) => {
      const params = parseParams(childSchema, request.params);
      return dataResponse(
        request,
        await scheduling.deleteCustomerNote(
          internalContext(request),
          params.id,
          params.childId,
        ),
      );
    },
  );

  app.post("/v1/customers/:id/tags", authenticated, async (request, reply) => {
    const { id } = parseParams(idSchema, request.params);
    const context = internalContext(request);
    const tag = await scheduling.createCustomerTag(context, id, {
      ...parseBody(tagSchema, request.body),
      actor: context.userId,
    });
    return reply.code(201).send(dataResponse(request, tag));
  });

  app.patch(
    "/v1/customers/:id/tags/:childId",
    authenticated,
    async (request) => {
      const params = parseParams(childSchema, request.params);
      const context = internalContext(request);
      return dataResponse(
        request,
        await scheduling.updateCustomerTag(context, params.id, params.childId, {
          ...parseBody(authorizationSchema, request.body),
          actor: context.userId,
        }),
      );
    },
  );

  app.delete(
    "/v1/customers/:id/tags/:childId",
    authenticated,
    async (request) => {
      const params = parseParams(childSchema, request.params);
      return dataResponse(
        request,
        await scheduling.deleteCustomerTag(
          internalContext(request),
          params.id,
          params.childId,
        ),
      );
    },
  );

  /**
   * Memoria do cliente (Goal012): a colecao lista o que esta vigente e cria
   * com origem PROFESSIONAL; o item altera a permissao e remove, inclusive
   * memoria inferida pela IA — o ponto do controle existir.
   */
  app.get("/v1/customers/:id/memory", authenticated, async (request) => {
    const { id } = parseParams(idSchema, request.params);
    return dataResponse(
      request,
      await ai.listCustomerMemory(internalContext(request), id),
    );
  });

  app.post(
    "/v1/customers/:id/memory",
    authenticated,
    async (request, reply) => {
      const { id } = parseParams(idSchema, request.params);
      const body = parseBody(createMemorySchema, request.body);
      const context = internalContext(request);
      // A memória mora na IA, que não conhece a carteira: sem conferir aqui,
      // qualquer ID ganhava memória, inclusive o de cliente de outro negócio.
      await scheduling.getCustomer(context, id);
      const memory = await ai.createCustomerMemory(context, id, body);
      return reply.code(201).send(dataResponse(request, memory));
    },
  );

  app.patch(
    "/v1/customers/:id/memory/:memoryId",
    authenticated,
    async (request) => {
      const params = parseParams(memoryChildSchema, request.params);
      const body = parseBody(memoryPermissionSchema, request.body);
      return dataResponse(
        request,
        await ai.setCustomerMemoryPermission(
          internalContext(request),
          params.id,
          params.memoryId,
          body,
        ),
      );
    },
  );

  app.delete(
    "/v1/customers/:id/memory/:memoryId",
    authenticated,
    async (request) => {
      const params = parseParams(memoryChildSchema, request.params);
      return dataResponse(
        request,
        await ai.removeCustomerMemory(
          internalContext(request),
          params.id,
          params.memoryId,
        ),
      );
    },
  );

  /**
   * Resumo sob demanda, gerado pelo modelo so a partir do material
   * autorizado (Goal012). Nao persiste verdade nenhuma no lado do BFF.
   */
  app.post("/v1/customers/:id/summary", authenticated, async (request) => {
    const { id } = parseParams(idSchema, request.params);
    return dataResponse(
      request,
      await ai.generateCustomerSummary(internalContext(request), id),
    );
  });
}
