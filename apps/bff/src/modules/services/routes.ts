import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { AiOrchestratorClient } from "../../clients/ai-orchestrator/index.js";
import type { InternalRequestContext } from "../../clients/internal-http-client.js";
import { SchedulingClient } from "../../clients/scheduling/index.js";
import { CALENDAR_SOURCE } from "../../lib/calendar-source.js";
import { AppError } from "../../lib/errors.js";
import { dataResponse, parseBody, parseParams } from "../../lib/http.js";
import { requireTenantContext } from "../../lib/tenant-context.js";
import { internalContext } from "../tenant/context.js";

const idSchema = z.object({ id: z.string().trim().min(1).max(128) });
const serviceColorTokenSchema = z.enum([
  "ROSE",
  "AMBER",
  "EMERALD",
  "SKY",
  "VIOLET",
  "SLATE",
]);
// Cor escolhida no seletor de cores (2026-10-18). Exclusiva com o token.
const serviceColorHexSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((value) => value.toLowerCase());
const serviceFieldsSchema = z.object({
  name: z.string().trim().min(1).max(200),
  // Ausente vira pendencia de revisao (Goal007); nunca zero/duracao inventada.
  durationMinutes: z.number().int().positive().max(1_440).nullable().optional(),
  priceType: z.enum(["FIXED", "STARTING_AT", "ON_REQUEST", "NOT_INFORMED"]),
  // Teto da tela (`serviceLimits.ts`): sem ele, um valor maior que a coluna do
  // banco virava erro interno (revisao de 2026-12-25).
  price: z.number().nonnegative().max(999_999.99).nullable().optional(),
  active: z.boolean().default(true),
  description: z.string().trim().max(1_000).nullable().optional(),
  // Decisão de 2026-10-12: a criação manual exige escolher a cor, e na edição
  // ela pode ser trocada, nunca removida. Onboarding (PATCH /v1/onboarding) e
  // importação não passam por aqui: o Scheduling sorteia a cor da paleta.
  // Desde 2026-10-18 a cor é uma das seis sugeridas (`colorToken`) ou uma
  // personalizada (`colorHex`), nunca as duas.
  colorToken: serviceColorTokenSchema.optional(),
  colorHex: serviceColorHexSchema.optional(),
  bufferBeforeMinutes: z.number().int().nonnegative().max(240).nullable().optional(),
  bufferAfterMinutes: z.number().int().nonnegative().max(240).nullable().optional(),
  recurrenceIntervalDays: z.number().int().positive().max(365).nullable().optional(),
  // Aparece só como "Atendimento" na área da cliente (D-247).
  discreet: z.boolean().optional(),
});
const ONE_COLOR = "Choose one service color: colorToken or colorHex.";
export const serviceSchema = serviceFieldsSchema.refine(
  (value) => (value.colorToken === undefined) !== (value.colorHex === undefined),
  { message: ONE_COLOR, path: ["colorToken"] },
);
// `active` sem o `default(true)` da criacao: no `partial()` o zod aplica o
// padrao ao campo ausente, e mudar so o preco reativava um servico desativado
// (revisao de 2026-12-25).
export const patchSchema = serviceFieldsSchema
  .extend({ active: z.boolean() })
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    "At least one service field is required.",
  )
  .refine(
    (value) => value.colorToken === undefined || value.colorHex === undefined,
    { message: ONE_COLOR, path: ["colorToken"] },
  );

// Instrucao privada por servico (Goal078): texto vazio remove, sem `min`,
// ao contrario dos outros campos de conhecimento. Limite de 2000 caracteres
// aqui, antes de chamar a IA.
const aiInstructionSchema = z
  .object({ content: z.string().trim().max(2_000) })
  .strict();

/** Nome para comparar: "Manicure", "manicure" e " Manicure  " sao o mesmo. */
function nameKey(name: string): string {
  return name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("pt-BR");
}

