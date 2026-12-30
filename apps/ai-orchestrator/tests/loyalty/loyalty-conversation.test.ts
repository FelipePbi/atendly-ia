import { describe, expect, it } from "vitest";

import type { PrismaClient } from "../../src/generated/prisma/client.js";
import {
  factTopic,
  unknownFact,
} from "../../src/modules/assistant/reply-review.js";
import { composeReturnText } from "../../src/modules/customer-return/return-message.js";
import type { ReturnFacts } from "../../src/modules/customer-return/return-types.js";
import {
  customerAreaUrl,
  hasAreaLinkMark,
  maskAreaLinks,
  withAreaLink,
} from "../../src/modules/loyalty/customer-area-link.js";
import { storedBodyParts } from "../../src/modules/outbox/message-dispatch.js";
import { buildLoyaltyPrompt } from "../../src/modules/prompts/loyalty.js";
import { buildSystemPrompt } from "../../src/modules/prompts/system.js";
import {
  composeNotificationParts,
  loyaltyLines,
} from "../../src/modules/reminders/notification-message.js";
import type {
  ConversationLoyalty,
  LoyaltyRewardOption,
  NotificationFacts,
  ReminderLoyaltyFacts,
} from "../../src/modules/scheduling-service/types.js";
import { AI_CONVERSATION_STYLES } from "../../src/modules/tenant-config/ai-settings.js";
import { DEFAULT_BUSINESS_CONTEXT } from "../../src/modules/tenant-config/business-context.js";
import { AssistantToolRegistry } from "../../src/modules/tools/assistant-tools.js";

/**
 * Fidelidade na conversa (D-247): o que a IA sabe, o prêmio combinado no
 * agendamento, a saída do programa, a linha do lembrete e a do Retorno.
 */

const CODE = "abcdefghijklmnopqrstuvwxyz012345";
const spaReward: LoyaltyRewardOption = {
  id: "reward-spa",
  name: "Hidratação",
  kind: "SERVICE",
  serviceId: "spa",
  amount: null,
  expiresOn: "2027-03-30",
  reservedFor: null,
};
const discount: LoyaltyRewardOption = {
  ...spaReward,
  id: "reward-discount",
  name: "Desconto de R$ 20",
  kind: "DISCOUNT",
  serviceId: null,
  amount: 20,
};
const loyalty = (
  extra: Partial<ConversationLoyalty> = {},
): ConversationLoyalty => ({
  customerId: "customer-ana",
  customerName: "Ana Paula",
  participates: true,
  card: {
    stamps: 5,
    stampsRequired: 10,
    visitsLeft: 3,
    rewardName: "Hidratação",
    expiresOn: "2027-12-20",
    expiringSoon: false,
  },
  rewards: [],
  ...extra,
});

describe("seção do cartão no prompt", () => {
  const base = {
    businessContext: { ...DEFAULT_BUSINESS_CONTEXT, configured: true },
    currentDateTime: "2027-01-02T12:00:00.000Z",
  };

  it("não existe para quem não tem Fidelidade, e a versão do prompt é a mesma", () => {
    const without = buildSystemPrompt(base);
    const withCard = buildSystemPrompt({ ...base, loyalty: [loyalty()] });
    expect(without.text).not.toMatch(/fidelidade/iu);
    expect(withCard.text).toContain("Cartao de Ana Paula: 5 de 10 selos");
    expect(withCard.version).toBe(without.version);
  });

  it("sem prêmio liberado, não manda oferecer prêmio", () => {
    const lines = buildLoyaltyPrompt([loyalty()]).join("\n");
    expect(lines).not.toContain("use_loyalty_reward");
    expect(lines).toContain("Faltam 3 visitas");
  });

  it("com dois prêmios, diz qual vence primeiro; o reservado não é oferecido", () => {
    const lines = buildLoyaltyPrompt([
      loyalty({
        rewards: [
          spaReward,
          discount,
          { ...spaReward, id: "reserved", reservedFor: "2027-01-15" },
        ],
      }),
    ]).join("\n");
    expect(lines).toContain("rewardId reward-spa");
    expect(lines).toContain("Hidratação vence primeiro");
    expect(lines).toContain("Premio ja reservado para 15/01/2027");
    expect(lines).not.toContain("rewardId reserved");
  });

  it("quem saiu não é lembrada do cartão", () => {
    const lines = buildLoyaltyPrompt([
      loyalty({ participates: false, card: null }),
    ]).join("\n");
    expect(lines).toContain("Nao fale dele por conta propria");
    expect(lines).not.toContain("selos.");
  });
});

