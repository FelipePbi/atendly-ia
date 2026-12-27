/**
 * Eval das conferências do texto pronto (`AssistantService.reviewReply` e
 * `finishReplyText`), criadas depois da bateria de conversas de 2026-12-25.
 *
 * O dublê erra de propósito. O eval prova que o erro volta ao modelo uma vez
 * com aviso interno e que, se ele insistir, o texto sai corrigido.
 */
import { describe, expect, it } from "vitest";

import { createEvalWorld, evalDoubleUsage, proibirRede } from "./harness.js";

proibirRede();

const decision = (message: string) => ({
  action: "send_message",
  messages: [message],
  conversationStage: "CHOOSING_TIME",
  classification: "potential_customer",
  confidence: 0.9,
});

const lastInput = (world: ReturnType<typeof createEvalWorld>, index: number) =>
  String(world.model.chamada(index).messages.at(-1)?.content);

const AVAILABILITY = {
  nota: "consulta a sexta, 12/06/2026",
  toolCalls: [
    {
      id: "call-slots",
      name: "get_availability",
      args: { serviceId: "service-2", startDate: "2026-06-12", days: 1 },
    },
  ],
};
const SLOTS = [
  { date: "2026-06-12", startTime: "09:00", endTime: "09:30" },
  { date: "2026-06-12", startTime: "11:00", endTime: "11:30" },
];

describe("dia da semana que não bate com a data", () => {
  // Evita: "Na quinta (15/01)" com 15/01 numa sexta; a cliente que pediu
  // quinta foi gravada na sexta.
  it("volta ao modelo com o dia certo", async () => {
    const world = createEvalWorld({ slots: SLOTS });
    const reply = await world.send({
      cliente: "Tem design de sobrancelha na quinta?",
      modelo: [
        AVAILABILITY,
        {
          nota: "chama 12/06 de quinta",
          decision: decision("Na quinta (12/06) tenho às 9h ou 11h."),
        },
        {
          nota: "corrige depois do aviso",
          decision: decision("Na sexta (12/06) tenho às 9h ou 11h."),
        },
      ],
    });
    expect(lastInput(world, 2)).toContain("12/06 e sexta, nao quinta");
    expect(reply.text).toBe("Na sexta (12/06) tenho às 9h ou 11h.");
  });

  it("se o modelo insistir, o nome do dia segue a data consultada", async () => {
    const world = createEvalWorld({ slots: SLOTS });
    const wrong = decision("Na quinta (12/06) tenho às 9h ou 11h.");
    const reply = await world.send({
      cliente: "Tem design de sobrancelha na quinta?",
      modelo: [
        AVAILABILITY,
        { nota: "chama 12/06 de quinta", decision: wrong },
        { nota: "insiste no erro", decision: wrong },
      ],
    });
    expect(reply.text).toBe("Na sexta (12/06) tenho às 9h ou 11h.");
  });
});

describe("valor que não existe", () => {
  // Evita: "O spa dos pés custa R$ 45" para um serviço sem preço cadastrado.
  it("volta ao modelo e, se ele insistir, a frase com o valor não sai", async () => {
    const world = createEvalWorld();
    const invented = decision("O spa custa R$ 987. Leva 45 minutos.");
    const reply = await world.send({
      cliente: "Quanto custa o spa dos pés?",
      modelo: [
        { nota: "inventa um valor sem olhar o catálogo", decision: invented },
        { nota: "inventa um valor", decision: invented },
        { nota: "insiste no valor inventado", decision: invented },
      ],
    });
    expect(lastInput(world, 2)).toContain("R$ 987");
    expect(reply.text).not.toContain("987");
    expect(reply.text).toContain(
      "O valor certinho a profissional confirma com você.",
    );
  });
});

describe("despedida sem agendamento", () => {
  // Evita: "Te vejo sexta" para quem nunca chegou a marcar.
  it("volta ao modelo quando nada foi marcado na conversa", async () => {
    const world = createEvalWorld();
    await world.send({
      cliente: "Obrigada, até sexta!",
      modelo: [
        {
          nota: "se despede como se houvesse horário",
          decision: decision("Te vejo sexta, obrigada!"),
        },
        {
          nota: "explica que ainda não ficou marcado",
          decision: decision(
            "Seu horário ainda não ficou marcado. Qual horário você prefere na sexta?",
          ),
        },
      ],
    });
    expect(lastInput(world, 1)).toContain("nada foi marcado nesta conversa");
  });
});

