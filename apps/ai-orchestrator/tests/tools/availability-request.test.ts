import { describe, expect, it, vi } from "vitest";

import { DEFAULT_BUSINESS_CONTEXT } from "../../src/modules/tenant-config/business-context.js";
import {
  AssistantToolRegistry,
  CONFIRMATION_NOT_CLEAR,
  offerForRequest,
  slotChoiceIsAmbiguous,
} from "../../src/modules/tools/assistant-tools.js";

/**
 * Bateria de conversas de 2026-12-25 (qa/CONVERSAS-IA.md): a IA só via 3
 * horários por dia e não sabia responder à hora que a cliente disse.
 */
const slot = (date: string, startTime: string) => ({
  date,
  startTime,
  endTime: startTime,
});
const THURSDAY = [
  "09:00",
  "09:30",
  "10:00",
  "11:00",
  "13:00",
  "15:00",
  "16:00",
  "17:00",
].map((time) => slot("2027-01-14", time));

function subject(input: {
  slots?: (startDate?: string) => ReturnType<typeof slot>[];
  inbound?: string;
  /** Conversa da mais recente para a mais antiga, como o banco devolve. */
  history?: Array<{ direction: "INBOUND" | "OUTBOUND"; body: string }>;
  now?: string;
  state?: Record<string, unknown>;
  appointments?: unknown[];
}) {
  const scheduling = {
    findService: vi.fn(async (id: string) => ({
      id,
      name: "Manicure",
      duration: 40,
      priceType: "FIXED",
      price: 35,
      recurrenceIntervalDays: null,
    })),
    getAvailableSlotsForServices: vi.fn(
      async (
        _ids: string[],
        startDate?: string,
        _business?: unknown,
        _context?: unknown,
        _options?: { days?: number; allSlots?: boolean },
      ) => input.slots?.(startDate) ?? [],
    ),
    // Terça a sexta das 9h às 18h, como o negócio da bateria.
    getWeeklyHours: vi.fn(async () =>
      [2, 3, 4, 5].map((dayOfWeek) => ({
        dayOfWeek,
        startTime: "09:00",
        endTime: "18:00",
      })),
    ),
    findFutureAppointmentsForPhone: vi.fn(async () => input.appointments ?? []),
    getCustomerChangePolicy: vi.fn(async () => ({ minNoticeMinutes: 0 })),
    listActiveServices: vi.fn(async () =>
      ["Manicure", "Pedicure", "Pé e mão"].map((name) => ({ id: name, name })),
    ),
    findCustomerCandidatesByPhone: vi.fn(async () => []),
    findCustomerDependentsByPhone: vi.fn(async () => []),
    createAppointment: vi.fn(),
    releaseHold: vi.fn(async () => undefined),
    createHold: vi.fn(async () => ({
      id: "hold-1",
      expiresAt: "2027-01-12T13:00:00Z",
    })),
  };
  const conversation = { id: "conversation-1", state: input.state ?? {} };
  const prisma = {
    conversation: {
      findUnique: vi.fn(async () => conversation),
      update: vi.fn(async (_input: unknown) => conversation),
    },
    message: {
      findFirst: vi.fn(async (query?: { where?: { direction?: string } }) => {
        const direction = query?.where?.direction;
        const found = input.history?.find(
          (item) => !direction || item.direction === direction,
        );
        if (input.history) {
          return found ? { ...found, createdAt: new Date() } : null;
        }
        return { body: input.inbound ?? "oi", createdAt: new Date() };
      }),
      ...(input.history ? { findMany: vi.fn(async () => input.history) } : {}),
    },
    handoff: { findFirst: vi.fn(async () => null) },
    aiToolCall: { findFirst: vi.fn(async () => null) },
  };
  const registry = new AssistantToolRegistry(
    prisma as never,
    scheduling as never,
    undefined,
    undefined,
    () => new Date(input.now ?? "2027-01-12T12:40:00.000Z"),
  );
  const call = (name: string, args: Record<string, unknown>) =>
    registry.execute({ id: "call-1", name, args }, {
      conversationId: "conversation-1",
      tenantId: "tenant-1",
      channelId: "channel-1",
      userId: "user-1",
      requestId: "request-1",
      turnId: "turn-2",
      phone: "5511999999999",
      aiRunId: "run-1",
      businessContext: {
        ...DEFAULT_BUSINESS_CONTEXT,
        timezone: "America/Sao_Paulo",
      },
    } as never) as Promise<{ ok: boolean; data?: any; error?: any }>;
  return { call, scheduling, prisma };
}