describe("link da área da cliente", () => {
  const url = customerAreaUrl(CODE)!;

  it("o código entra no lugar da marca, com ou sem acento, e sem ponto colado", () => {
    for (const mark of ["[link do cartao]", "[Link do cartão]."]) {
      expect(hasAreaLinkMark(`Aqui: ${mark}`)).toBe(true);
      expect(withAreaLink(`Aqui: ${mark}`, url)).toBe(`Aqui: ${url}`);
    }
    expect(hasAreaLinkMark("Aqui o cartão")).toBe(false);
  });

  // O código do link não vai para o provedor do modelo pelo histórico.
  it("o histórico que volta ao modelo não leva o código", () => {
    const masked = maskAreaLinks(`Oi!\nVeja seu cartão: ${url}\nAté`);
    expect(masked).toBe("Oi!\nVeja seu cartão: [link do cartao]\nAté");
  });
});

function harness(options: {
  cards?: ConversationLoyalty[];
  inbound?: string;
  reserveFails?: boolean;
}) {
  const cards = options.cards ?? [loyalty({ rewards: [spaReward, discount] })];
  const services = [
    { id: "lash", name: "Cílios", duration: 60, price: 90 },
    { id: "spa", name: "Hidratação", duration: 45, price: 60 },
  ].map((service) => ({
    ...service,
    priceType: "FIXED" as const,
    colorId: 1,
    recurrenceIntervalDays: null,
  }));
  const seen = {
    availability: [] as string[][],
    holds: [] as string[][],
    created: [] as string[][],
    reserved: [] as string[],
    participation: [] as Array<[string, boolean]>,
  };
  const slot = { date: "2027-01-15", startTime: "10:00", endTime: "11:45" };
  const agenda = {
    loyaltyByPhone: async () => cards,
    reserveLoyaltyReward: async (rewardId: string, appointmentId: string) => {
      if (options.reserveFails) throw new Error("409");
      seen.reserved.push(`${rewardId}@${appointmentId}`);
    },
    setLoyaltyParticipation: async (id: string, participates: boolean) => {
      seen.participation.push([id, participates]);
    },
    listActiveServices: async () => services,
    findService: async (id: string) =>
      services.find((service) => service.id === id),
    getAvailableSlotsForServices: async (ids: string[]) => {
      seen.availability.push(ids);
      return [slot];
    },
    findCustomerCandidatesByPhone: async () => [],
    findCustomerDependentsByPhone: async () => [],
    findFutureAppointmentsForPhone: async () => [],
    createHold: async (input: { serviceIds: string[] }) => {
      seen.holds.push(input.serviceIds);
      return {
        id: "hold-1",
        ...slot,
        serviceIds: input.serviceIds,
        expiresAt: "2027-01-02T13:00:00.000Z",
        status: "ACTIVE",
      };
    },
    releaseHold: async () => undefined,
    createAppointment: async (input: { serviceIds: string[] }) => {
      seen.created.push(input.serviceIds);
      return {
        id: "appointment-1",
        ...slot,
        duration: 105,
        customerId: "customer-ana",
        services: input.serviceIds.map((id) => {
          const service = services.find((item) => item.id === id)!;
          return {
            serviceId: id,
            name: service.name,
            duration: service.duration,
            price: service.price,
          };
        }),
        serviceIds: input.serviceIds,
        price: 150,
      };
    },
  };
  const store = { state: {} as Record<string, unknown> };
  const prisma = {
    contact: {
      findUnique: async () => null,
      updateMany: async () => ({ count: 1 }),
    },
    conversation: {
      findUnique: async () => ({ id: "c1", state: store.state }),
      update: async (args: { data: { state: Record<string, unknown> } }) => {
        store.state = args.data.state;
      },
    },
    ...(options.inbound
      ? {
          message: {
            findFirst: async () => ({ body: options.inbound }),
            findMany: async () => [
              { body: options.inbound, direction: "INBOUND" },
            ],
          },
        }
      : {}),
  } as unknown as PrismaClient;
  let now = new Date("2027-01-02T12:00:00.000Z");
  const registry = new AssistantToolRegistry(
    prisma,
    agenda as never,
    undefined,
    undefined,
    () => now,
  );
  let turn = 1;
  const context = () => ({
    turnId: `channel:message-${turn}`,
    conversationId: "c1",
    tenantId: "tenant-1",
    channelId: "channel",
    userId: "user-1",
    requestId: "request-1",
    phone: "5551999998888",
    customerName: "Ana",
    businessContext: { ...DEFAULT_BUSINESS_CONTEXT, configured: true },
    aiRunId: "run-1",
    loyalty: cards,
  });
  return {
    seen,
    store,
    context,
    registry,
    later: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    nextTurn: () => {
      turn += 1;
    },
    call: (name: string, args: Record<string, unknown>) =>
      registry.execute({ id: `call-${name}`, name, args }, context()),
  };
}

