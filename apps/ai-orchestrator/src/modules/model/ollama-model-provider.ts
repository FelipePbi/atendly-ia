import { randomUUID } from "node:crypto";

import { convertToOpenAITool } from "@langchain/core/utils/function_calling";

import { env, requireEnv } from "../../config/env.js";
import { meterUsage } from "../platform/usage-recorder.js";
import {
  type ModelProvider,
  type ModelRequest,
  type ModelResponse,
  withoutNullCharacters,
} from "./model-provider.js";

interface OllamaMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_calls?: Array<{
    function: { name: string; arguments: Record<string, unknown> };
  }>;
  tool_name?: string;
}

/**
 * Modelo local pelo Ollama. Usa a API nativa (`/api/chat`), e nao a compativel
 * com a OpenAI, porque so ela aceita `num_ctx`: sem isso o Ollama corta o
 * comeco do prompt em silencio quando ele passa da janela padrao.
 */
export class OllamaModelProvider implements ModelProvider {
  invoke(request: ModelRequest): Promise<ModelResponse> {
    return meterUsage(
      request.usage,
      { provider: "ollama", model: env.OLLAMA_MODEL },
      () => this.ask(request),
    );
  }

  private async ask(request: ModelRequest) {
    requireEnv(["OLLAMA_MODEL", "OLLAMA_BASE_URL"]);
    const ask = () =>
      fetch(`${env.OLLAMA_BASE_URL.replace(/\/+$/, "")}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: env.OLLAMA_MODEL,
          messages: toOllamaMessages(request),
          ...(request.tools.length > 0
            ? { tools: request.tools.map((tool) => convertToOpenAITool(tool)) }
            : {}),
          stream: false,
          think: false,
          keep_alive: env.OLLAMA_KEEP_ALIVE,
          options: {
            num_ctx: env.OLLAMA_CONTEXT_TOKENS,
            num_predict: env.OPENAI_MAX_OUTPUT_TOKENS,
            temperature: env.OLLAMA_TEMPERATURE,
          },
        }),
        signal: AbortSignal.timeout(env.OLLAMA_TIMEOUT_MS),
      });
    let response = await ask();
    // Chamada de ferramenta mal formada pelo modelo ("XML syntax error"): o
    // Ollama devolve 500, e sortear de novo costuma bastar.
    if (response.status === 500) response = await ask();
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error(`Ollama answered ${response.status}: ${detail}`);
    }

    const body = (await response.json()) as {
      message?: OllamaMessage;
      prompt_eval_count?: number;
      eval_count?: number;
    };
    if (!body.message) throw new Error("Ollama answered without a message.");
    const message = decisionInsteadOfTool(
      withoutNullCharacters(body.message),
      request,
    );
    const result: ModelResponse = {
      id: randomUUID(),
      text: (message.content ?? "").trim(),
      // Uma por vez, como `parallel_tool_calls: false` garante na OpenAI.
      toolCalls: (message.tool_calls ?? []).slice(0, 1).map((call) => ({
        id: `call_${randomUUID()}`,
        name: call.function.name,
        args: call.function.arguments ?? {},
      })),
      // Sem mensagem de provedor: o turno seguinte e remontado do texto e das
      // chamadas, entao a OpenAI pode continuar uma conversa comecada aqui.
      continuation: null,
      servedBy: { provider: "ollama", model: env.OLLAMA_MODEL },
    };
    return {
      result,
      usage: {
        inputTokens: body.prompt_eval_count,
        outputTokens: body.eval_count,
      },
    };
  }
}

/**
 * O modelo local trata a resposta final como se fosse ferramenta: chama
 * `send_message`, que nao existe, ouve a recusa e insiste ate o limite de
 * voltas, e a conversa caia na profissional (bateria local de 2026-12-27).
 * O que ele quis dizer esta nos argumentos: vira a decisao em texto.
 */
function decisionInsteadOfTool(
  message: OllamaMessage,
  request: ModelRequest,
): OllamaMessage {
  const call = message.tool_calls?.[0]?.function;
  if (!call || request.tools.some((tool) => tool.name === call.name)) {
    return message;
  }
  const args = call.arguments ?? {};
  const messages = [args.messages, args.message, args.text, args.content]
    .flat()
    .filter((value): value is string => typeof value === "string");
  if (messages.length === 0 && !DECISION_ACTIONS.has(call.name)) return message;
  return {
    role: "assistant",
    content: JSON.stringify({ ...args, action: call.name, messages }),
  };
}

const DECISION_ACTIONS = new Set([
  "send_message",
  "handoff_human",
  "pause_ai",
  "do_nothing",
]);

function toOllamaMessages(request: ModelRequest): OllamaMessage[] {
  return [
    { role: "system", content: request.instructions },
    ...request.messages.map(({ role, content }) => ({ role, content })),
    ...request.turns.flatMap((turn): OllamaMessage[] => [
      {
        role: "assistant",
        content: turn.response.text,
        tool_calls: turn.response.toolCalls.map((call) => ({
          function: { name: call.name, arguments: call.args },
        })),
      },
      ...turn.toolResults.map((result) => ({
        role: "tool" as const,
        content: result.content,
        tool_name: result.toolName,
      })),
    ]),
  ];
}
