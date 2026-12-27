/**
 * Pedido fora do padrão e resposta ao lembrete (D-237 e D-238, 2026-12-27).
 *
 * O que estes casos provam é o texto que chega à cliente: "vou confirmar" sai
 * quando a pergunta foi mesmo feita, a conversa não vira atendimento humano, e
 * "confirmado!" sai quando a presença foi mesmo registrada.
 */
import { describe, expect, it } from "vitest";

import type { SchedulingAppointment } from "../../src/modules/scheduling-service/types.js";
import { createEvalWorld, proibirRede } from "./harness.js";

proibirRede();

const say = (text: string) => ({
  decision: {
    action: "send_message" as const,
    messages: [text],
    conversationStage: "GENERAL_CONVERSATION" as const,
    classification: "existing_customer" as const,
    confidence: 0.9,
  },
});

describe("pedido que só a profissional decide", () => {
  for (const [cliente, topic] of [
    ["voce faz fiado?", "PAYMENT"],
    ["atende no feriado?", "HOLIDAY"],
    ["consegue abrir uma exceção depois do horário?", "OUTSIDE_HOURS"],
  ] as const) {
    it(`"${cliente}" vira pergunta, e a conversa segue com a IA`, async () => {
      const world = createEvalWorld();
      const reply = await world.send({
        cliente,
        modelo: [
          {
            nota: "pergunta à profissional",
            toolCalls: [
              {
                id: "call-ask",
                name: "ask_owner",
                args: {
                  topic,
                  question: "Pode abrir essa exceção?",
                  replyIfYes: "Pode sim!",
                  replyIfNo: "Dessa vez não consigo.",
                },
              },
            ],
          },
          { nota: "avisa a cliente", ...say("Vou confirmar e já te falo.") },
        ],
      });
      expect(reply.text).toBe("Vou confirmar e já te falo.");
      expect(world.ownerQuestions).toMatchObject([
        { replyNo: "Dessa vez não consigo.", replyYes: "Pode sim!", topic },
      ]);
      expect(world.handoffs()).toEqual([]);
      expect(world.conversa()).toMatchObject({ humanHandoff: false });
    });
  }
});

describe("exceção não para a conversa", () => {
  it("o modelo tenta passar a conversa, e a trava manda perguntar", async () => {
    const world = createEvalWorld();
    const reply = await world.send({
      cliente: "oi! consegue me atender domingo? só tenho domingo livre",
      modelo: [
        {
          nota: "tenta parar a conversa",
          toolCalls: [
            {
              id: "call-handoff",
              name: "request_human_handoff",
              args: {
                reason: "manual_handoff",
                summary: "Só pode domingo; possível exceção em dia fechado.",
              },
            },
          ],
        },
        {
          nota: "pergunta à profissional",
          toolCalls: [
            {
              id: "call-ask",
              name: "ask_owner",
              args: {
                topic: "OUTSIDE_HOURS",
                question: "Atende num domingo?",
                replyIfYes: "Consigo no domingo, sim!",
                replyIfNo: "No domingo não atendo.",
              },
            },
          ],
        },
        { nota: "avisa", ...say("Vou confirmar e já te falo.") },
      ],
    });
    expect(world.execucoes()).toMatchObject([
      { code: "ASK_OWNER_INSTEAD", ok: false },
      { name: "ask_owner", ok: true },
    ]);
    expect(world.handoffs()).toEqual([]);
    expect(reply.text).toBe("Vou confirmar e já te falo.");
  });
});

describe("resposta ao lembrete", () => {
  it("presença registrada deixa a IA dizer que está confirmado", async () => {
    const appointment = {
      id: "appointment-1",
      title: null,
      date: "2026-06-08",
      startTime: "13:30",
      endTime: "14:30",
      duration: 60,
      customerId: "customer-1",
      customer: { id: "customer-1", name: "Maria", phone: "5511999999999" },
      services: [
        {
          serviceId: "service-1",
          name: "Aplicacao 5D",
          duration: 60,
          priceType: "FIXED",
          price: 190,
        },
      ],
      price: 190,
      totalPriceType: "FIXED",
      comments: null,
      status: "CONFIRMED",
      serviceId: "service-1",
    } as unknown as SchedulingAppointment;
    const world = createEvalWorld({
      futureAppointments: [appointment],
      gateway: {
        getReminderConfirmationSettings: async () => ({
          configured: true,
          confirmationEnabled: true,
        }),
      },
    });
    const reply = await world.send({
      cliente: "confirmo sim, estarei ai",
      modelo: [
        {
          nota: "registra a presença",
          toolCalls: [
            {
              id: "call-presence",
              name: "confirm_appointment_presence",
              args: { appointmentId: "appointment-1" },
            },
          ],
        },
        { nota: "agradece", ...say("Confirmado! Até lá.") },
      ],
    });
    expect(world.execucoes()).toMatchObject([
      { name: "confirm_appointment_presence", ok: true },
    ]);
    expect(reply.text).toBe("Confirmado! Até lá.");
  });
});