const prepare = {
  action: "prepare",
  serviceId: "lash",
  date: "2027-01-15",
  startTime: "10:00",
};

describe("prêmio combinado no agendamento", () => {
  // Marcava com o prêmio e chamava a profissional por "desconto" (simulação de
  // 2026-12-29): a conversa parava sem nada para ela decidir.
  it("com o prêmio já reservado, 'desconto' não chama a profissional", async () => {
    const reserved = [
      loyalty({ rewards: [{ ...spaReward, reservedFor: "2027-01-15" }] }),
    ];
    const handoff = { reason: "discount", summary: "Quer usar o prêmio" };
    expect(
      await harness({ cards: reserved, inbound: "sim, pode confirmar" }).call(
        "request_human_handoff",
        handoff,
      ),
    ).toMatchObject({ ok: false, error: { code: "REWARD_ALREADY_RESERVED" } });
  });

  it("o serviço do prêmio entra de graça e com o tempo dele, do horário à reserva", async () => {
    const world = harness({});
    expect(
      await world.call("use_loyalty_reward", { rewardId: "reward-spa" }),
    ).toMatchObject({ ok: true, data: { chosen: true } });
    const offer = await world.call("get_availability", {
      serviceId: "lash",
      startDate: "2027-01-15",
      days: 1,
    });
    expect(offer).toMatchObject({
      ok: true,
      data: { totalDurationMinutes: 105, totalPrice: 90 },
    });
    expect(JSON.stringify(offer)).toContain("de graça, prêmio dela");
    expect(await world.call("create_appointment", prepare)).toMatchObject({
      ok: true,
      data: { pendingAction: { totalPrice: 90, serviceIds: ["lash", "spa"] } },
    });
    // Nada é reservado antes do sim da cliente.
    expect(world.seen.reserved).toEqual([]);
    world.nextTurn();
    expect(
      await world.call("create_appointment", { action: "confirm" }),
    ).toMatchObject({
      ok: true,
      data: {
        appointment: { totalPrice: 90 },
        reward: { name: "Hidratação", reserved: true },
      },
    });
    expect(world.seen.availability).toEqual([["lash", "spa"]]);
    expect(world.seen.created).toEqual([["lash", "spa"]]);
    expect(world.seen.reserved).toEqual(["reward-spa@appointment-1"]);
    // Um prêmio por visita: a escolha não sobra para o próximo horário.
    expect(world.store.state.loyaltyReward).toBeUndefined();
  });

  // Simulação de 2026-12-29: citar o serviço do prêmio fazia toda tentativa ser
  // recusada, e a conversa ia para a profissional.
  it.each([
    "quero marcar cílios dia 15/01 às 10h e usar meu prêmio da hidratação",
    "quero marcar cílios dia 15/01 às 10h e usar meu prêmio",
  ])("marca com ou sem ela dizer o nome do prêmio: %s", async (inbound) => {
    const world = harness({ inbound });
    await world.call("use_loyalty_reward", { rewardId: "reward-spa" });
    for (const serviceIds of [["lash"], ["lash", "spa"]]) {
      expect(
        await world.call("create_appointment", {
          action: "prepare",
          serviceIds,
          date: "2027-01-15",
          startTime: "10:00",
        }),
      ).toMatchObject({
        ok: true,
        data: { pendingAction: { serviceIds: ["lash", "spa"] } },
      });
    }
  });

  it("desconto não muda serviço nem tempo; é acertado no dia", async () => {
    const world = harness({});
    await world.call("use_loyalty_reward", { rewardId: "reward-discount" });
    expect(await world.call("create_appointment", prepare)).toMatchObject({
      ok: true,
      data: {
        pendingAction: { serviceIds: ["lash"], totalPrice: 90 },
        reward: { effect: expect.stringMatching(/R\$\s20/u) as string },
      },
    });
  });

  it("sem escolher prêmio, ou depois de desistir, o agendamento é o de sempre", async () => {
    const world = harness({});
    await world.call("use_loyalty_reward", { rewardId: "reward-spa" });
    await world.call("use_loyalty_reward", { rewardId: null });
    await world.call("create_appointment", prepare);
    expect(world.seen.holds).toEqual([["lash"]]);
  });

  it("escolha antiga não entra em outro agendamento", async () => {
    const world = harness({});
    await world.call("use_loyalty_reward", { rewardId: "reward-spa" });
    world.later(3 * 86_400_000);
    await world.call("create_appointment", prepare);
    expect(world.seen.holds).toEqual([["lash"]]);
  });

  it("recusa prêmio de fora, vencido no dia e sem serviço pago", async () => {
    const world = harness({});
    expect(
      await world.call("use_loyalty_reward", { rewardId: "de-outra-cliente" }),
    ).toMatchObject({ ok: false, error: { code: "REWARD_NOT_AVAILABLE" } });
    await world.call("use_loyalty_reward", { rewardId: "reward-spa" });
    expect(
      await world.call("create_appointment", { ...prepare, serviceId: "spa" }),
    ).toMatchObject({ ok: false, error: { code: "REWARD_NEEDS_PAID_SERVICE" } });
    expect(
      await world.call("create_appointment", { ...prepare, date: "2027-04-02" }),
    ).toMatchObject({ ok: false, error: { code: "REWARD_EXPIRES_BEFORE" } });
    expect(world.seen.holds).toEqual([]);
  });

  // O horário já está gravado: a cliente não pode ouvir que o prêmio vale.
  it("se a reserva do prêmio falha, o resultado diz que ele não ficou", async () => {
    const world = harness({ reserveFails: true });
    await world.call("use_loyalty_reward", { rewardId: "reward-spa" });
    await world.call("create_appointment", prepare);
    world.nextTurn();
    expect(
      await world.call("create_appointment", { action: "confirm" }),
    ).toMatchObject({ ok: true, data: { reward: { reserved: false } } });
  });
});

