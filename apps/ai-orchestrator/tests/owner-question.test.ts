/**
 * Pergunta da IA à profissional (D-237, pedido de 2026-12-27): a cliente pede
 * algo fora do padrão, e um Sim ou um Não dela sai pela IA.
 */
import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "../src/generated/prisma/client.js";
import {
  alignDecisionToHandoff,
} from "../src/modules/assistant/assistant.service.js";
import {
  loadOwnerQuestions,
  OwnerQuestionService,
} from "../src/modules/owner-question/OwnerQuestionService.js";
import { buildOwnerQuestionPrompt } from "../src/modules/prompts/owner-question.js";
import type { SchedulingGateway } from "../src/modules/scheduling-service/client.js";
import { DEFAULT_BUSINESS_CONTEXT } from "../src/modules/tenant-config/business-context.js";
import { AssistantToolRegistry } from "../src/modules/tools/assistant-tools.js";

const MONDAY = "2031-01-06";
const ARGS = {
  topic: "OUTSIDE_HOURS",
  question: "Atende depois do horário no dia 06/01, às 20h?",
  date: MONDAY,
  time: "20:00",
  replyIfYes: "Consigo às 20h, sim! Posso marcar?",
  replyIfNo: "Depois das 18h não consigo.",
};

function ask(
  args: Record<string, unknown>,
  pending: Record<string, unknown> | null = null,
  said = "consegue às 20h?",
) {
  const updateMany = vi.fn(async () => ({ count: 1 }));
  const create = vi.fn(async (_: { data: Record<string, unknown> }) => ({ id: "q1" }));
  const prisma = {
    aiToolCall: {
      create: async () => ({ id: "call" }),
      update: async () => ({}),
    },
    message: { findMany: async () => [{ body: said }] },
    ownerQuestion: { create, findFirst: async () => pending, updateMany },
  } as unknown as PrismaClient;
  const agenda = {
    getWeeklyHours: async () => [
      { dayOfWeek: 1, startTime: "09:00", endTime: "18:00" },
    ],
  } as unknown as SchedulingGateway;
  const result = new AssistantToolRegistry(prisma, agenda).execute(
    { id: "call-1", name: "ask_owner", args },
    {
      tenantId: "tenant-1",
      channelId: "channel-1",
      conversationId: "conversation-1",
      phone: "5511999990000",
      businessContext: DEFAULT_BUSINESS_CONTEXT,
      aiRunId: "run-1",
      messageText: said,
      requestId: "request-1",
      userId: "system",
    } as never,
  );
  return { create, result, updateMany };
}

describe("ask_owner", () => {
  it("grava a pergunta com as duas respostas prontas", async () => {
    const { create, result } = ask(ARGS);
    expect(await result).toMatchObject({ ok: true, data: { asked: true } });
    expect(create.mock.calls[0][0].data).toMatchObject({
      conversationId: "conversation-1",
      requestedDate: MONDAY,
      requestedTime: "20:00",
      replyNo: ARGS.replyIfNo,
      replyYes: ARGS.replyIfYes,
      topic: "OUTSIDE_HOURS",
    });
  });

  it("hora dentro do expediente não é exceção, e dia passado não vira pergunta", async () => {
    const inside = ask({ ...ARGS, time: "10:00" }, null, "às 10h");
    expect(await inside.result).toMatchObject({ ok: false });
    expect(inside.create).not.toHaveBeenCalled();
    vi.useFakeTimers({ now: new Date("2026-06-10T15:00:00.000Z"), toFake: ["Date"] });
    const past = ask({ ...ARGS, date: "2026-06-01" });
    expect(await past.result).toMatchObject({ ok: false });
    vi.useRealTimers();
    expect(past.create).not.toHaveBeenCalled();
  });

  it("a mesma pergunta em aberto não se repete", async () => {
    const again = ask(ARGS, {
      id: "q0",
      requestedDate: MONDAY,
      requestedTime: "20:00",
    });
    expect(await again.result).toMatchObject({
      ok: true,
      data: { alreadyAsked: true },
    });
    expect(again.create).not.toHaveBeenCalled();
    expect(again.updateMany).not.toHaveBeenCalled();
  });

  it("outra hora antes da resposta troca a pergunta em aberto", async () => {
    const changed = ask(ARGS, {
      id: "q0",
      requestedDate: MONDAY,
      requestedTime: "21:00",
    });
    expect(await changed.result).toMatchObject({ ok: true });
    expect(changed.create).not.toHaveBeenCalled();
    expect(changed.updateMany).toHaveBeenCalledTimes(1);
  });

  it("hora que ninguém falou não vai para a profissional", async () => {
    const invented = ask(ARGS, null, "só tenho domingo livre, dia 20/01");
    expect(await invented.result).toMatchObject({
      ok: false,
      error: { code: "TIME_NOT_SAID" },
    });
    expect(invented.create).not.toHaveBeenCalled();
  });
});