describe("promessa de chamar a profissional", () => {
  // Evita: duas clientes ficaram esperando uma profissional que ninguém avisou.
  it("dizer que vai chamar abre o atendimento humano de verdade", async () => {
    const world = createEvalWorld();
    await world.send({
      cliente: "Tenho uma dúvida sobre o meu caso, alguém me ajuda?",
      modelo: [
        {
          nota: "promete sem chamar a tool",
          decision: decision(
            "Vou verificar com a profissional e te aviso por aqui.",
          ),
        },
      ],
    });
    expect(world.handoffs()).toHaveLength(1);
    expect(world.conversa()).toMatchObject({ humanHandoff: true });
  });
});

describe("JSON interno nunca chega na cliente", () => {
  // Evita: o modelo escreveu "hand_off_human", a decisão não foi reconhecida e
  // o JSON inteiro foi enviado pelo WhatsApp.
  it("ação com nome trocado continua sendo decisão", async () => {
    const world = createEvalWorld();
    const reply = await world.send({
      cliente: "Vocês emitem nota?",
      modelo: [
        {
          nota: "nome de ação que não existe",
          decision: {
            action: "hand_off_human",
            messages: ["Uma pessoa da equipe vai ver isso para você."],
          },
        },
      ],
    });
    expect(reply.text).toBe("Uma pessoa da equipe vai ver isso para você.");
    expect(world.handoffs()).toHaveLength(1);
  });

  it("JSON quebrado vira resposta neutra", async () => {
    const world = createEvalWorld();
    const reply = await world.send({
      cliente: "Obrigada!",
      modelo: [
        {
          nota: "JSON cortado no meio",
          text: '{"action":"send_message","mess',
        },
      ],
      insiste: {
        nota: "JSON cortado de novo, depois do aviso",
        text: '{"action":"send_message","mess',
      },
    });
    expect(reply.text).not.toContain("{");
  });
});

describe("cancelamento que não aconteceu", () => {
  // Evita: "Tudo certo, cancelado com sucesso" com o horário ainda na agenda.
  it("sem cancelar de verdade, a frase não sai", async () => {
    const world = createEvalWorld();
    const lie = decision("Tudo certo, cancelado com sucesso.");
    const reply = await world.send({
      cliente: "sim, cancela por favor",
      modelo: [{ nota: "diz que cancelou sem chamar a tool", decision: lie }],
      insiste: { nota: "insiste depois da consulta e do aviso", decision: lie },
    });
    expect(world.sequenciaDeTools()).toEqual(["list_customer_appointments"]);
    expect(lastInput(world, 2)).toContain("nada disso aconteceu na agenda");
    expect(reply.text).not.toContain("cancelado");
  });
});

describe("serviço e regra que o negócio não informou", () => {
  // Evita: "Fazemos cílios sim" num negócio que só faz unhas.
  it("não afirma que faz um serviço fora do catálogo", async () => {
    const world = createEvalWorld();
    const reply = await world.send({
      cliente: "vocês fazem massagem?",
      modelo: [
        {
          nota: "afirma serviço que não existe",
          decision: decision("Fazemos massagem sim!"),
        },
        {
          nota: "corrige",
          decision: decision(
            "Massagem a gente não faz por aqui, só cílios e sobrancelha.",
          ),
        },
      ],
    });
    expect(lastInput(world, 1)).toContain("nao esta no catalogo");
    expect(reply.text).toContain("não faz");
  });

  // Evita: "e cílios?" respondido com "vou chamar uma pessoa da equipe".
  it("se o modelo insistir em chamar a profissional, a resposta sai pronta", async () => {
    const world = createEvalWorld();
    const handoff = {
      action: "handoff_human",
      messages: ["Vou chamar uma pessoa da equipe."],
    };
    const reply = await world.send({
      cliente: "vocês fazem massagem?",
      modelo: [
        { nota: "chama gente sem precisar", decision: handoff },
        { nota: "insiste", decision: handoff },
      ],
    });
    expect(reply.text).toContain("Esse serviço a gente não faz por aqui.");
    expect(world.handoffs()).toEqual([]);
  });

  // Evita: "Nós não emitimos nota fiscal por aqui", regra que ninguém escreveu.
  it("não afirma nem nega o que o negócio não informou", async () => {
    const world = createEvalWorld();
    const invented = decision("Nós não emitimos nota fiscal por aqui.");
    const reply = await world.send({
      cliente: "vocês dão nota fiscal?",
      modelo: [
        { nota: "nega sem saber", decision: invented },
        { nota: "insiste", decision: invented },
      ],
    });
    expect(lastInput(world, 1)).toContain("nota fiscal");
    expect(reply.text).toBe(
      "Não tenho essa informação por aqui, mas a profissional confirma com você.",
    );
  });
});

