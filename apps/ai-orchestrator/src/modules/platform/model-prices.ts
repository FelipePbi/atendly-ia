/**
 * Preco de tabela da OpenAI, em dolar (conferido no site oficial em
 * 2026-12-29). O custo e gravado com o preco do dia da chamada: mudar aqui nao
 * reescreve o passado. Modelo fora da lista fica com custo nulo, e a tela diz
 * que falta preco, em vez de somar zero em silencio.
 */
interface TokenPrice {
  /** Por milhao de tokens. */
  input: number;
  cachedInput: number;
  output: number;
}

const TOKEN_PRICES: Record<string, TokenPrice> = {
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, output: 0.5 },
  "gpt-5.4-mini": { input: 0.75, cachedInput: 0.075, output: 4.5 },
  "text-embedding-3-small": { input: 0.02, cachedInput: 0.02, output: 0 },
};

const AUDIO_PRICE_PER_MINUTE: Record<string, number> = {
  "gpt-transcribe": 0.0045,
};

export interface UsageAmounts {
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
}

export function usageCostUsd(
  provider: string,
  model: string,
  usage: UsageAmounts,
): number | null {
  // O modelo local roda na propria maquina.
  if (provider === "ollama") return 0;
  const perMinute = AUDIO_PRICE_PER_MINUTE[model];
  if (perMinute !== undefined) {
    return ((usage.audioSeconds ?? 0) / 60) * perMinute;
  }
  // A OpenAI responde com a versao datada ("gpt-6-luna-2026-10-01").
  const price = TOKEN_PRICES[model.replace(/-\d{4}-\d{2}-\d{2}$/u, "")];
  if (!price) return null;
  const input = usage.inputTokens ?? 0;
  const cached = Math.min(usage.cachedInputTokens ?? 0, input);
  return (
    ((input - cached) * price.input +
      cached * price.cachedInput +
      (usage.outputTokens ?? 0) * price.output) /
    1_000_000
  );
}