describe("a conversa não para", () => {
  const decision = {
    action: "send_message",
    messages: ["Vou confirmar com a profissional e já te falo."],
  } as unknown as Parameters<typeof alignDecisionToHandoff>[0];

  it("quem perguntou diz a verdade ao prometer confirmar", () => {
    expect(alignDecisionToHandoff(decision, null, true)).toEqual(decision);
  });

  it("sem pergunta e sem handoff, a promessa continua virando handoff", () => {
    expect(alignDecisionToHandoff(decision, null).action).toBe("handoff_human");
  });
});

function delivery(options: { loggedIn?: boolean; status?: string } = {}) {
  const question = {
    id: "q1",
    channelId: "channel-1",
    conversationId: "conversation-1",
    status: options.status ?? "PENDING",
    replyNo: ARGS.replyIfNo,
    replyYes: ARGS.replyIfYes,
  };
  const sent: Array<{ text: string; to: string }> = [];
  const messages: Array<Record<string, unknown>> = [];
  const updateMany = vi.fn(
    async ({ data }: { data: Record<string, unknown> }) => {
      if (question.status !== "PENDING") return { count: 0 };
      Object.assign(question, data);
      return { count: 1 };
    },
  );
  const markSent = vi.fn(async () => undefined);
  const service = new OwnerQuestionService(
    {
      aiTenantConfig: { findUnique: async () => null },
      channelConnection: {
        findFirst: async () => ({
          externalInstanceId: "instance-1",
          status: "ACTIVE",
        }),
      },
      conversation: {
        findFirst: async () => ({
          externalContactId: "5511999990000",
          id: "conversation-1",
        }),
      },
      message: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          messages.push(data);
          return { id: "message-1" };
        },
      },
      ownerQuestion: { findFirst: async () => ({ ...question }), updateMany },
    } as never,
    {
      channels: { resolveChannelCredential: () => "credencial" },
      outbox: { markSent, markUndelivered: vi.fn() },
      providerFactory: () =>
        ({
          isLoggedIn: async () => options.loggedIn ?? true,
          sendText: async (input: { text: string; to: string }) => {
            sent.push(input);
            return { providerMessageId: "wamid", raw: {} };
          },
        }) as never,
      sleep: async () => undefined,
    },
  );
  const answer = () =>
    service.answer({
      answer: "YES",
      answeredBy: "user-1",
      grant: { date: MONDAY, id: "grant-1", time: "20:00" },
      id: "q1",
      tenantId: "tenant-1",
      text: "Consigo às 20h. Posso marcar?",
    });
  return { answer, markSent, messages, question, sent, updateMany };
}

describe("a resposta da profissional", () => {
  it("sai para a cliente com o texto que ela viu, e guarda o horário liberado", async () => {
    const world = delivery();
    expect(await world.answer()).toMatchObject({ delivered: true });
    expect(world.sent.map((item) => item.text).join(" ")).toBe(
      "Consigo às 20h. Posso marcar?",
    );
    expect(world.question).toMatchObject({
      answer: "YES",
      bookingGrantId: "grant-1",
      grantedDate: MONDAY,
      grantedTime: "20:00",
      status: "ANSWERED",
    });
    expect(world.messages[0]).toMatchObject({ source: "AI", role: "assistant" });
    expect(world.markSent).toHaveBeenCalledTimes(1);
  });

  it("um segundo toque não manda outra mensagem", async () => {
    const world = delivery();
    await world.answer();
    await expect(world.answer()).rejects.toMatchObject({
      code: "OWNER_QUESTION_ALREADY_ANSWERED",
    });
    expect(world.messages).toHaveLength(1);
  });

  it("sem WhatsApp, a pergunta continua esperando", async () => {
    const world = delivery({ loggedIn: false });
    await expect(world.answer()).rejects.toMatchObject({
      code: "CHANNEL_NOT_CONNECTED",
    });
    expect(world.updateMany).not.toHaveBeenCalled();
    expect(world.sent).toEqual([]);
  });
});

describe("o que a conversa sabe depois", () => {
  it("leva a resposta e o horário liberado ao contexto", async () => {
    const loaded = await loadOwnerQuestions(
      {
        ownerQuestion: {
          findMany: async () => [
            {
              answer: "YES",
              answerText: "Consigo às 20h. Posso marcar?",
              bookingGrantId: "grant-1",
              grantedDate: MONDAY,
              grantedTime: "20:00",
              question: ARGS.question,
            },
          ],
        },
      } as never,
      "tenant-1",
      "conversation-1",
    );
    expect(loaded.bookingGrantId).toBe("grant-1");
    const prompt = buildOwnerQuestionPrompt(loaded.questions).join("\n");
    expect(prompt).toContain("SIM");
    expect(prompt).toContain(`${MONDAY} as 20:00`);
  });

  it("sem pergunta, nada entra no prompt", () => {
    expect(buildOwnerQuestionPrompt([])).toEqual([]);
  });
});
