/**
 * Fidelidade na conversa completa (D-247), pelo runtime de verdade e com o
 * modelo roteirizado. Os casos vieram da simulação de 2026-12-29 com o modelo
 * local: ele dizia que registrou a saída sem registrar, e a trava de fatos
 * trocava a resposta dos selos por "não tenho essa informação".
 */
import { describe, expect, it } from "vitest";

import type { ConversationLoyalty } from "../../src/modules/scheduling-service/types.js";
import {
  createEvalWorld,
  evalDoubleUsage,
  type EvalWorldOptions,
  proibirRede,
} from "./harness.js";

proibirRede();

const CODE = "abcdefghijklmnopqrstuvwxyz012345";
const card: ConversationLoyalty = {
  customerId: "customer-1",
  customerName: "Maria",
  participates: true,
  card: {
    stamps: 2,
    stampsRequired: 4,
    visitsLeft: 2,
    rewardName: "Hidratação",
    expiresOn: "2027-12-20",
    expiringSoon: false,
  },
  rewards: [],
};
const says = (...messages: string[]) => ({
  action: "send_message",
  messages,
  confidence: 0.9,
});

function world(cards: ConversationLoyalty[]) {
  const left: Array<[string, boolean]> = [];
  const gateway = {
    loyaltyByPhone: async () => cards,
    customerAreaCode: async () => CODE,
    setLoyaltyParticipation: async (id: string, participates: boolean) => {
      left.push([id, participates]);
    },
  } as EvalWorldOptions["gateway"];
  return { left, ...createEvalWorld({ gateway }) };
}

describe("fidelidade na conversa", () => {
  it("responde dos selos sem a trava trocar por falta de informação", async () => {
    const { send } = world([card]);
    const reply = await send({
      cliente: "oi, quantos selos eu tenho no cartão fidelidade?",
      modelo: [
        {
          nota: "responde com o cartão que está no prompt",
          decision: says("Oi, Maria! Você tem 2 de 4 selos."),
        },
      ],
    });
    expect(reply.text).toContain("2 de 4 selos");
  });

  it("troca a marca pelo link, e a marca nunca chega à cliente", async () => {
    const { send } = world([card]);
    const reply = await send({
      cliente: "me manda o link do meu cartão?",
      modelo: [
        {
          nota: "escreve a marca no lugar do link",
          decision: says("Claro! Aqui está: [link do cartao]."),
        },
      ],
    });
    expect(reply.text).toMatch(new RegExp(`/c#${CODE}$`, "u"));
    expect(reply.text).not.toContain("[link");
  });

  it("o botão de sair registra antes de a IA responder, mesmo que ela não chame nada", async () => {
    const { left, send } = world([card]);
    const reply = await send({
      cliente:
        "Oi, Studio Bella! Não quero mais participar do cartão fidelidade.",
      modelo: [
        {
          nota: "só escreve a confirmação",
          decision: says("Pronto, você saiu. Seus selos ficam guardados."),
        },
      ],
    });
    expect(left).toEqual([["customer-1", false]]);
    expect(reply.text).toContain("você saiu");
  });

  it("não tira do cartão quem só desistiu do horário", async () => {
    const { left, send } = world([card]);
    await send({
      cliente: "não quero mais esse horário não",
      modelo: [
        {
          nota: "acolhe a desistência",
          decision: says("Sem problema! Quer ver outro dia?"),
        },
      ],
    });
    expect(left).toEqual([]);
  });

  it("o dublê foi usado e nenhum roteiro sobrou", () => {
    const usage = evalDoubleUsage();
    expect(usage.invocations).toBeGreaterThan(0);
    expect(usage.unusedSteps).toEqual([]);
  });
});