describe("hora e turno que a cliente disse", () => {
  it("hora livre: só ela volta, com a orientação de preparar", async () => {
    const { call, scheduling } = subject({ slots: () => THURSDAY });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-01-14",
      days: 1,
      preferredTime: "16:00",
    });
    expect(result.data.requestedTime).toMatchObject({
      time: "16:00",
      available: true,
    });
    expect(result.data.slots).toEqual([
      expect.objectContaining({ startTime: "16:00", day: "quinta (14/01)" }),
    ]);
    // A conferência precisa de todos os horários, não da amostra de 3.
    expect(scheduling.getAvailableSlotsForServices.mock.calls[0][4]).toEqual({
      days: 1,
      allSlots: true,
    });
  });

  it("hora ocupada: as 3 mais próximas, e a faixa de atendimento", async () => {
    const { call } = subject({ slots: () => THURSDAY });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-01-14",
      days: 1,
      preferredTime: "20:00",
    });
    expect(result.data.requestedTime.available).toBe(false);
    expect(result.data.slots.map((item: any) => item.startTime)).toEqual([
      "15:00",
      "16:00",
      "17:00",
    ]);
    expect(result.data.openingHours).toBe("quinta (14/01): das 9h às 18h");
  });

  it("turno: 13h não é manhã", () => {
    expect(
      offerForRequest(THURSDAY, undefined, "morning").slots.map(
        (item) => item.startTime,
      ),
    ).toEqual(["09:00", "10:00", "11:00"]);
    expect(
      offerForRequest(THURSDAY, undefined, "afternoon").slots.every(
        (item) => item.startTime >= "12:00",
      ),
    ).toBe(true);
  });
});

describe("dia sem horário", () => {
  it("dia em que o negócio não atende é CLOSED, nunca cheio, e já traz o próximo", async () => {
    const { call } = subject({
      slots: (startDate) =>
        startDate === "2027-01-18" ? [] : [slot("2027-01-19", "09:00")],
    });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-01-18",
      days: 1,
    });
    expect(result.data.dayStatus).toBe("CLOSED");
    expect(result.data.nextSlots).toEqual([
      expect.objectContaining({ day: "terça (19/01)", startTime: "09:00" }),
    ]);
  });

  it("nem o dia nem a semana seguinte têm horário: não é 'cheio'", async () => {
    const { call } = subject({ slots: () => [] });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-12-23",
      days: 1,
    });
    expect(result.data.dayStatus).toBe("NOT_OPEN");
    expect(result.data.guidance).toContain("Nao diga que o dia esta cheio");
  });

  it("dia de atendimento sem horário livre é FULL", async () => {
    const { call } = subject({
      slots: (startDate) => (startDate === "2027-01-14" ? [] : THURSDAY),
    });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-01-14",
      days: 1,
    });
    expect(result.data.dayStatus).toBe("FULL");
  });

  it("de madrugada, 'amanhã' sem dia da semana pede para perguntar antes", async () => {
    const { call, scheduling } = subject({
      slots: () => THURSDAY,
      inbound: "oi, tem manicure amanhã de tarde?",
      now: "2027-01-27T04:20:00.000Z",
    });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-01-28",
      days: 1,
    });
    expect(result.error).toMatchObject({ code: "DAY_IS_AMBIGUOUS" });
    expect(result.error.message).toContain(
      "Seria pra quarta (27/01) ou pra quinta (28/01)?",
    );
    expect(scheduling.getAvailableSlotsForServices).not.toHaveBeenCalled();
  });
});

