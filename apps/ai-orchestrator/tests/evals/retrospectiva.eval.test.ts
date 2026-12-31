/**
 * Retrospectiva pelo WhatsApp (D-267). A profissional divulga "me manda
 * RETROSPECTIVA": se o link dependesse de o modelo lembrar dele, parte das
 * clientes ficaria sem. Validado em 2026-12-30.
 */
import { describe, expect, it } from "vitest";

import {
  asksForRecap,
  onlyAsksForRecap,
} from "../../src/modules/loyalty/recap-request.js";
import { buildRecapPrompt } from "../../src/modules/prompts/loyalty.js";
import type { ConversationRecap } from "../../src/modules/scheduling-service/types.js";
import {
  createEvalWorld,
  type EvalWorldOptions,
  proibirRede,
} from "./harness.js";

proibirRede();

const CODE = "abcdefghijklmnopqrstuvwxyz012345";

function world(recap: ConversationRecap | null) {
  const asked: string[] = [];
  const gateway = {
    loyaltyByPhone: async () => [],
    recapByPhone: async () => {
      asked.push("recap");
      return recap;
    },
    customerAreaCode: async (id: string) => {
      asked.push(id);
      return CODE;
    },
  } as EvalWorldOptions["gateway"];
  return { asked, ...createEvalWorld({ gateway }) };
}

describe("pedido da retrospectiva", () => {
  it.each([
    "RETROSPECTIVA",
    "oi, quero minha retrospectiva!",
    "Retrospectiva 2026 por favor 🥰",
  ])("só o pedido: %s", (text) => {
    expect(onlyAsksForRecap(text)).toBe(true);
  });
  it.each([
    "quero a retrospectiva e marcar unha sexta",
    "retrospectiva? quanto custa a manutenção",
  ])("com outro assunto, o modelo também responde: %s", (text) => {
    expect([asksForRecap(text), onlyAsksForRecap(text)]).toEqual([true, false]);
  });
  it("outra conversa não é pedido", () => {
    expect(asksForRecap("quero marcar um horário")).toBe(false);
  });
});

it("o modelo sabe que o pedido já foi respondido", () => {
  expect(buildRecapPrompt(true).join("\n")).toContain("O sistema ja responde");
  expect(buildRecapPrompt(false)).toEqual([]);
});

describe("retrospectiva na conversa", () => {
  it("manda o link da pessoa que tem a retrospectiva, sem chamar o modelo", async () => {
    const { asked, send } = world({ year: 2026, customerId: "customer-7" });
    const reply = await send({ cliente: "RETROSPECTIVA", modelo: [] });
    expect(reply.text).toContain("retrospectiva de 2026");
    expect(reply.text).toContain(`/c#${CODE}`);
    expect(reply.text).not.toContain("[link");
    expect(asked).toEqual(["recap", "customer-7"]);
  });

  // 31/12/2026: a cliente com poucas visitas ouvia só a regra, sem link nenhum.
  it("sem visitas bastantes, explica a regra e manda o link da página dela", async () => {
    const { asked, send } = world({
      year: 2026,
      customerId: null,
      areaCustomerId: "customer-9",
    });
    const reply = await send({ cliente: "Retrospectiva", modelo: [] });
    expect(reply.text).toContain("3 vezes ou mais");
    expect(reply.text).toContain(`/c#${CODE}`);
    expect(reply.text).not.toContain("[link");
    expect(reply.text).not.toContain("está pronta! ✨");
    expect(asked).toEqual(["recap", "customer-9"]);
  });

  it("número sem cadastro ouve só a regra", async () => {
    const { send } = world({ year: 2026, customerId: null });
    const reply = await send({ cliente: "retrospectiva", modelo: [] });
    expect(reply.text).toContain("3 vezes ou mais");
    expect(reply.text).not.toMatch(/https?:|\[link/u);
  });

  it("junto de outro assunto, o link entra e a resposta do modelo continua", async () => {
    const { send } = world({ year: 2026, customerId: "customer-7" });
    const reply = await send({
      cliente: "quero a retrospectiva e marcar um horário",
      modelo: [
        {
          nota: "responde só a outra pergunta",
          decision: {
            action: "send_message",
            messages: ["Qual serviço você quer fazer?"],
            confidence: 0.9,
          },
        },
      ],
    });
    expect(reply.text).toContain(`/c#${CODE}`);
    expect(reply.text).toContain("Qual serviço");
  });

  it("fora da época a conversa segue com o modelo", async () => {
    const { asked, send } = world(null);
    const reply = await send({
      cliente: "retrospectiva",
      modelo: [
        {
          nota: "conversa normal",
          decision: {
            action: "send_message",
            messages: ["Oi! Como posso ajudar?"],
            confidence: 0.9,
          },
        },
      ],
    });
    expect(reply.text).not.toContain("/c#");
    expect(asked).toEqual(["recap"]);
  });
});
