import type { FastifyInstance } from "fastify";
import { z } from "zod";

import type { PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import { checkOpenAi, platformHealth } from "./platform-health.js";
import { PlatformUsageService } from "./platform-usage.js";
import { platformWhatsAppStatus } from "./platform-whatsapp-session.js";

const usageQuerySchema = z.object({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  bucket: z.enum(["hour", "day", "month"]),
  timeZone: z.string().regex(/^[A-Za-z_]+(\/[A-Za-z_]+)*$/u),
  tenantId: z.string().trim().min(1).max(128).optional(),
});
const costQuerySchema = z.object({ since: z.iso.datetime() });
const suspensionSchema = z.object({
  tenantId: z.string().trim().min(1).max(128),
  suspended: z.boolean(),
});

const timeButtonsSchema = z.object({
  tenantId: z.string().trim().min(1).max(128),
  enabled: z.boolean(),
});

/**
 * Rotas da area administrativa (D-245), so para o BFF, com credencial propria
 * (`platform`): sao as unicas que leem todos os negocios de uma vez, e a
 * credencial comum nao as alcanca.
 */
export function registerPlatformRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  usage = new PlatformUsageService(prisma),
): PlatformUsageService {
  app.get("/internal/platform/usage", async (request) => {
    const query = parse(usageQuerySchema, request.query);
    return {
      ok: true,
      usage: await usage.usage({
        ...query,
        from: new Date(query.from),
        to: new Date(query.to),
      }),
    };
  });

  app.get("/internal/platform/cost", async (request) => {
    const { since } = parse(costQuerySchema, request.query);
    return { ok: true, costUsd: await usage.costSince(new Date(since)) };
  });

  app.get("/internal/platform/health", async () => ({
    ok: true,
    health: await platformHealth(prisma),
  }));

  app.post("/internal/platform/ai-check", async () => ({
    ok: true,
    check: await checkOpenAi(),
  }));

  app.get("/internal/platform/whatsapp", async () => ({
    ok: true,
    whatsapp: await platformWhatsAppStatus(),
  }));

  // POST porque pedir o codigo abre uma sessao nova quando nao ha nenhuma.
  app.post("/internal/platform/whatsapp/qr", async () => ({
    ok: true,
    whatsapp: await platformWhatsAppStatus({ qr: true }),
  }));

  app.put("/internal/platform/suspension", async (request) => {
    const body = parse(suspensionSchema, request.body);
    // Sem linha nao ha canal nem IA para parar, e cria-la aqui faria o negocio
    // parecer ja configurado (ver `writeTenantSandbox`).
    const { count } = await prisma.aiTenantConfig.updateMany({
      where: { tenantId: body.tenantId },
      data: { suspendedAt: body.suspended ? new Date() : null },
    });
    return { ok: true, applied: count > 0 };
  });

  // Horarios em botoes de toque (D-284). Sem linha nao ha IA para usa-los.
  app.put("/internal/platform/time-buttons", async (request) => {
    const body = parse(timeButtonsSchema, request.body);
    const { count } = await prisma.aiTenantConfig.updateMany({
      where: { tenantId: body.tenantId },
      data: { timeButtons: body.enabled },
    });
    return { ok: true, applied: count > 0 };
  });

  return usage;
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new AppError("Request validation failed.", {
    statusCode: 400,
    code: "VALIDATION_ERROR",
    details: z.flattenError(parsed.error).fieldErrors,
  });
}
