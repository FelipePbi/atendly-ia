import { env } from "../../config/env.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import {
  isCreditErrorCode,
  meterUsage,
  PLATFORM_USAGE_TENANT,
  usageErrorCode,
} from "./usage-recorder.js";

/** Mensagem recebida ha mais que isto e ainda sem resposta: a fila parou. */
const STUCK_INBOX_MS = 10 * 60_000;

/** Tudo que a tela de saude mostra deste servico (D-245). So leitura. */
export async function platformHealth(prisma: PrismaClient) {
  const startedAt = Date.now();
  const [database] = await prisma.$queryRaw<
    Array<{ sizeBytes: number; connections: number }>
  >`
    SELECT pg_database_size(current_database())::float8 AS "sizeBytes",
      (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS "connections"`;
  const databaseLatencyMs = Date.now() - startedAt;

  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000);
  const [inbox, failedMessages, lastOk, lastError] = await Promise.all([
    prisma.$queryRaw<
      Array<{ pending: number; stuck: number; failed: number }>
    >`
      SELECT
        (count(*) FILTER (WHERE "status" IN ('RECEIVED', 'PROCESSING')))::int AS "pending",
        (count(*) FILTER (WHERE "status" IN ('RECEIVED', 'PROCESSING') AND "receivedAt" < ${new Date(Date.now() - STUCK_INBOX_MS)}))::int AS "stuck",
        (count(*) FILTER (WHERE "status" = 'FAILED' AND "receivedAt" >= ${dayAgo}))::int AS "failed"
      FROM "ProcessedEvent" WHERE "status" IN ('RECEIVED', 'PROCESSING', 'FAILED')`,
    prisma.message.count({
      where: {
        direction: "OUTBOUND",
        deliveryState: "FAILED",
        createdAt: { gte: dayAgo },
      },
    }),
    lastCall(prisma, "OK"),
    lastCall(prisma, "ERROR"),
  ]);

  return {
    process: processInfo(),
    database: {
      latencyMs: databaseLatencyMs,
      sizeBytes: database?.sizeBytes ?? 0,
      connections: database?.connections ?? 0,
    },
    inbox: inbox[0] ?? { pending: 0, stuck: 0, failed: 0 },
    failedMessages24h: failedMessages,
    workers: {
      inbox: env.INBOX_WORKER_ENABLED,
      reminders: env.NOTIFICATION_DELIVERY_ENABLED,
      customerReturn: env.RETURN_DELIVERY_ENABLED,
    },
    /** Quantos numeros a lista de teste permite; zero e "responde a todos". */
    replyOnlyPhones: env.AI_REPLY_ONLY_PHONES.split(",").filter((phone) =>
      phone.trim(),
    ).length,
    ai: {
      model: env.AI_MODEL_PROVIDER === "ollama" ? env.OLLAMA_MODEL : env.OPENAI_MODEL,
      transcriptionModel: env.OPENAI_TRANSCRIPTION_MODEL,
      embeddingModel: env.OPENAI_EMBEDDING_MODEL,
      fallbackModel: env.OLLAMA_BASE_URL ? env.OLLAMA_MODEL || null : null,
      keyConfigured: Boolean(env.OPENAI_API_KEY),
      state: aiState(lastOk, lastError),
      lastOkAt: lastOk?.createdAt.toISOString() ?? null,
      lastErrorAt: lastError?.createdAt.toISOString() ?? null,
      lastErrorCode: lastError?.errorCode ?? null,
    },
  };
}

type LastCall = { createdAt: Date; errorCode: string | null } | null;

function lastCall(
  prisma: PrismaClient,
  status: "OK" | "ERROR",
): Promise<LastCall> {
  return prisma.aiUsageEvent.findFirst({
    where: { provider: "openai", status },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, errorCode: true },
  });
}

/**
 * O que a ultima chamada diz da OpenAI. A API nao informa saldo: credito
 * esgotado so aparece quando uma chamada e recusada por ele.
 */
export function aiState(
  lastOk: LastCall,
  lastError: LastCall,
): "OK" | "NO_CREDIT" | "FAILING" | "UNKNOWN" {
  if (!env.OPENAI_API_KEY) return "FAILING";
  if (!lastOk && !lastError) return "UNKNOWN";
  if (lastError && (!lastOk || lastError.createdAt > lastOk.createdAt)) {
    return isCreditErrorCode(lastError.errorCode) ? "NO_CREDIT" : "FAILING";
  }
  return "OK";
}

/**
 * Chamada minima ao modelo de verdade: e a unica prova de que a chave vale e
 * ha credito. Custa fracao de centavo de dolar.
 */
export async function checkOpenAi(): Promise<{
  ok: boolean;
  model: string;
  latencyMs: number;
  errorCode: string | null;
}> {
  const model = env.OPENAI_MODEL;
  const startedAt = Date.now();
  try {
    await meterUsage(
      { tenantId: PLATFORM_USAGE_TENANT, kind: "CHECK" },
      { provider: "openai", model },
      async () => {
        const response = await fetch(
          `${env.OPENAI_BASE_URL.replace(/\/+$/u, "")}/responses`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${env.OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model,
              input: "Responda apenas: ok",
              max_output_tokens: 16,
              store: false,
              ...(env.OPENAI_REASONING_EFFORT
                ? { reasoning: { effort: env.OPENAI_REASONING_EFFORT } }
                : {}),
            }),
            signal: AbortSignal.timeout(20_000),
          },
        );
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string | null; type?: string };
          usage?: {
            input_tokens?: number;
            output_tokens?: number;
            input_tokens_details?: { cached_tokens?: number };
          };
        } | null;
        if (!response.ok) {
          throw new AppError("OpenAI check failed.", {
            statusCode: response.status,
            code:
              body?.error?.code ??
              body?.error?.type ??
              `http_${response.status}`,
          });
        }
        return {
          result: null,
          usage: {
            inputTokens: body?.usage?.input_tokens,
            cachedInputTokens: body?.usage?.input_tokens_details?.cached_tokens,
            outputTokens: body?.usage?.output_tokens,
          },
        };
      },
    );
    return {
      ok: true,
      model,
      latencyMs: Date.now() - startedAt,
      errorCode: null,
    };
  } catch (error) {
    return {
      ok: false,
      model,
      latencyMs: Date.now() - startedAt,
      errorCode: usageErrorCode(error),
    };
  }
}

export function processInfo() {
  const memory = process.memoryUsage();
  return {
    uptimeSeconds: Math.round(process.uptime()),
    memoryBytes: memory.rss,
    nodeVersion: process.version,
    startedAt: new Date(Date.now() - process.uptime() * 1_000).toISOString(),
  };
}
