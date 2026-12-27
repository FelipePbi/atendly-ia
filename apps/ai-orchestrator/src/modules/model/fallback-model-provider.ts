import { env } from "../../config/env.js";
import {
  LangChainModelProvider,
  type ModelProvider,
  type ModelRequest,
  type ModelResponse,
} from "./model-provider.js";
import { OllamaModelProvider } from "./ollama-model-provider.js";

interface FallbackLogger {
  warn(context: object, message: string): void;
}

const CREDIT_ERROR_CODES = new Set([
  "insufficient_quota",
  "credit_balance_exhausted",
  "billing_hard_limit_reached",
]);

/**
 * A OpenAI atende; sem credito na conta, quem atende e o modelo local. Outros
 * erros (chave invalida, limite por minuto, queda) seguem como antes: trocar
 * de modelo por eles esconderia um problema que precisa ser visto.
 *
 * Depois de um erro de credito a OpenAI fica de fora por
 * `OPENAI_CREDIT_RETRY_SECONDS`, para cada mensagem nao pagar a espera das
 * tentativas; passado o prazo ela e tentada de novo e volta sozinha.
 */
export class FallbackModelProvider implements ModelProvider {
  private openAiPausedUntil = 0;

  constructor(
    private readonly primary: ModelProvider,
    private readonly local: ModelProvider,
    private readonly logger?: FallbackLogger,
    private readonly now: () => number = Date.now,
  ) {}

  async invoke(request: ModelRequest): Promise<ModelResponse> {
    if (this.now() < this.openAiPausedUntil) return this.local.invoke(request);
    try {
      return await this.primary.invoke(request);
    } catch (error) {
      if (!isCreditExhausted(error)) throw error;
      this.openAiPausedUntil =
        this.now() + env.OPENAI_CREDIT_RETRY_SECONDS * 1000;
      this.logger?.warn(
        { model: env.OLLAMA_MODEL },
        "OpenAI credit exhausted; answering with the local model",
      );
      return this.local.invoke(request);
    }
  }
}

export function isCreditExhausted(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, type, error: inner, cause } = error as Record<string, unknown>;
  return (
    [code, type].some(
      (value) => typeof value === "string" && CREDIT_ERROR_CODES.has(value),
    ) ||
    isCreditExhausted(inner) ||
    isCreditExhausted(cause)
  );
}

let shared: ModelProvider | undefined;

/** Um so por processo: a pausa da OpenAI vale para todas as conversas. */
export function createModelProvider(logger?: FallbackLogger): ModelProvider {
  shared ??= buildModelProvider(logger);
  return shared;
}

function buildModelProvider(logger?: FallbackLogger): ModelProvider {
  if (env.AI_MODEL_PROVIDER === "ollama") return new OllamaModelProvider();
  if (!env.OLLAMA_MODEL || !env.OLLAMA_BASE_URL)
    return new LangChainModelProvider();
  return new FallbackModelProvider(
    new LangChainModelProvider(),
    new OllamaModelProvider(),
    logger,
  );
}