describe("confirmação que não é confirmação", () => {
  const draft = {
    pendingAction: {
      type: "schedule",
      serviceId: "manicure",
      serviceIds: ["manicure"],
      date: "2027-01-14",
      startTime: "09:00",
      customerName: "Tati",
      customerPhone: "5511999999999",
      idempotencyKey: "key-1",
      preparedInTurnId: "turn-1",
    },
  };

  it("'ué, já marcou ou não?' não grava agendamento", async () => {
    const { call, scheduling } = subject({
      state: draft,
      inbound: "ué, já marcou ou não?",
    });
    const result = await call("create_appointment", { action: "confirm" });
    expect(result.error).toMatchObject({ code: CONFIRMATION_NOT_CLEAR });
    expect(scheduling.createAppointment).not.toHaveBeenCalled();
  });

  // Bateria de 2026-12-25: a IA perguntou de sábado às 12h30 sem preparar, e o
  // "sim" gravou o rascunho antigo, de sexta às 10h.
  it("o sim para outro horário não grava o rascunho antigo", async () => {
    const byQuestion = subject({
      state: draft,
      history: [
        { direction: "INBOUND", body: "isso, pode marcar" },
        {
          direction: "OUTBOUND",
          body: "Posso confirmar pé e mão no sábado (16/01) às 12h30?",
        },
      ],
    });
    const asked = await byQuestion.call("create_appointment", {
      action: "confirm",
    });
    expect(asked.error.code).toBe("DRAFT_DOES_NOT_MATCH");
    expect(byQuestion.scheduling.createAppointment).not.toHaveBeenCalled();

    // Quando a conversa bate com o rascunho, uma data errada nos argumentos do
    // modelo não impede: a cliente aceitou exatamente o que está preparado.
    const agreed = subject({
      state: draft,
      history: [
        { direction: "INBOUND", body: "9h" },
        {
          direction: "OUTBOUND",
          body: "Na quinta (14/01) tenho às 9h, 11h ou 13h. Qual fica melhor?",
        },
      ],
    });
    const confirmed = await agreed.call("create_appointment", {
      action: "confirm",
      date: "2027-01-15",
      startTime: "09:00",
    });
    expect(confirmed.error?.code).not.toBe("DRAFT_DOES_NOT_MATCH");
    expect(agreed.scheduling.createAppointment).toHaveBeenCalled();

    const byArgs = subject({ state: draft, inbound: "sim" });
    const sent = await byArgs.call("create_appointment", {
      action: "confirm",
      date: "2027-01-16",
      startTime: "12:30",
    });
    expect(sent.error.code).toBe("DRAFT_DOES_NOT_MATCH");
  });

  it("a hora pedida antes da oferta vale como escolha", () => {
    const offer = "Na quinta (28/01) tenho às 9h, 12h30 ou 15h30.";
    expect(slotChoiceIsAmbiguous(offer, "sim, marca", "09:00")).toBe(true);
    expect(
      slotChoiceIsAmbiguous(
        offer,
        "sim, marca",
        "09:00",
        "tem quinta dia 28 às 9h?",
      ),
    ).toBe(false);
  });
});

describe("mudar ou cancelar com id errado", () => {
  const appointment = {
    id: "appointment-1",
    date: "2027-01-21",
    startTime: "15:00",
    endTime: "15:40",
    duration: 40,
    price: 35,
    serviceIds: ["manicure"],
    services: [],
    serviceName: "Manicure",
    customerId: "customer-1",
  };

  it("um agendamento só: é dele que ela fala", async () => {
    const { call } = subject({ appointments: [appointment] });
    const result = await call("cancel_appointment", {
      action: "prepare",
      appointmentId: "id-do-servico",
    });
    expect(result.ok).toBe(true);
  });

  it("mais de um: devolve a lista para a IA usar o id certo", async () => {
    const { call } = subject({
      appointments: [appointment, { ...appointment, id: "appointment-2" }],
    });
    const result = await call("cancel_appointment", {
      action: "prepare",
      appointmentId: "id-do-servico",
    });
    expect(result.error.code).toBe("APPOINTMENT_ID_NOT_FOUND");
    expect(result.error.details.appointments).toHaveLength(2);
  });
});

