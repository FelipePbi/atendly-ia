import {
  type FeatureKey,
  type LoyaltyMeasurement,
  loyaltyMeasurementSchema,
} from "@avenly-ia/public-api-contract";
import { z } from "zod";

import { InternalHttpClient } from "../../clients/internal-http-client.js";
import { env, requireEnv } from "../../config/env.js";
import { type Period, PLATFORM_TIME_ZONE } from "./period.js";

/**
 * De onde a área administrativa lê (D-245). A IA e a agenda respondem só
 * contagens, com a credencial `platform`; nenhuma consulta cruza bancos.
 */
const n = z.number();
const messageCounts = {
  inbound: n,
  aiReplies: n,
  automated: n,
  owner: n,
  failed: n,
  held: n,
  conversations: n,
  aiConversations: n,
};
const callCounts = {
  calls: n,
  errors: n,
  unpriced: n,
  inputTokens: n,
  cachedInputTokens: n,
  outputTokens: n,
  audioSeconds: n,
  costUsd: n,
};
const aiUsageSchema = z.object({
  usage: z.object({
    totals: z.object({
      ...messageCounts,
      ...callCounts,
      latencyP50Ms: n,
      latencyP95Ms: n,
      handoffs: n,
    }),
    series: z.array(
      z.object({ bucket: z.string(), ...messageCounts, ...callCounts }),
    ),
    byModel: z.array(
      z.object({ provider: z.string(), model: z.string(), ...callCounts }),
    ),
    byKind: z.array(z.object({ kind: z.string(), ...callCounts })),
    tenants: z.array(
      z.object({ tenantId: z.string(), ...messageCounts, ...callCounts }),
    ),
    costTrackedSince: z.string().nullable(),
  }),
});
export type AiUsage = z.infer<typeof aiUsageSchema>["usage"];

const bookings = { bookedByAi: n, bookedByOwner: n };
const served = { completed: n, customersServed: n };
const schedulingUsageSchema = z.object({
  data: z.object({
    totals: z.object({
      ...bookings,
      ...served,
      newCustomers: n,
      remindersSent: n,
    }),
    bookingSeries: z.array(z.object({ bucket: z.string(), ...bookings })),
    servedSeries: z.array(z.object({ bucket: z.string(), ...served })),
    bookingTenants: z.array(z.object({ tenantId: z.string(), ...bookings })),
    servedTenants: z.array(z.object({ tenantId: z.string(), ...served })),
    customerTenants: z.array(z.object({ tenantId: z.string(), customers: n })),
  }),
});
export type SchedulingUsage = z.infer<typeof schedulingUsageSchema>["data"];

const processSchema = z.object({
  uptimeSeconds: n,
  memoryBytes: n,
  nodeVersion: z.string(),
  startedAt: z.string(),
});
const databaseSchema = z.object({ latencyMs: n, sizeBytes: n, connections: n });
const aiHealthSchema = z.object({
  health: z.object({
    process: processSchema,
    database: databaseSchema,
    inbox: z.object({ pending: n, stuck: n, failed: n }),
    failedMessages24h: n,
    workers: z.object({
      inbox: z.boolean(),
      reminders: z.boolean(),
      customerReturn: z.boolean(),
    }),
    ai: z.object({
      model: z.string(),
      transcriptionModel: z.string(),
      embeddingModel: z.string(),
      fallbackModel: z.string().nullable(),
      keyConfigured: z.boolean(),
      state: z.enum(["OK", "NO_CREDIT", "FAILING", "UNKNOWN"]),
      lastOkAt: z.string().nullable(),
      lastErrorAt: z.string().nullable(),
      lastErrorCode: z.string().nullable(),
    }),
  }),
});
export type AiHealth = z.infer<typeof aiHealthSchema>["health"];

const schedulingHealthSchema = z.object({
  data: z.object({
    process: processSchema,
    database: databaseSchema,
    reminders: z.object({ late: n, failed24h: n, next24h: n }),
  }),
});
export type SchedulingHealth = z.infer<typeof schedulingHealthSchema>["data"];

const platformWhatsappSchema = z.object({
  whatsapp: z.object({
    state: z.enum([
      "NOT_CONFIGURED",
      "UNAVAILABLE",
      "CONNECTED",
      "WRONG_NUMBER",
      "DISCONNECTED",
    ]),
    instanceId: z.string().nullable(),
    expectedEnding: z.string().nullable(),
    connectedEnding: z.string().nullable(),
    qrcode: z.string().nullable(),
  }),
});
export type PlatformWhatsapp = z.infer<
  typeof platformWhatsappSchema
>["whatsapp"];

const aiCheckSchema = z.object({
  check: z.object({
    ok: z.boolean(),
    model: z.string(),
    latencyMs: n,
    errorCode: z.string().nullable(),
  }),
});

// A Evolution devolve também o token de cada instância. O schema só deixa passar
// o que está aqui, e nada mais sai deste arquivo.
const instancesSchema = z.object({
  data: z
    .array(z.object({ id: z.string(), connected: z.boolean() }))
    .nullable(),
});
const eventsSchema = z.object({
  data: z
    .array(
      z.object({
        id: n,
        instanceId: z.string(),
        event: z.string(),
        reason: z.string(),
        createdAt: z.string(),
      }),
    )
    .nullable(),
});
export type ConnectionEvent = NonNullable<
  z.infer<typeof eventsSchema>["data"]
>[number];

export class PlatformSources {
  private readonly ai = new InternalHttpClient(
    env.AI_ORCHESTRATOR_BASE_URL,
    "ai-orchestrator",
  );
  private readonly scheduling = new InternalHttpClient(
    env.SCHEDULING_SERVICE_BASE_URL,
    "scheduling-service",
  );
  private readonly evolution = new InternalHttpClient(
    env.EVOLUTION_GO_BASE_URL,
    "evolution-go",
    "custom",
  );