describe("tools da Fidelidade", () => {
  const names = (cards: ConversationLoyalty[]) => {
    const world = harness({ cards });
    return world.registry
      .createDefinitions(world.context())
      .map((item) => item.name)
      .filter((name) => name.includes("loyalty"));
  };

  it("só aparecem para quem tem cartão, e a do prêmio só com prêmio livre", () => {
    expect(names([])).toEqual([]);
    expect(names([loyalty()])).toEqual(["set_loyalty_participation"]);
    expect(
      names([
        loyalty({ rewards: [{ ...spaReward, reservedFor: "2027-01-15" }] }),
      ]),
    ).toEqual(["set_loyalty_participation"]);
    expect(names([loyalty({ rewards: [spaReward] })])).toEqual([
      "use_loyalty_reward",
      "set_loyalty_participation",
    ]);
  });

  it("sai na hora com a mensagem pronta da página", async () => {
    const world = harness({
      inbound:
        "Oi, Studio Bella! Não quero mais participar do cartão fidelidade.",
    });
    expect(
      await world.call("set_loyalty_participation", { participates: false }),
    ).toMatchObject({ ok: true, data: { recorded: true } });
    expect(world.seen.participation).toEqual([["customer-ana", false]]);
  });

  // "não quero mais" sobre o horário não pode tirar a cliente do cartão.
  it("recusa a saída quando ela não falou do cartão", async () => {
    const world = harness({ inbound: "não quero mais esse horário" });
    expect(
      await world.call("set_loyalty_participation", { participates: false }),
    ).toMatchObject({
      ok: false,
      error: { code: "PARTICIPATION_NOT_REQUESTED" },
    });
    expect(world.seen.participation).toEqual([]);
  });
});

