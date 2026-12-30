/**
 * Indique e ganhe na conversa completa (D-249), pelo runtime de verdade e com o
 * modelo roteirizado: quem registra é o código, e o convite sai como link.
 */
import { describe, expect, it } from "vitest";

import type {
  ConversationReferral,
  ReferralRegistration,
} from "../../src/modules/scheduling-service/types.js";
import {
  createEvalWorld,
  type EvalWorldOptions,
  proibirRede,
} from "./harness.js";

proibirRede();

const base: ConversationReferral = {
  friendOffer: "Desconto de R$ 20",
  friendKind: "DISCOUNT",
  referrerOffer: "Desconto de R$ 20",
  status: "ELIGIBLE",
  inviterId: null,
  reward: null,
};
const says = (...messages: string[]) => ({
  action: "send_message",
  messages,
  confidence: 0.9,
});

function world(state: Partial<ConversationReferral> = {}) {
  const registered: ReferralRegistration[] = [];
  let referral = { ...base, ...state };
  const gateway = {
    referralByPhone: async () => referral,
    registerReferral: async (input: ReferralRegistration) => {
      registered.push(input);
      const known = ["K7M2P9QX4T", "MARIA4821"].includes(input.code ?? "");
      if (input.code && !known) return { registered: false, referral };
      referral = { ...referral, status: input.code ? "CONFIRMED" : "PENDING" };
      return { registered: true, referral };
    },
    referralInviteCodes: async () => ({
      code: "K7M2P9QX4T",
      shareCode: "ANA1234",
    }),
  } as EvalWorldOptions["gateway"];
  return { registered, ...createEvalWorld({ gateway }) };
}

describe("indicação na conversa", () => {
  it("o convite registra antes do modelo, e a oferta chega à cliente", async () => {
    const { registered, send } = world();
    const reply = await send({
      cliente:
        "Oi! Ganhei um presente e quero marcar um horário. Presente: K7M2P9QX4T",
      modelo: [
        {
          nota: "dá as boas-vindas com a oferta do prompt",
          decision: says(
            "Que bom ter você aqui! Pelo convite, você ganha R$ 20 de desconto na primeira visita. Qual serviço você quer fazer?",
          ),
        },
      ],
    });
    expect(registered).toMatchObject([{ code: "K7M2P9QX4T" }]);
    expect(reply.text).toContain("R$ 20");
  });

  // O modelo local respondia "o convite já está registrado" e não dizia o que
  // ela ganha (simulação de 2026-12-29).
  it("se o modelo esquece a oferta, ela entra antes da pergunta, uma vez só", async () => {
    const { send } = world();
    const forgot = says("Oi! O convite já está registrado.", "Qual serviço você quer fazer?");
    const first = await send({
      cliente: "Oi! Ganhei um presente e quero marcar um horário. Presente: K7M2P9QX4T",
      modelo: [{ nota: "esquece a oferta", decision: forgot }],
    });
    expect(first.text).toMatch(
      /você ganha já na primeira visita: Desconto de R\$ 20\.?\s+Qual serviço/u,
    );
    const second = await send({
      cliente: "extensão de cílios",
      modelo: [{ nota: "segue", decision: says("Qual dia fica melhor para você?") }],
    });
    expect(second.text).not.toContain("Pela indicação");
  });

  it("'a Maria me indicou' é anotado mesmo se o modelo não chamar nada", async () => {
    const { registered, send } = world();
    await send({
      cliente: "oi, a Maria me indicou vocês, quero marcar",
      modelo: [
        {
          nota: "só responde",
          decision: says("Anotei a indicação! Qual serviço você quer fazer?"),
        },
      ],
    });
    expect(registered).toMatchObject([{ referredBy: "Maria" }]);
  });

  // Pedido do usuário em 2026-12-29: a IA precisa perguntar o código, e o nome
  // sozinho continua valendo.
  it("só o nome: a pergunta do código sai mesmo se o modelo esquecer", async () => {
    const { registered, send } = world();
    const first = await send({
      cliente: "oi, a Maria me indicou",
      modelo: [
        { nota: "esquece do código", decision: says("Que legal!", "Qual serviço você quer fazer?") },
      ],
    });
    expect(first.text).toMatch(/Você tem o código de quem te indicou\?[\s\S]*Qual serviço/u);
    const second = await send({
      cliente: "tenho sim, é maria 4821",
      modelo: [
        { nota: "não diz o que ela ganha", decision: says("Perfeito!", "Qual serviço você quer fazer?") },
      ],
    });
    expect(registered).toMatchObject([{ referredBy: "Maria" }, { code: "MARIA4821" }]);
    expect(second.text).toContain("Desconto de R$ 20");
  });

  it("veio por uma amiga sem dizer quem: pede o código ou o nome", async () => {
    const { registered, send } = world();
    const reply = await send({
      cliente: "oi, uma amiga me indicou",
      modelo: [{ nota: "não pergunta", decision: says("Que bom!", "Qual serviço você quer?") }],
    });
    expect(registered).toEqual([]);
    expect(reply.text).toMatch(/código de quem te indicou\? Se não tiver, me diz só o nome/u);
  });

  it("código que não existe: diz isso, e não confirma nada", async () => {
    const { send } = world();
    const reply = await send({
      cliente: "meu código é JOANA9999",
      modelo: [{ nota: "ignora o código", decision: says("Oi!", "Como posso ajudar?") }],
    });
    expect(reply.text).toContain("Não encontrei esse código");
    expect(reply.text).not.toContain("R$ 20");
  });

  it("quem já tem indicação não registra outra", async () => {
    const { registered, send } = world({ status: "NONE" });
    await send({
      cliente: "a Maria me indicou",
      modelo: [{ nota: "responde", decision: says("Que legal! Como posso ajudar?") }],
    });
    expect(registered).toEqual([]);
  });

  it("a cliente pede o convite e recebe o link, nunca a marca", async () => {
    const { send } = world({ status: "NONE", inviterId: "customer-1" });
    const reply = await send({
      cliente: "quero indicar uma amiga, como faz?",
      modelo: [
        {
          nota: "explica e escreve a marca",
          decision: says(
            "Manda este convite para ela: [link de indicacao]",
          ),
        },
      ],
    });
    expect(reply.text).toMatch(/\/i\/K7M2P9QX4T \(ou ela diz o código ANA1234\)/u);
    expect(reply.text).not.toContain("[link");
  });
});
