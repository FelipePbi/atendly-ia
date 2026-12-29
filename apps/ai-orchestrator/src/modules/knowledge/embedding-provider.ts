import { OpenAIEmbeddings } from "@langchain/openai";

import { env, requireEnv } from "../../config/env.js";
import { meterUsage } from "../platform/usage-recorder.js";

export const KNOWLEDGE_EMBEDDING_DIMENSIONS = 1536;

export interface EmbeddingProvider {
  /** `tenantId` diz de quem e o consumo; sem ele, a chamada nao e medida. */
  embedQuery(query: string, tenantId?: string): Promise<number[]>;
  embedDocuments(documents: string[], tenantId?: string): Promise<number[][]>;
}

export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  private readonly embeddings = new OpenAIEmbeddings({
    apiKey: env.OPENAI_API_KEY,
    model: env.OPENAI_EMBEDDING_MODEL,
    dimensions: KNOWLEDGE_EMBEDDING_DIMENSIONS,
    configuration: { baseURL: env.OPENAI_BASE_URL },
  });

  async embedQuery(query: string, tenantId?: string): Promise<number[]> {
    requireEmbeddingEnv();
    return metered([query], tenantId, () => this.embeddings.embedQuery(query));
  }

  async embedDocuments(
    documents: string[],
    tenantId?: string,
  ): Promise<number[][]> {
    requireEmbeddingEnv();
    return metered(documents, tenantId, () =>
      this.embeddings.embedDocuments(documents),
    );
  }
}

/**
 * O LangChain nao devolve o uso do embedding. Quatro letras por token e
 * estimativa; a US$ 0,02 por milhao, o erro nao aparece na soma.
 */
function metered<T>(
  texts: string[],
  tenantId: string | undefined,
  run: () => Promise<T>,
): Promise<T> {
  const letters = texts.reduce((sum, text) => sum + text.length, 0);
  return meterUsage(
    tenantId ? { tenantId, kind: "KNOWLEDGE" } : undefined,
    { provider: "openai", model: env.OPENAI_EMBEDDING_MODEL },
    async () => ({
      result: await run(),
      usage: { inputTokens: Math.ceil(letters / 4) },
    }),
  );
}

function requireEmbeddingEnv(): void {
  requireEnv(["OPENAI_API_KEY", "OPENAI_EMBEDDING_MODEL"]);
}