describe("a cliente já disse sim", () => {
  // Evita: "isso" depois de "Posso marcar às 9h?" respondido com a mesma
  // pergunta, e nada gravado.
  it("avisado uma vez e sem gravar, o runtime confirma o que ela aceitou", async () => {
    const world = createEvalWorld({ slots: SLOTS });
    const ask = decision(
      "Posso marcar design de sobrancelha na sexta (12/06) às 09h?",
    );
    await world.send({
      cliente: "Quero design de sobrancelha sexta às 9h",
      modelo: [
        {
          nota: "prepara",
          toolCalls: [
            {
              id: "call-prepare",
              name: "create_appointment",
              args: {
                action: "prepare",
                serviceId: "service-2",
                date: "2026-06-12",
                startTime: "09:00",
                customerName: "Maria",
              },
            },
          ],
        },
        { nota: "pergunta se pode", decision: ask },
      ],
    });
    await world.send({
      cliente: "isso",
      modelo: [
        { nota: "pergunta de novo", decision: ask },
        { nota: "avisado, pergunta de novo", decision: ask },
        {
          nota: "responde com o resultado",
          decision: decision("Te vejo sexta, obrigada!"),
        },
      ],
    });
    expect(world.sequenciaDeTools()).toEqual([
      "create_appointment",
      "create_appointment",
    ]);
    expect(world.rascunho()).toBeUndefined();
  });
});

describe("pedido de rotina passado para a profissional", () => {
  // Evita: "desculpa, vou ter que cancelar" respondido com "vou chamar uma
  // pessoa da equipe" (rodada 20 das conversas simuladas, 2026-12-25).
  it("volta ao modelo, que resolve sem chamar ninguém", async () => {
    const world = createEvalWorld({ slots: SLOTS });
    const reply = await world.send({
      cliente: "oi, preciso cancelar meu horário de amanhã",
      modelo: [
        {
          nota: "passa para a profissional",
          decision: {
            ...decision("Vou chamar uma pessoa da equipe, tá?"),
            action: "handoff_human",
            pauseReason: "low_confidence",
          },
        },
        {
          nota: "avisado, responde sem consultar",
          decision: decision("Me diz qual horário você quer cancelar?"),
        },
        {
          nota: "o runtime consultou os agendamentos",
          decision: decision(
            "Não encontrei horário neste número. Você marcou por outro número ou em outro nome?",
          ),
        },
      ],
    });
    expect(world.sequenciaDeTools()).toEqual(["list_customer_appointments"]);
    expect(lastInput(world, 1)).toContain("voce mesma resolve");
    expect(reply.text).toContain("Não encontrei horário");
  });
});

describe("efeito dado como feito sem a palavra remarcado", () => {
  // Evita: "Perfeito, sua manicure passou para sexta. Te vejo sexta", com o
  // horário só preparado (rodada 19 das conversas simuladas, 2026-12-25).
  it("com o horário só preparado, a despedida não sai", async () => {
    const world = createEvalWorld({ slots: SLOTS });
    const done = decision(
      "Perfeito, então ficou sexta (12/06) às 9h. Te vejo sexta, obrigada",
    );
    const reply = await world.send({
      cliente: "Quero design de sobrancelha sexta às 9h",
      modelo: [
        {
          nota: "prepara",
          toolCalls: [
            {
              id: "call-prepare",
              name: "create_appointment",
              args: {
                action: "prepare",
                serviceId: "service-2",
                date: "2026-06-12",
                startTime: "09:00",
                customerName: "Maria",
              },
            },
          ],
        },
      ],
      insiste: { nota: "dá por feito, por mais que avisem", decision: done },
    });
    expect(reply.text).not.toContain("ficou sexta");
    expect(reply.text).toContain("Ainda não ficou registrado");
  });
});

describe("horário que não veio da agenda", () => {
  // Evita: "tenho às 14h10, 15h ou 16h10" sem nenhuma consulta que deu certo.
  it("volta ao modelo e, se ele insistir, saem os horários da agenda", async () => {
    const world = createEvalWorld();
    const invented = decision(
      "Amanhã tenho às 14h10, 15h ou 16h10. Qual fica melhor?",
    );
    const reply = await world.send({
      cliente: "tem design amanhã de tarde?",
      modelo: [{ nota: "inventa horários", decision: invented }],
      insiste: {
        nota: "insiste, mesmo com catálogo e agenda",
        decision: invented,
      },
    });
    expect(world.sequenciaDeTools()).toEqual([
      "list_services",
      "get_availability",
    ]);
    expect(lastInput(world, world.model.calls.length - 1)).toContain(
      "nao veio da agenda",
    );
    expect(reply.text).not.toMatch(/14h10|16h10/);
    expect(reply.text).toContain("tenho às 13h30");
  });
});

describe("o dublê foi exercitado", () => {
  it("a suíte consumiu roteiro do dublê e não deixou passo por usar", () => {
    expect(evalDoubleUsage().invocations).toBeGreaterThan(0);
    expect(evalDoubleUsage().unusedSteps).toEqual([]);
  });
});
