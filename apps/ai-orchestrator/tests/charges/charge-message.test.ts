import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "../../src/generated/prisma/client.js";
import { ChargeMessageService } from "../../src/modules/charges/ChargeMessageService.js";
import {
  buildChargePrompt,
  recentChargeText,
} from "../../src/modules/prompts/charge.js";

/** Mensagem de cobrança (D-244): a profissional manda, a IA entrega e conduz. */

const TEXT = "Oi, Ana! Passando pra lembrar do valor de R$ 80,00 do dia 21/12.";

function harness(
  options: {
    channelStatus?: string;
    fail?: boolean;
    loggedIn?: boolean;
    replyAllowList?: string;
    sandbox?: boolean;
  } = {},
) {
  const messages: Array<Record<string, unknown>> = [];
  const prisma = {
    channelConnection: {
      findUnique: async () => ({
        id: "channel-a",
        externalInstanceId: "instance-a",
        status: options.channelStatus ?? "ACTIVE",
      }),
    },
    aiTenantConfig: {
      findUnique: async () => ({
        sandboxEnabled: options.sandbox ?? false,
        sandboxExceptionPhones: [],
        sandboxUpdatedAt: null,
      }),
    },
    contact: { findFirst: async () => null, findMany: async () => [] },
    conversation: {
      findMany: async () => [],
      upsert: async () => ({ id: "conversation-a" }),
    },
    message: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        messages.push({
          id: `message-${messages.length + 1}`,
          createdAt: new Date(),
          ...data,
        });
        return messages.at(-1);
      },
      findMany: async (args: {
        where: { correlationId: { startsWith: string } };
      }) =>
        messages.filter((row) =>
          String(row.correlationId).startsWith(
            args.where.correlationId.startsWith,
          ),
        ),
    },
  } as unknown as PrismaClient;
  const sendText = vi.fn(async (_: { text: string; to: string }) => {
    if (options.fail) throw new Error("fora do ar");
    return { messageId: "wa-1", provider: "evolution-go" as const, raw: {} };
  });
  const service = new ChargeMessageService(prisma, {
    channels: { resolveChannelCredential: () => "credential" },
    outbox: {
      markSent: async (input: { messageRecordId: string; rawPayload: unknown }) => {
        const row = messages.find((item) => item.id === input.messageRecordId);
        Object.assign(row ?? {}, {
          deliveryState: "SENT",
          rawPayload: input.rawPayload,
        });
      },
      markUndelivered: async (input: { messageRecordId: string; state: string }) => {
        const row = messages.find((item) => item.id === input.messageRecordId);
        Object.assign(row ?? {}, { deliveryState: input.state });
      },
    } as never,
    providerFactory: ((args: { sandbox?: { intercept(i: unknown): Promise<unknown> } }) => ({
      isLoggedIn: async () => options.loggedIn ?? true,
      sendPresence: async () => undefined,
      sendText: async (input: { text: string; to: string }) =>
        (await args.sandbox?.intercept(input)) ?? sendText(input),
    })) as never,
    replyAllowList: options.replyAllowList ?? "",
    sleep: async () => undefined,
  });
  const send = (sequence = 0, phone = "(11) 99999-0000") =>
    service.remind({
      tenantId: "tenant-a",
      chargeId: "charge-a",
      sequence,
      customerName: "Ana Paula",
      phone,
      text: TEXT,
    });
  return { messages, send, sendText };
}

describe("envio da cobrança", () => {
  it("sai numa mensagem só, com o texto que a profissional viu", async () => {
    const world = harness();
    expect(await world.send()).toEqual({
      conversationId: "conversation-a",
      outcome: "SENT",
    });
    expect(world.sendText).toHaveBeenCalledTimes(1);
    expect(world.sendText.mock.calls[0]?.[0]).toMatchObject({
      text: TEXT,
      to: "5511999990000",
    });
    expect(world.messages).toMatchObject([
      { body: TEXT, correlationId: "charge:charge-a:0", source: "AI" },
    ]);
  });

  it("a mesma tentativa duas vezes manda uma vez; a próxima manda de novo", async () => {
    const world = harness();
    await world.send();
    expect((await world.send()).outcome).toBe("SENT");
    expect(world.sendText).toHaveBeenCalledTimes(1);
    await world.send(1);
    expect(world.sendText).toHaveBeenCalledTimes(2);
  });

  it("com o sandbox ligado nada sai, e a resposta diz que ficou retida", async () => {
    const options = { sandbox: true };
    const world = harness(options);
    expect((await world.send()).outcome).toBe("HELD");
    expect(world.sendText).not.toHaveBeenCalled();
    // Desligado o sandbox, a mesma cobrança pode sair.
    options.sandbox = false;
    expect((await world.send()).outcome).toBe("SENT");
    expect(world.sendText).toHaveBeenCalledTimes(1);
  });

  it("número fora da lista de teste não recebe nem ganha conversa", async () => {
    const world = harness({ replyAllowList: "5511888880000" });
    expect(await world.send()).toEqual({
      conversationId: null,
      outcome: "NOT_ALLOWED",
    });
    expect(world.messages).toEqual([]);
  });

  it("WhatsApp fora recusa sem gravar nada", async () => {
    for (const options of [{ loggedIn: false }, { channelStatus: "DISCONNECTED" }]) {
      const world = harness(options);
      await expect(world.send()).rejects.toMatchObject({
        code: "CHANNEL_NOT_CONNECTED",
      });
      expect(world.messages).toEqual([]);
    }
  });

  it("falha de entrega fica dita, e telefone curto recusa", async () => {
    const world = harness({ fail: true });
    expect((await world.send()).outcome).toBe("FAILED");
    await expect(world.send(1, "1234")).rejects.toMatchObject({
      code: "CHARGE_INVALID_PHONE",
    });
  });
});

describe("a cobrança no contexto da conversa", () => {
  const now = new Date("2026-12-27T12:00:00.000Z");
  const row = (correlationId: string | null, daysAgo: number, body = TEXT) => ({
    body,
    correlationId,
    createdAt: new Date(now.getTime() - daysAgo * 86_400_000),
  });

  it("usa a mais recente, e só por 14 dias", () => {
    expect(
      recentChargeText(
        [row("charge:a:1", 1, "nova"), row("charge:a:0", 5, "velha"), row(null, 0)],
        now,
      ),
    ).toBe("nova");
    expect(recentChargeText([row("charge:a:0", 15)], now)).toBeNull();
    expect(recentChargeText([row("ownerq:x", 1)], now)).toBeNull();
  });

  it("proíbe confirmar pagamento e leva promessa à profissional", () => {
    const prompt = buildChargePrompt(TEXT).join("\n");
    expect(prompt).toContain(TEXT);
    expect(prompt).toContain("Nunca diga que o pagamento foi recebido");
    expect(prompt).toContain("ask_owner");
    expect(buildChargePrompt(null)).toEqual([]);
  });
});