describe("o que a cliente acabou de dizer vale mais que o palpite do modelo", () => {
  const prepare = (date: string, startTime: string) => ({
    action: "prepare",
    serviceId: "manicure",
    date,
    startTime,
  });
  const inbound = (body: string) => ({ direction: "INBOUND" as const, body });
  const outbound = (body: string) => ({ direction: "OUTBOUND" as const, body });

  it("'sesta as 2 da trde' não é preparado para a terça", async () => {
    const { call, scheduling } = subject({
      history: [inbound("qro faze unha sesta as 2 da trde")],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-12", "14:00"),
    );
    expect(result.error.code).toBe("WEEKDAY_MISMATCH");
    expect(result.error.message).toContain("sexta (15/01)");
    expect(scheduling.createHold).not.toHaveBeenCalled();
  });

  it("'sexta dia 22' não é preparado para a sexta dia 15", async () => {
    const { call } = subject({
      history: [inbound("quero gel sexta dia 22 às 16h")],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-15", "16:00"),
    );
    expect(result.error.code).toBe("DATE_MISMATCH");
  });

  it("dia que ninguém falou não é preparado", async () => {
    const { call } = subject({
      history: [
        inbound("10h"),
        outbound("Posso mudar sua manicure para sexta (22/01) às 10h?"),
        inbound("dá pra passar pra sexta de manhã?"),
      ],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-23", "10:00"),
    );
    expect(result.error.code).toBe("DATE_NOT_SAID");
  });

  it("hora que ninguém falou não é preparada", async () => {
    const { call } = subject({
      history: [
        inbound("pensando bem, prefiro no sábado"),
        outbound("Posso marcar manicure na sexta (15/01) às 10h?"),
      ],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-16", "09:00"),
    );
    expect(result.error.code).toBe("TIME_NOT_CHOSEN");
  });

  it("'prefiro pé e mão' não é preparado como manicure", async () => {
    const { call } = subject({
      history: [
        inbound("11h"),
        outbound("No sábado (16/01) tenho às 9h, 11h ou 12h30."),
        inbound("pensando bem, prefiro pé e mão, e no sábado"),
        inbound("quero manicure sexta às 10h"),
      ],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-16", "11:00"),
    );
    expect(result.error.code).toBe("SERVICE_MISMATCH");
    expect(result.error.message).toContain("Pé e mão");
  });

  it("chave a mais na confirmação não derruba a chamada, mas override continua recusado", async () => {
    const { call } = subject({ inbound: "sim" });
    const extra = await call("create_appointment", {
      action: "confirm",
      holdIds: ["hold-1"],
      intervalDays: 0,
    });
    expect(extra.error.code).toBe("NO_PENDING_CONFIRMATION");
    const override = await call("create_appointment", {
      action: "confirm",
      allowOverlap: true,
    });
    expect(override.error.code).toBe("INVALID_TOOL_INPUT");
  });

  it("duas pessoas juntas: uma por vez, sem preparar um horário só", async () => {
    const { call } = subject({
      history: [
        inbound("manicure pra mim e pra minha filha juntas, dia 22 às 15h"),
      ],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-22", "15:00"),
    );
    expect(result.error.code).toBe("ONE_PERSON_AT_A_TIME");
  });

  it("'passar pra sexta' com horário marcado é remarcação, não outro agendamento", async () => {
    const { call, scheduling } = subject({
      history: [
        inbound("10h"),
        outbound("Na sexta (22/01) tenho às 10h, 11h ou 11h30. Qual prefere?"),
        inbound("dá pra passar pra sexta de manhã?"),
      ],
      appointments: [
        {
          id: "appointment-1",
          date: "2027-01-21",
          startTime: "15:00",
          endTime: "15:40",
          duration: 40,
          price: 35,
          serviceIds: ["manicure"],
          services: [],
          serviceName: "Manicure",
        },
      ],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-22", "10:00"),
    );
    expect(result.data).toMatchObject({
      currentAppointment: { id: "appointment-1" },
      newDate: "2027-01-22",
    });
    expect(scheduling.createHold).toHaveBeenCalledTimes(1);
  });

  it("dia que já passou não é tratado como cheio", async () => {
    const { call } = subject({ slots: () => [] });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-01-10",
      days: 1,
    });
    expect(result.error.code).toBe("DATE_IN_THE_PAST");
  });

  it("'vcs fazem corte de cabelo?' não cala a IA nem chama a profissional", async () => {
    const { call } = subject({
      history: [inbound("vcs fazem corte de cabelo masculino?")],
    });
    const result = await call("request_human_handoff", {
      reason: "supplier_or_partner",
    });
    expect(result.error.code).toBe("SERVICE_NOT_OFFERED");
    const question = subject({ history: [inbound("vcs dão nota fiscal?")] });
    expect(
      (await question.call("request_human_handoff", { reason: "spam" })).error
        .code,
    ).toBe("CUSTOMER_REQUEST");
  });

  // Rodada 16: pediu "sexta 10h" e a IA propôs 9h, sem dizer por quê.
  it("não prepara hora diferente da que a cliente pediu", async () => {
    const { call, scheduling } = subject({
      history: [inbound("quero manicure dia 14 às 10h")],
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-14", "09:00"),
    );
    expect(result.error.code).toBe("TIME_MISMATCH");
    expect(scheduling.createAppointment).not.toHaveBeenCalled();
  });

  // Rodada 15: quem só queria pensar era passada para a profissional.
  it("'deixa eu ver com meu marido' não chama a profissional", async () => {
    const { call } = subject({
      history: [inbound("acho que sim, mas deixa eu ver com meu marido antes")],
    });
    const result = await call("request_human_handoff", {
      reason: "human_requested",
    });
    expect(result.error.code).toBe("CUSTOMER_REQUEST");

    // "vou pensar" numa conversa pessoal continua pessoal; com um horário
    // preparado, é a cliente desistindo.
    const personal = subject({ history: [inbound("vou pensar na viagem")] });
    expect(
      (
        await personal.call("request_human_handoff", {
          reason: "personal_contact",
        })
      ).error?.code,
    ).not.toBe("CUSTOMER_REQUEST");
  });

  // Rodada 13 das conversas simuladas: "parcela no cartão?" virou "uma pessoa
  // da equipe vai assumir", com o parcelamento escrito nas informações.
  it("pergunta sobre o negócio não vira pedido de gente", async () => {
    const { call } = subject({ history: [inbound("parcela no cartão?")] });
    const result = await call("request_human_handoff", {
      reason: "human_requested",
    });
    expect(result.error.code).toBe("CUSTOMER_REQUEST");
    expect(JSON.stringify(result.error)).toContain("informacoes do negocio");
  });

  it("preparar de novo o que a cliente acabou de aceitar manda confirmar", async () => {
    const { call } = subject({
      inbound: "isso",
      state: {
        pendingAction: {
          type: "schedule",
          serviceId: "manicure",
          serviceIds: ["manicure"],
          date: "2027-01-14",
          startTime: "09:00",
          endTime: "09:40",
          customerName: "Joana",
          customerPhone: "5511999999999",
          holdId: "hold-1",
          holdExpiresAt: "2027-01-12T13:00:00.000Z",
          idempotencyKey: "key-1",
          preparedInTurnId: "turn-1",
        },
      },
    });
    const result = await call(
      "create_appointment",
      prepare("2027-01-14", "09:00"),
    );
    expect(result.error.code).toBe("ALREADY_CONFIRMED_BY_CUSTOMER");
  });

  // Rodada 21: a cliente trocou para pé e mão no sábado, a IA não preparou de
  // novo, e o "sim" gravou a manicure de sexta, que também era às 10h.
  it("o sim não grava rascunho de outro dia, mesmo com a hora igual", async () => {
    const { call, scheduling } = subject({
      state: {
        pendingAction: {
          type: "schedule",
          serviceId: "manicure",
          serviceIds: ["manicure"],
          services: [{ id: "manicure", name: "Manicure", duration: 40 }],
          date: "2027-01-15",
          startTime: "10:00",
          endTime: "10:40",
          customerName: "Camila",
          customerPhone: "5511999999999",
          holdId: "hold-1",
          holdExpiresAt: "2027-01-12T13:00:00.000Z",
          idempotencyKey: "key-1",
          preparedInTurnId: "turn-1",
        },
      },
      history: [
        { direction: "INBOUND", body: "isso, pode marcar" },
        {
          direction: "OUTBOUND",
          body: "Perfeito, às 10h no sábado fica ótimo para pé e mão. Posso confirmar?",
        },
      ],
    });
    const result = await call("create_appointment", {
      action: "confirm",
      serviceId: "manicure",
    });
    expect(result.error.code).toBe("DRAFT_DOES_NOT_MATCH");
    expect(scheduling.createAppointment).not.toHaveBeenCalled();
  });

  // Rodada 18: "isso" para "posso remarcar?" foi confirmado pela tool de criar.
  it("confirmar pela tool errada diz qual é a certa", async () => {
    const { call, scheduling } = subject({
      inbound: "isso",
      state: {
        pendingAction: {
          type: "cancel",
          appointmentId: "appointment-1",
          preparedInTurnId: "turn-1",
        },
      },
    });
    const result = await call("create_appointment", {
      action: "confirm",
      date: "2027-01-14",
      startTime: "09:00",
    });
    expect(result.error.code).toBe("CONFIRM_WITH_ANOTHER_TOOL");
    expect(result.error.message).toContain("cancel_appointment");
    expect(scheduling.createAppointment).not.toHaveBeenCalled();
  });

  // Rodada 14: no "isso" da cliente a IA consultou a agenda de novo, o que
  // soltou o horário segurado, e perguntou "posso remarcar?" pela segunda vez.
  it("consultar a agenda depois do sim não solta o horário: manda confirmar", async () => {
    const state = {
      pendingAction: {
        type: "schedule",
        serviceId: "manicure",
        serviceIds: ["manicure"],
        date: "2027-01-14",
        startTime: "09:00",
        endTime: "09:40",
        customerName: "Joana",
        customerPhone: "5511999999999",
        holdId: "hold-1",
        holdExpiresAt: "2027-01-12T13:00:00.000Z",
        idempotencyKey: "key-1",
        preparedInTurnId: "turn-1",
      },
    };
    const history = [
      { direction: "INBOUND" as const, body: "isso" },
      {
        direction: "OUTBOUND" as const,
        body: "Posso passar sua manicure para quinta (14/01) às 9h, até 9h40?",
      },
    ];
    const args = { serviceId: "manicure", startDate: "2027-01-14", days: 1 };
    const accepted = subject({ history, state });
    expect((await accepted.call("get_availability", args)).error?.code).toBe(
      "ALREADY_CONFIRMED_BY_CUSTOMER",
    );

    // Pediu outra coisa: a consulta segue normal.
    const other = subject({
      history: [{ direction: "INBOUND", body: "tem mais tarde?" }, history[1]!],
      state,
    });
    expect((await other.call("get_availability", args)).error?.code).not.toBe(
      "ALREADY_CONFIRMED_BY_CUSTOMER",
    );
  });
});

describe("a reserva da própria conversa", () => {
  const held = {
    pendingAction: {
      type: "schedule",
      serviceId: "manicure",
      serviceIds: ["manicure"],
      date: "2027-01-14",
      startTime: "09:00",
      endTime: "09:40",
      customerName: "Camila",
      customerPhone: "5511999999999",
      holdId: "hold-1",
      holdExpiresAt: "2027-01-12T13:00:00.000Z",
      idempotencyKey: "key-1",
      preparedInTurnId: "turn-1",
    },
  };

  it("é solta antes da consulta, e o rascunho fica", async () => {
    const { call, scheduling, prisma } = subject({
      state: held,
      slots: () => THURSDAY,
    });
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate: "2027-01-14",
      days: 1,
      preferredTime: "09:00",
    });
    expect(result.data.requestedTime.available).toBe(true);
    expect(scheduling.releaseHold).toHaveBeenCalledWith(
      "hold-1",
      expect.anything(),
    );
    const [first] = prisma.conversation.update.mock.calls as unknown as Array<
      [{ data: { state: { pendingAction: Record<string, unknown> } } }]
    >;
    expect(first[0].data.state.pendingAction).toMatchObject({
      holdId: null,
      startTime: "09:00",
    });
  });

  it("'onde fica?' não vira pedido de gente", async () => {
    const { call } = subject({
      inbound: "onde fica? tem estacionamento?",
    });
    const result = await call("request_human_handoff", {
      reason: "human_requested",
    });
    expect(result.error.code).toBe("CUSTOMER_REQUEST");
  });
});