  async aiUsage(period: Period, tenantId?: string): Promise<AiUsage> {
    const response = await this.ai.request({
      method: "GET",
      path: "/internal/platform/usage",
      query: usageQuery(period, tenantId),
      use: "platform",
      schema: aiUsageSchema,
    });
    return response.usage;
  }

  async aiCostSince(since: Date): Promise<number> {
    const response = await this.ai.request({
      method: "GET",
      path: "/internal/platform/cost",
      query: { since: since.toISOString() },
      use: "platform",
      schema: z.object({ costUsd: n }),
    });
    return response.costUsd;
  }

  async aiHealth(): Promise<AiHealth> {
    const response = await this.ai.request({
      method: "GET",
      path: "/internal/platform/health",
      use: "platform",
      schema: aiHealthSchema,
    });
    return response.health;
  }

  async aiCheck() {
    const response = await this.ai.request({
      method: "POST",
      path: "/internal/platform/ai-check",
      use: "platform",
      body: {},
      schema: aiCheckSchema,
    });
    return response.check;
  }

  async platformWhatsapp(): Promise<PlatformWhatsapp> {
    const response = await this.ai.request({
      method: "GET",
      path: "/internal/platform/whatsapp",
      use: "platform",
      schema: platformWhatsappSchema,
    });
    return response.whatsapp;
  }

  async platformWhatsappQr(): Promise<PlatformWhatsapp> {
    const response = await this.ai.request({
      method: "POST",
      path: "/internal/platform/whatsapp/qr",
      use: "platform",
      body: {},
      schema: platformWhatsappSchema,
    });
    return response.whatsapp;
  }

  async setSuspended(tenantId: string, suspended: boolean): Promise<void> {
    await this.ai.request({
      method: "PUT",
      path: "/internal/platform/suspension",
      use: "platform",
      body: { tenantId, suspended },
      schema: z.object({ ok: z.literal(true) }),
    });
  }

  /** Quem envia é a IA, e é ela que guarda a escolha (D-284). */
  async setTimeButtons(tenantId: string, enabled: boolean): Promise<void> {
    const { applied } = await this.ai.request({
      method: "PUT",
      path: "/internal/platform/time-buttons",
      use: "platform",
      body: { tenantId, enabled },
      schema: z.object({ ok: z.literal(true), applied: z.boolean() }),
    });
    // Negócio ainda sem IA configurada: nada foi ligado, e a tela diz isso.
    if (enabled && !applied) {
      throw new Error("The tenant has no AI configuration yet.");
    }
  }

  /** A agenda guarda uma cópia: lembrete, IA e Retorno decidem por ela (D-248). */
  async setLoyaltyAccess(
    tenantId: string,
    feature: FeatureKey,
    enabled: boolean,
  ): Promise<void> {
    await this.scheduling.request({
      method: "PUT",
      path: "/internal/platform/loyalty-access",
      use: "platform",
      body: { tenantId, feature, enabled },
      schema: z.object({ ok: z.literal(true) }),
    });
  }

  /** Medição do teste da Fidelidade: só contagens e médias (D-250). */
  async loyaltyMeasurement(tenantId: string): Promise<LoyaltyMeasurement> {
    const response = await this.scheduling.request({
      method: "GET",
      path: "/internal/platform/loyalty-measurement",
      query: { tenantId },
      use: "platform",
      schema: z.object({ data: loyaltyMeasurementSchema }),
    });
    return response.data;
  }

  async schedulingUsage(
    period: Period,
    tenantId?: string,
  ): Promise<SchedulingUsage> {
    const response = await this.scheduling.request({
      method: "GET",
      path: "/internal/platform/usage",
      query: usageQuery(period, tenantId),
      use: "platform",
      schema: schedulingUsageSchema,
    });
    return response.data;
  }

  async aiBookedTenants(): Promise<string[]> {
    const response = await this.scheduling.request({
      method: "GET",
      path: "/internal/platform/ai-booked-tenants",
      use: "platform",
      schema: z.object({ data: z.object({ tenantIds: z.array(z.string()) }) }),
    });
    return response.data.tenantIds;
  }

  async schedulingHealth(): Promise<SchedulingHealth> {
    const response = await this.scheduling.request({
      method: "GET",
      path: "/internal/platform/health",
      use: "platform",
      schema: schedulingHealthSchema,
    });
    return response.data;
  }

  /** Instâncias com sessão no WhatsApp agora. */
  async connectedInstances(): Promise<Set<string>> {
    const response = await this.evolution.request({
      method: "GET",
      path: "/instance/all",
      headers: { apikey: requireEnv("EVOLUTION_GO_API_KEY") },
      schema: instancesSchema,
    });
    return new Set(
      (response.data ?? [])
        .filter((instance) => instance.connected)
        .map((instance) => instance.id),
    );
  }

  async connectionEvents(since: Date): Promise<ConnectionEvent[]> {
    const response = await this.evolution.request({
      method: "GET",
      path: "/instance/connection-events",
      query: { since: since.toISOString() },
      headers: { apikey: requireEnv("EVOLUTION_GO_API_KEY") },
      schema: eventsSchema,
    });
    return response.data ?? [];
  }

  async evolutionHealth(): Promise<void> {
    await this.evolution.request({
      method: "GET",
      path: "/health",
      schema: z.unknown(),
    });
  }
}

function usageQuery(period: Period, tenantId?: string) {
  return {
    from: period.from.toISOString(),
    to: period.to.toISOString(),
    bucket: period.bucket,
    timeZone: PLATFORM_TIME_ZONE,
    tenantId,
  };
}