export async function registerV1ServiceRoutes(
  app: FastifyInstance,
): Promise<void> {
  const scheduling = new SchedulingClient();
  const ai = new AiOrchestratorClient();

  /**
   * Confere a posse do servico por `scheduling.listServices` antes de
   * chamar a IA (Goal078): servico de outro negocio ou inexistente vira
   * `404 SERVICE_NOT_FOUND` sem a IA ser chamada. Servico inativo continua
   * sendo do negocio.
   */
  async function requireOwnService(
    context: InternalRequestContext,
    serviceId: string,
  ): Promise<{ name: string }> {
    const services = await scheduling.listServices(context);
    const service = services.find((item) => item.id === serviceId);
    if (!service) {
      throw new AppError("SERVICE_NOT_FOUND", "Service was not found.", 404);
    }
    return service;
  }

  /**
   * Dois servicos ativos com o mesmo nome confundem a escolha no novo
   * agendamento e a IA, e a tela ja tinha a frase para um codigo que ninguem
   * emitia (revisao de 2026-12-25). Vale para o cadastro manual, nesta rota: a
   * importacao pode manter dois de mesmo nome por escolha da profissional
   * (vault, R13-original-371), e eles continuam editaveis. So criar, renomear
   * ou reativar e conferido.
   */
  async function requireFreeName(
    context: InternalRequestContext,
    input: { name?: string; active?: boolean },
    serviceId?: string,
  ): Promise<void> {
    if (input.name === undefined && input.active !== true) return;
    const services = await scheduling.listServices(context);
    const current = services.find((item) => item.id === serviceId);
    const name = input.name ?? current?.name;
    if (name === undefined || !(input.active ?? current?.active ?? true)) return;
    if (current?.active && nameKey(current.name) === nameKey(name)) return;
    const taken = services.some(
      (item) =>
        item.id !== serviceId &&
        item.active &&
        nameKey(item.name) === nameKey(name),
    );
    if (taken) {
      throw new AppError(
        "SERVICE_NAME_ALREADY_EXISTS",
        "Já existe um serviço com este nome.",
        409,
      );
    }
  }

  app.get(
    "/v1/services",
    { preHandler: requireTenantContext },
    async (request) => {
      const context = internalContext(request);
      const [items, calendar] = await Promise.all([
        scheduling.listServices(context),
        scheduling.calendar(context),
      ]);
      return dataResponse(request, {
        items,
        source: CALENDAR_SOURCE,
        editable: calendar.capabilities.manageServices,
      });
    },
  );

  app.post(
    "/v1/services",
    { preHandler: requireTenantContext },
    async (request, reply) => {
      const context = internalContext(request);
      const body = parseBody(serviceSchema, request.body);
      await requireFreeName(context, body);
      const service = await scheduling.createService(context, body);
      return reply.code(201).send(dataResponse(request, service));
    },
  );

  app.patch(
    "/v1/services/:id",
    { preHandler: requireTenantContext },
    async (request) => {
      const { id } = parseParams(idSchema, request.params);
      const context = internalContext(request);
      const body = parseBody(patchSchema, request.body);
      await requireFreeName(context, body, id);
      return dataResponse(
        request,
        await scheduling.updateService(context, id, body),
      );
    },
  );

  app.get(
    "/v1/services/:id/ai-instruction",
    { preHandler: requireTenantContext },
    async (request) => {
      const { id } = parseParams(idSchema, request.params);
      const context = internalContext(request);
      await requireOwnService(context, id);
      return dataResponse(request, await ai.getServiceInstruction(context, id));
    },
  );

  app.put(
    "/v1/services/:id/ai-instruction",
    { preHandler: requireTenantContext },
    async (request) => {
      const { id } = parseParams(idSchema, request.params);
      const body = parseBody(aiInstructionSchema, request.body);
      const context = internalContext(request);
      const service = await requireOwnService(context, id);
      // O nome vai só para o registro de atividade da IA (D-176).
      return dataResponse(
        request,
        await ai.saveServiceInstruction(context, id, {
          ...body,
          serviceName: service.name,
        }),
      );
    },
  );
}
