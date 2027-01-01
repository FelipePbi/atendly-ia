/**
 * Cliente que já vem ao negócio (D-281). Em 31/12/2026 uma cliente com 32
 * visitas, quase todas do mesmo serviço, mandou "Quero marcar meu primeiro
 * horário de 2027" e ouviu "Qual serviço você quer marcar?", sem aviso de que
 * já tinha horário na semana seguinte.
 */
import { describe, expect, it } from "vitest";

import {
  asksToBook,
  knownPerson,
  onlyAsksToBook,
} from "../../src/modules/assistant/known-customer.js";
import { buildCustomerHistoryPrompt } from "../../src/modules/prompts/customer-history.js";
import type { CustomerHistory } from "../../src/modules/scheduling-service/types.js";
import {
  createEvalWorld,
  type EvalModelStep,
  type EvalWorldOptions,
  proibirRede,
} from "./harness.js";

proibirRede();

const PEDIDO =
  "Oi, Camili Krauser Beauty! Quero marcar meu primeiro horário de 2027.";
const FOX = ["Manutenção Efeito Fox"];
const ARIANE: CustomerHistory = {
  customerId: "customer-7",
  name: "Ariane",
  last: { date: "2026-05-28", services: FOX },
  usual: FOX,
  next: null,
};
// Terça-feira, no relógio dos evals (04/06/2026).
const COM_HORARIO: CustomerHistory = {
  ...ARIANE,
  next: { date: "2026-06-09", startTime: "18:00", services: FOX },
};

const diz = (...messages: string[]): EvalModelStep => ({
  nota: "resposta do modelo",
  decision: { action: "send_message", messages, confidence: 0.9 },
});
const PERGUNTA = diz(
  "Oi! Tudo bem?",
  "Que legal começar o ano com um horário 😊 Qual serviço você quer marcar?",
);

function world(history: CustomerHistory[] | Error) {
  return createEvalWorld({
    gateway: {
      customerHistoryByPhone: async () => {
        if (history instanceof Error) throw history;
        return history;
      },
    } as EvalWorldOptions["gateway"],
  });
}

describe("pedido de horário sem dizer o serviço", () => {
  it("o modelo que pergunta o serviço é avisado e corrige", async () => {
    const reply = await world([ARIANE]).send({
      cliente: PEDIDO,
      modelo: [
        PERGUNTA,
        diz("Oi! Tudo bem?", "Seria pra manutenção Efeito Fox, certo?"),
      ],
    });
    expect(reply.text).toContain("Seria pra manutenção Efeito Fox, certo?");
    expect(reply.text).not.toContain("Qual serviço");
  });

  it("o modelo que insiste não chega à cliente", async () => {
    const reply = await world([ARIANE]).send({
      cliente: PEDIDO,
      modelo: [],
      insiste: PERGUNTA,
    });
    expect(reply.text).toContain("Oi! Tudo bem?");
    expect(reply.text).toContain("Seria pra manutenção Efeito Fox, certo?");
    expect(reply.text).not.toContain("Qual serviço");
  });

  it("com horário marcado, avisa antes de marcar outro", async () => {
    const reply = await world([COM_HORARIO]).send({
      cliente: PEDIDO,
      modelo: [],
      insiste: PERGUNTA,
    });
    expect(reply.text).toContain(
      "Você já tem manutenção Efeito Fox na terça (09/06), às 18h. Quer manter esse ou marcar mais um?",
    );
    expect(reply.text).not.toContain("Qual serviço");
  });

  it("já avisada do horário, ela marca mais um sem ouvir de novo", async () => {
    const { send } = world([COM_HORARIO]);
    await send({ cliente: PEDIDO, modelo: [], insiste: PERGUNTA });
    const reply = await send({
      cliente: "quero marcar mais um",
      modelo: [
        diz(
          "Seria pra manutenção Efeito Fox, certo? Qual dia fica melhor pra você?",
        ),
      ],
    });
    expect(reply.text).not.toContain("Você já tem");
    expect(reply.text).toContain("Seria pra manutenção Efeito Fox");
  });

  it("cliente nova continua sendo perguntada", async () => {
    const reply = await world([]).send({ cliente: PEDIDO, modelo: [PERGUNTA] });
    expect(reply.text).toContain("Qual serviço você quer marcar?");
  });

  it("sem conseguir ler o histórico, a conversa segue", async () => {
    const reply = await world(new Error("fora do ar")).send({
      cliente: PEDIDO,
      modelo: [PERGUNTA],
    });
    expect(reply.text).toContain("Qual serviço você quer marcar?");
  });

  it("duas pessoas com histórico no número: nenhuma é suposta", async () => {
    const outra = { ...ARIANE, customerId: "customer-8", name: "Bia" };
    const reply = await world([ARIANE, outra]).send({
      cliente: PEDIDO,
      modelo: [diz("Oi! Tudo bem?", "É pra Ariane ou pra Bia?")],
    });
    expect(reply.text).toContain("Ariane ou pra Bia");
    expect(knownPerson([ARIANE, outra])).toBeNull();
  });
});

describe("o que conta como pedido de horário", () => {
  it.each(["quero marcar", "tem horário sexta?", "Oi, agenda pra mim?"])(
    "pedido: %s",
    (text) => expect(asksToBook(text)).toBe(true),
  );
  it.each([
    "quero marcar outro serviço",
    "quero marcar pra minha filha",
    "preciso remarcar",
    "quais serviços você tem pra marcar?",
  ])("fora: %s", (text) => expect(asksToBook(text)).toBe(false));
  it("palavra que pode ser serviço impede a troca do texto", () => {
    expect(onlyAsksToBook("quero marcar unha", "Camili")).toBe(false);
    expect(onlyAsksToBook(PEDIDO, "Camili Krauser Beauty")).toBe(true);
  });
});

describe("seção do histórico no prompt", () => {
  it("traz o costume, o próximo horário e a regra", () => {
    const prompt = buildCustomerHistoryPrompt([COM_HORARIO]).join("\n");
    expect(prompt).toContain("costuma fazer manutenção Efeito Fox");
    expect(prompt).toContain("na terça (09/06), às 18h");
    expect(prompt).toContain("nunca pergunte qual servico");
  });
  it("sem costume, vale a última visita; sem nada, não há seção", () => {
    expect(
      buildCustomerHistoryPrompt([{ ...ARIANE, usual: null }]).join("\n"),
    ).toContain("na ultima visita fez manutenção Efeito Fox");
    expect(
      buildCustomerHistoryPrompt([{ ...ARIANE, last: null, usual: null }]),
    ).toEqual([]);
  });
});
