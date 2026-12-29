import { prisma } from "../../db/prisma.js";
import { type UsageAmounts, usageCostUsd } from "./model-prices.js";

export type AiUsageKind =
  | "REPLY"
  | "SUGGESTION"
  | "SUMMARY"
  | "AUDIO"
  | "KNOWLEDGE"
  | "CHECK";

/** De quem e a chamada. Sem isto, o provedor nao registra nada. */
export interface UsageScope {
  tenantId: string;
  conversationId?: string;
  kind: AiUsageKind;
}

export interface UsageCall extends UsageAmounts {
  provider: string;
  model: string;
}

/** Dono das chamadas que nao sao de negocio nenhum (teste do administrador). */
export const PLATFORM_USAGE_TENANT = "platform";

type UsageStore = Pick<typeof prisma, "aiUsageEvent">;

/**
 * Mede uma chamada paga e registra o consumo (D-245).
 *
 * O registro nunca atrasa nem derruba o atendimento: a gravacao nao e esperada
 * e a falha dela so vai para o log. Erro do provedor tambem fica registrado,
 * porque e dele que a tela de saude sabe que o credito acabou.
 */
export async function meterUsage<T>(
  scope: UsageScope | undefined,
  call: { provider: string; model: string },
  run: () => Promise<{ result: T; usage: Partial<UsageCall> }>,
  store: UsageStore = prisma,
): Promise<T> {
  const startedAt = Date.now();
  try {
    const { result, usage } = await run();
    if (scope) {
      save(store, scope, { ...call, ...usage }, Date.now() - startedAt);
    }
    return result;
  } catch (error) {
    if (scope) {
      save(store, scope, call, Date.now() - startedAt, usageErrorCode(error));
    }
    throw error;
  }
}

function save(
  store: UsageStore,
  scope: UsageScope,
  call: UsageCall,
  latencyMs: number,
  errorCode?: string,
): void {
  void store.aiUsageEvent
    .create({
      data: {
        tenantId: scope.tenantId,
        conversationId: scope.conversationId,
        kind: scope.kind,
        provider: call.provider,
        model: call.model,
        status: errorCode ? "ERROR" : "OK",
        errorCode,
        inputTokens: call.inputTokens ?? 0,
        cachedInputTokens: call.cachedInputTokens ?? 0,
        outputTokens: call.outputTokens ?? 0,
        audioSeconds: Math.round(call.audioSeconds ?? 0),
        costUsd: errorCode
          ? 0
          : usageCostUsd(call.provider, call.model, call),
        latencyMs,
      },
    })
    .catch((error: unknown) => {
      console.warn(
        "AI usage was not recorded:",
        error instanceof Error ? error.name : "unknown",
      );
    });
}

const CREDIT_ERROR_CODES = new Set([
  "insufficient_quota",
  "credit_balance_exhausted",
  "billing_hard_limit_reached",
]);

export function isCreditErrorCode(code: string | null | undefined): boolean {
  return Boolean(code && CREDIT_ERROR_CODES.has(code));
}

/** Codigo curto do erro do provedor; nunca a mensagem, que pode ter conteudo. */
export function usageErrorCode(error: unknown): string {
  if (typeof error !== "object" || error === null) return "unknown";
  const { code, type, status, statusCode, name } = error as Record<
    string,
    unknown
  >;
  for (const value of [code, type]) {
    if (typeof value === "string" && /^[\w.-]{1,60}$/u.test(value)) return value;
  }
  const http = status ?? statusCode;
  if (typeof http === "number") return `http_${http}`;
  return typeof name === "string" ? name.slice(0, 60) : "unknown";
}
