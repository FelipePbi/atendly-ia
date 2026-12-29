import { randomUUID } from "node:crypto";

import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  isAIMessage,
  isBaseMessage,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { ChatOpenAI } from "@langchain/openai";

import { env, requireOpenAiEnv } from "../../config/env.js";
import { meterUsage, type UsageScope } from "../platform/usage-recorder.js";

export interface ModelInputMessage {
  role: "assistant" | "user";
  content: string;
}

export interface ModelToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ModelToolResult {
  toolCallId: string;
  toolName: string;
  content: string;
}

export interface ModelResponse {
  id: string;
  text: string;
  toolCalls: ModelToolCall[];
  continuation: unknown;
  /** Quem respondeu, quando nao foi a OpenAI. Vai para o registro da IA. */
  servedBy?: { provider: string; model: string };
}

export interface ModelTurn {
  response: ModelResponse;
  toolResults: ModelToolResult[];
}

export interface ModelRequest {
  instructions: string;
  messages: ModelInputMessage[];
  turns: ModelTurn[];
  tools: StructuredToolInterface[];
  /** De quem e o consumo (D-245). Ausente, a chamada nao e medida. */
  usage?: UsageScope;
}

export interface ModelProvider {
  invoke(request: ModelRequest): Promise<ModelResponse>;
}

export function createChatOpenAI(): ChatOpenAI {
  return new ChatOpenAI({
    apiKey: env.OPENAI_API_KEY,
    model: env.OPENAI_MODEL,
    maxCompletionTokens: env.OPENAI_MAX_OUTPUT_TOKENS,
    // Direto no pedido: a opcao `reasoning` do LangChain e descartada para
    // modelo que ele nao conhece, como o gpt-6-luna.
    ...(env.OPENAI_REASONING_EFFORT
      ? { modelKwargs: { reasoning: { effort: env.OPENAI_REASONING_EFFORT } } }
      : {}),
    maxRetries: 2,
    useResponsesApi: true,
    zdrEnabled: true,
    configuration: { baseURL: env.OPENAI_BASE_URL },
  });
}

export class LangChainModelProvider implements ModelProvider {
  async invoke(request: ModelRequest): Promise<ModelResponse> {
    requireOpenAiEnv();

    const model = createChatOpenAI().bindTools(request.tools, {
      parallel_tool_calls: false,
    });

    const response = await meterUsage(
      request.usage,
      { provider: "openai", model: env.OPENAI_MODEL },
      async () => {
        const result = await model.invoke(toLangChainMessages(request));
        const used = result.usage_metadata;
        return {
          result,
          usage: {
            inputTokens: used?.input_tokens,
            cachedInputTokens: used?.input_token_details?.cache_read,
            outputTokens: used?.output_tokens,
          },
        };
      },
    );
    // O turno seguinte devolve esta mesma mensagem ao modelo, e o checkpoint a
    // grava: ela sai daqui sem caractere nulo tambem.
    response.content = withoutNullCharacters(response.content);
    response.tool_calls = withoutNullCharacters(response.tool_calls);
    response.additional_kwargs = withoutNullCharacters(
      response.additional_kwargs,
    );
    response.response_metadata = withoutNullCharacters(
      response.response_metadata,
    );
    return {
      id: response.id ?? randomUUID(),
      text: extractMessageText(response.content),
      toolCalls: (response.tool_calls ?? []).map((call) => ({
        id: call.id ?? randomUUID(),
        name: call.name,
        args: isRecord(call.args) ? call.args : {},
      })),
      continuation: response,
    };
  }
}

/**
 * O modelo as vezes escreve o acento como `\u0000e7` em vez de `\u00e7`. O
 * PostgreSQL recusa o caractere nulo, a gravacao da ferramenta falhava em
 * todas as tentativas e a cliente ficava sem resposta (rodada 14 das conversas
 * simuladas, 2026-12-25). O acento volta; nulo solto sai.
 */
export function withoutNullCharacters<T>(value: T): T {
  if (typeof value === "string") {
    if (!value.includes("\u0000")) return value;
    const [first = "", ...rest] = value.split("\u0000");
    return (first +
      rest
        .map((part) =>
          part.replace(/^[89a-f][0-9a-f]/iu, (code) =>
            String.fromCharCode(Number.parseInt(code, 16)),
          ),
        )
        .join("")) as T;
  }
  if (Array.isArray(value)) return value.map(withoutNullCharacters) as T;
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        withoutNullCharacters(item),
      ]),
    ) as T;
  }
  return value;
}

function toLangChainMessages(request: ModelRequest): BaseMessage[] {
  const messages: BaseMessage[] = [new SystemMessage(request.instructions)];
  messages.push(
    ...request.messages.map((message) =>
      message.role === "assistant"
        ? new AIMessage(message.content)
        : new HumanMessage(message.content),
    ),
  );

  for (const turn of request.turns) {
    messages.push(assistantMessageOf(turn.response));
    messages.push(
      ...turn.toolResults.map(
        (result) =>
          new ToolMessage({
            content: result.content,
            name: result.toolName,
            tool_call_id: result.toolCallId,
          }),
      ),
    );
  }

  return messages;
}

function assistantMessageOf(response: ModelResponse): BaseMessage {
  const value = response.continuation;
  if (isBaseMessage(value) && isAIMessage(value)) return value;
  // Chamada aberta pelo proprio runtime (confirmacao que a cliente ja deu e o
  // modelo nao executou): nao ha mensagem do provedor para reaproveitar.
  if (value === null && response.toolCalls.length > 0) {
    return new AIMessage({
      content: response.text,
      tool_calls: response.toolCalls.map((call) => ({
        args: call.args,
        id: call.id,
        name: call.name,
        type: "tool_call" as const,
      })),
    });
  }
  throw new Error("Model continuation is invalid.");
}

function extractMessageText(content: AIMessage["content"]): string {
  if (typeof content === "string") return content.trim();

  return content
    .flatMap((block) => {
      if (typeof block === "string") return [block];
      if (isRecord(block) && typeof block.text === "string") {
        return [block.text];
      }
      return [];
    })
    .join("\n")
    .trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