describe("linha do lembrete", () => {
  const line = (extra: Partial<ReminderLoyaltyFacts> = {}) => ({
    stamps: 5,
    stampsRequired: 10,
    rewardName: "Hidratação",
    completes: false,
    reserved: null,
    available: null,
    expiresOn: null,
    areaCode: null,
    ...extra,
  });
  const facts = (extra: Partial<NotificationFacts> = {}): NotificationFacts => ({
    kind: "REMINDER",
    appointmentStatus: "CONFIRMED",
    customerId: "customer-ana",
    customerName: "Ana",
    customerPhone: "5551999998888",
    services: ["Cílios"],
    title: null,
    timezone: "America/Sao_Paulo",
    date: "2027-01-15",
    time: "10:00",
    startAt: "2027-01-15T13:00:00.000Z",
    price: null,
    confirmationRequested: true,
    loyalty: line(),
    ...extra,
  });

  it("a mesma frase nos três estilos, antes da pergunta de presença", () => {
    for (const style of AI_CONVERSATION_STYLES) {
      const parts = composeNotificationParts({ style, facts: facts() });
      expect(parts.at(-2)).toBe(
        "Com essa visita você chega a 5 de 10 selos no cartão fidelidade.",
      );
      expect(parts.at(-1)).toMatch(/sim ou não/u);
    }
  });

  it("sem cartão, e no aviso de alteração, o texto é o de antes", () => {
    expect(loyaltyLines(facts({ loyalty: null }))).toEqual([]);
    expect(loyaltyLines(facts({ loyalty: undefined }))).toEqual([]);
    expect(loyaltyLines(facts({ kind: "CHANGE_NOTICE" }))).toEqual([]);
  });

  it("conta o prêmio, o reservado, o que vence e leva o link na mesma mensagem", () => {
    expect(
      loyaltyLines(facts({ loyalty: line({ completes: true }) })),
    ).toEqual([
      "Com essa visita você completa seu cartão fidelidade e ganha: Hidratação.",
    ]);
    const [full] = loyaltyLines(
      facts({
        loyalty: line({
          available: "Hidratação",
          expiresOn: "2027-01-20",
          areaCode: CODE,
        }),
      }),
    );
    expect(full).toContain("Você tem um prêmio para usar: Hidratação.");
    expect(full).toContain("venceriam em 20/01");
    expect(full.endsWith(`\nVeja seu cartão: ${customerAreaUrl(CODE)}`)).toBe(
      true,
    );
    // Em partes, a linha e o link saem num balão só.
    expect(
      storedBodyParts(`Oi!\n\n${full}`, "BLOCKS") as unknown[],
    ).toHaveLength(2);
    expect(
      loyaltyLines(facts({ loyalty: line({ reserved: "Hidratação" }) }))[0],
    ).toContain("reservado para esse dia: Hidratação");
  });

  it("entra também na mensagem escrita pela profissional", () => {
    const parts = composeNotificationParts({
      style: "BALANCED",
      facts: facts({
        messageExample: "Oi, {nome}! {servico} {data} às {hora}.",
      }),
    });
    expect(parts).toContain(
      "Com essa visita você chega a 5 de 10 selos no cartão fidelidade.",
    );
  });
});

describe("linha do Retorno", () => {
  const facts = (extra: Partial<ReturnFacts> = {}): ReturnFacts => ({
    kind: "RENEWAL",
    followUp: false,
    customerId: "customer-ana",
    customerName: "Ana",
    customerPhone: "5551999998888",
    serviceName: "Cílios",
    timezone: "America/Sao_Paulo",
    today: "2027-01-04",
    expectedDate: "2027-01-08",
    intervalDays: 21,
    intervalSource: "SERVICE",
    lastVisitDate: "2026-12-18",
    daysSinceLastVisit: 17,
    offeredSlots: [],
    habit: null,
    incentive: null,
    messageTemplate: null,
    loyaltyReward: "Hidratação",
    ...extra,
  });
  const LINE =
    "Falta 1 visita para o seu prêmio do cartão fidelidade: Hidratação.";

  it.each([
    ["Renovação", {}],
    ["Resgate", { kind: "WINBACK" as const }],
    ["texto-base", { messageTemplate: "Oi, {nome}!" }],
  ])("entra na mensagem de %s", (_name, extra) => {
    for (const delivery of ["PARTS", "SINGLE"] as const) {
      expect(
        composeReturnText({ style: "BALANCED", facts: facts(extra), delivery }),
      ).toContain(LINE);
    }
  });

  it("não entra no lembrete do convite nem para quem não está a uma visita", () => {
    for (const extra of [{ followUp: true }, { loyaltyReward: null }]) {
      expect(
        composeReturnText({ style: "BALANCED", facts: facts(extra) }),
      ).not.toMatch(/fidelidade/u);
    }
  });
});

// Simulação de 2026-12-29: a cliente perguntou dos selos, e a trava trocou a
// resposta por "não tenho essa informação", lendo "cartão" como pagamento.
describe("cartão fidelidade não é forma de pagamento", () => {
  const reply = "Você tem 2 de 4 selos!";
  const facts = ["Fidelidade: selos da cliente"];

  it.each([
    "quantos selos eu tenho no cartão fidelidade?",
    "me manda o link do meu cartão?",
    "Oi, Studio Bella! Não quero mais participar do cartão fidelidade.",
  ])("%s", (question) => {
    expect(factTopic(question)).toBe("cartão fidelidade");
    expect(unknownFact(question, reply, facts)).toBeNull();
    // Conta sem Fidelidade: a IA não inventa um cartão.
    expect(unknownFact(question, reply, [])).toBe("cartão fidelidade");
  });

  it.each([
    "vocês aceitam cartão?",
    "posso passar no meu cartão de crédito?",
    "parcela no cartão?",
  ])("pagamento continua sendo pagamento: %s", (question) => {
    expect(factTopic(question)).toBe("cartão");
    expect(unknownFact(question, "Aceitamos sim!", facts)).toBe("cartão");
  });
});
