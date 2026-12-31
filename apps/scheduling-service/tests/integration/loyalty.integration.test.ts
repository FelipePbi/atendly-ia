import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { AvenlyAppointmentLifecycleService } from "../../src/modules/appointments/appointment-lifecycle-service.js";
import { CalendarRemovalService } from "../../src/modules/calendar/removal.js";
import { runLoyaltySweep } from "../../src/modules/loyalty/loyalty-ledger.js";
import {
  LoyaltyService,
  type ProgramInput,
} from "../../src/modules/loyalty/loyalty-service.js";
import { registerLoyaltyRoutes } from "../../src/modules/loyalty/routes.js";
import {
  deriveInternalToken,
  SERVICE_AUDIENCE,
} from "../../src/shared/auth/internal-credentials.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { TEST_INTERNAL_SERVICE_TOKEN } from "../unit/support/test-env.js";
import { instantToLocalDateTime } from "../../src/shared/date-time/calendar-date-time.js";
import { resetTenant } from "./support/reset-tenant.js";

/** Fidelidade (D-247) contra PostgreSQL real: selos, prêmios e o que desfaz. */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenantId = "loyalty-tenant";
const other = "loyalty-other-tenant";
const DAY = 86_400_000;

describe.skipIf(!connectionString)("fidelidade", () => {
  let prisma: PrismaClient;
  let service: LoyaltyService;
  let lifecycle: AvenlyAppointmentLifecycleService;
  let ana: string;
  let lash: string;
  let spa: string;

  const config = (extra: Partial<ProgramInput> = {}): ProgramInput => ({
    stampsRequired: 4,
    reward: { kind: "SERVICE", serviceId: spa },
    eligibleServiceIds: [],
    onTimeBonus: 1,
    expiryNoticeDays: 30,
    rewardValidDays: 90,
    reminderLine: true,
    cardColor: "#993556",
    ...extra,
  });

  /** Liga a Fidelidade como se fosse há `daysAgo` dias. */
  async function enable(extra: Partial<ProgramInput> = {}, daysAgo = 200) {
    await service.saveProgram(config(extra));
    await prisma.loyaltyProgram.updateMany({
      where: { tenantId, endedAt: null },
      data: { activatedAt: new Date(Date.now() - daysAgo * DAY) },
    });
  }

  /** 18h UTC de N dias atrás (negativo: no futuro): 15h em São Paulo. */
  function at(daysAgo: number, hour = 18): Date {
    // O dia é o de São Paulo: depois das 21h, o de UTC já virou.
    const date = new Date(Date.now() - 3 * 3_600_000 - daysAgo * DAY);
    date.setUTCHours(hour, 0, 0, 0);
    return date;
  }

  async function visit(
    daysAgo: number,
    options: {
      customerId?: string;
      serviceIds?: string[];
      status?: string;
      startAt?: Date;
      tenantId?: string;
    } = {},
  ): Promise<string> {
    const startAt = options.startAt ?? at(daysAgo);
    const row = await prisma.appointment.create({
      data: {
        tenantId: options.tenantId ?? tenantId,
        customerId: options.customerId ?? ana,
        source: "USER",
        startAt,
        endAt: new Date(startAt.getTime() + 3_600_000),
        status: options.status ?? "COMPLETED",
        createdBy: "owner-1",
        title: options.serviceIds?.length === 0 ? "Avulso" : null,
        items: {
          create: (options.serviceIds ?? [lash]).map((serviceId) => ({
            service: {
              connect: {
                tenantId_id: {
                  tenantId: options.tenantId ?? tenantId,
                  id: serviceId,
                },
              },
            },
            serviceNameSnapshot: serviceId === spa ? "Hidratação" : "Cílios",
            priceTypeSnapshot: "FIXED" as const,
            priceSnapshot: serviceId === spa ? 60 : 90,
          })),
        },
      },
    });
    return row.id;
  }

  const sweep = () =>
    runLoyaltySweep(prisma, {
      onError: (error) => {
        throw error;
      },
    });
  const stamps = async (customerId = ana) =>
    (await service.customer(customerId)).card?.stamps ?? null;
  const rewards = async (customerId = ana) =>
    (await service.customer(customerId)).rewards;

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    const context = {
      tenantId,
      userId: "owner-1",
      requestId: "req-loyalty",
      caller: "bff" as const,
    };
    service = new LoyaltyService(prisma, context);
    lifecycle = new AvenlyAppointmentLifecycleService(
      prisma,
      tenantId,
      "owner-1",
    );
  });
  afterAll(async () => {
    await resetTenant(prisma, tenantId);
    await resetTenant(prisma, other);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    for (const id of [tenantId, other]) {
      await resetTenant(prisma, id);
      await prisma.calendarSettings.deleteMany({ where: { tenantId: id } });
      await prisma.calendarSettings.create({
        data: { tenantId: id, source: "AVENLY", timezone: "America/Sao_Paulo" },
      });
    }
    ana = (
      await prisma.customer.create({ data: { tenantId, name: "Ana Paula" } })
    ).id;
    lash = (
      await prisma.service.create({
        data: {
          tenantId,
          name: "Cílios",
          durationMinutes: 60,
          priceType: "FIXED",
          price: 90,
          recurrenceIntervalDays: 21,
        },
      })
    ).id;
    spa = (
      await prisma.service.create({
        data: {
          tenantId,
          name: "Hidratação",
          durationMinutes: 45,
          priceType: "FIXED",
          price: 60,
        },
      })
    ).id;
  });

  describe("selos", () => {
    it("um por visita e mais um por voltar no prazo", async () => {
      await enable({ stampsRequired: 10 });
      await visit(80);
      await visit(60); // 20 dias depois: no prazo.
      await visit(20); // 40 dias depois: atrasada.
      await sweep();
      expect(await stamps()).toBe(1 + 2 + 1);
    });

    it("duas varreduras ao mesmo tempo não duplicam", async () => {
      await enable({ stampsRequired: 10 });
      await visit(30);
      await visit(12);
      await Promise.all([sweep(), sweep(), sweep()]);
      await sweep();
      expect(await stamps()).toBe(3);
    });

    // Falta esquecida: o selo só sai depois que o dia da visita termina.
    it("visita de hoje ainda não dá selo", async () => {
      await enable();
      await visit(0, { startAt: new Date(Date.now() - 2 * 3_600_000) });
      const today = instantToLocalDateTime(
        new Date(),
        "America/Sao_Paulo",
      ).date;
      const ended = instantToLocalDateTime(
        new Date(Date.now() - 3_600_000),
        "America/Sao_Paulo",
      ).date;
      await sweep();
      // Entre meia-noite e 1h a visita de duas horas atrás já é de ontem.
      expect(await stamps()).toBe(ended === today ? null : 1);
    });

    // 31/12/2026 (D-280): eram 2, e as clientes estranhavam.
    it("quem já era cliente começa com 1 selo, por mais visitas que tenha", async () => {
      for (const daysAgo of [300, 270, 240, 230]) await visit(daysAgo);
      await enable({ stampsRequired: 10 }, 100);
      await visit(40);
      await sweep();
      expect(await stamps()).toBe(1 + 1);
      const { entries } = await service.customer(ana);
      expect(entries.map((entry) => entry.kind).sort()).toEqual([
        "VISIT",
        "WELCOME",
      ]);
    });

    it("duas visitas da mesma pessoa no dia valem uma", async () => {
      await enable({ stampsRequired: 10 });
      await visit(10, { startAt: at(10, 13) });
      await visit(10, { startAt: at(10, 18) });
      await sweep();
      expect(await stamps()).toBe(1);
    });

    it("filho soma no cartão da responsável, com um selo por pessoa", async () => {
      await enable({ stampsRequired: 10 });
      const pedro = (
        await prisma.customer.create({ data: { tenantId, name: "Pedro" } })
      ).id;
      await prisma.customerRelation.create({
        data: {
          tenantId,
          customerId: pedro,
          relatedCustomerId: ana,
          status: "CONFIRMED",
          proposedBy: "PROFESSIONAL",
        },
      });
      await visit(10);
      await visit(10, { customerId: pedro });
      await sweep();
      expect(await stamps()).toBe(2);
      expect(await service.customer(pedro)).toMatchObject({
        holderId: ana,
        holderName: "Ana Paula",
        isDependent: true,
        card: { stamps: 2 },
      });
    });

    it("só os serviços escolhidos contam", async () => {
      await enable({ stampsRequired: 10, eligibleServiceIds: [lash] });
      await visit(20, { serviceIds: [spa] });
      await visit(10, { serviceIds: [spa, lash] });
      await visit(5, { serviceIds: [] });
      await sweep();
      expect(await stamps()).toBe(1);
    });

    it("adiamento pela profissional não tira o selo do prazo", async () => {
      await enable({ stampsRequired: 10 });
      await visit(80);
      const late = await visit(40); // 40 dias depois.
      const original = instantToLocalDateTime(at(58), "America/Sao_Paulo").date;
      const moved = instantToLocalDateTime(at(40), "America/Sao_Paulo").date;
      await prisma.appointmentEvent.create({
        data: {
          tenantId,
          appointmentId: late,
          type: "RESCHEDULED",
          source: "USER",
          before: { date: original },
          after: { date: moved },
        },
      });
      await sweep();
      expect(await stamps()).toBe(1 + 2);
    });
  });

  describe("o que desfaz", () => {
    it("falta marcada depois tira os selos da visita", async () => {
      await enable({ stampsRequired: 10 });
      await visit(30);
      const missed = await visit(12);
      await sweep();
      expect(await stamps()).toBe(3);
      await lifecycle.markNoShow(missed);
      expect(await stamps()).toBe(1);
      await sweep();
      expect(await stamps()).toBe(1);
    });

    it("falta na primeira visita do dia deixa a segunda contar", async () => {
      await enable({ stampsRequired: 10 });
      const first = await visit(10, { startAt: at(10, 13) });
      await visit(10, { startAt: at(10, 18) });
      await sweep();
      await lifecycle.markNoShow(first);
      await sweep();
      expect(await stamps()).toBe(1);
    });

    it("excluir o atendimento também tira o selo", async () => {
      await enable({ stampsRequired: 10 });
      const id = await visit(10);
      await sweep();
      await new CalendarRemovalService(prisma, tenantId).deleteAppointment(id);
      expect(await stamps()).toBe(0);
    });

    it("cartão completo volta a contar, e o prêmio não usado é cancelado", async () => {
      await enable({ stampsRequired: 3 });
      await visit(30);
      const second = await visit(12);
      await sweep();
      expect(await rewards()).toMatchObject([{ state: "AVAILABLE" }]);
      await lifecycle.markNoShow(second);
      expect(await rewards()).toMatchObject([{ state: "CANCELLED" }]);
      expect(await stamps()).toBe(1);
      // Completa de novo: o mesmo prêmio volta a valer.
      await visit(5);
      await visit(2);
      await sweep();
      expect(await rewards()).toMatchObject([{ state: "AVAILABLE" }]);
    });

    it("prêmio já usado fica, mesmo com a falta marcada depois", async () => {
      await enable({ stampsRequired: 3 });
      await visit(30);
      const second = await visit(12);
      await sweep();
      const [reward] = await rewards();
      const used = await visit(1, { serviceIds: [lash, spa] });
      await service.useReward(reward.id, { appointmentId: used });
      await lifecycle.markNoShow(second);
      expect(await rewards()).toMatchObject([{ state: "USED" }]);
    });

    it("com outro cartão já aberto, os selos que sobram vão para ele", async () => {
      await enable({ stampsRequired: 3 });
      await visit(50);
      const second = await visit(32);
      await sweep();
      await visit(2); // abre o segundo cartão, fora do prazo.
      await sweep();
      expect(await stamps()).toBe(1);
      await lifecycle.markNoShow(second);
      expect(await stamps()).toBe(2);
      expect(
        await prisma.loyaltyCard.count({ where: { tenantId, status: "OPEN" } }),
      ).toBe(1);
    });
  });

  describe("prêmio", () => {
    async function earn(extra: Partial<ProgramInput> = {}) {
      await enable({ stampsRequired: 3, ...extra });
      await visit(30);
      await visit(12);
      await sweep();
      const [reward] = await rewards();
      return reward;
    }

    it("serviço grátis sai do valor do atendimento, e desfazer devolve", async () => {
      const reward = await earn();
      expect(reward).toMatchObject({
        name: "Hidratação",
        state: "AVAILABLE",
      });
      const next = await visit(-5, {
        serviceIds: [lash, spa],
        status: "CONFIRMED",
      });
      expect(
        await service.useReward(reward.id, { appointmentId: next }),
      ).toMatchObject({ state: "RESERVED", appointmentId: next });
      const price = async () =>
        (
          await prisma.appointmentItem.findFirstOrThrow({
            where: { tenantId, appointmentId: next, serviceId: spa },
          })
        ).priceSnapshot?.toNumber();
      expect(await price()).toBe(0);
      expect(await service.undoReward(reward.id)).toMatchObject({
        state: "AVAILABLE",
        appointmentId: null,
      });
      expect(await price()).toBe(60);
    });

    it("cancelar o horário devolve o prêmio", async () => {
      const reward = await earn();
      const next = await visit(-5, { status: "CONFIRMED" });
      await service.useReward(reward.id, { appointmentId: next });
      await prisma.appointment.update({
        where: { id: next },
        data: { status: "CANCELLED" },
      });
      expect(await rewards()).toMatchObject([
        { state: "AVAILABLE", appointmentId: null },
      ]);
      // E pode ir para outro horário.
      const again = await visit(-9, { status: "CONFIRMED" });
      expect(
        await service.useReward(reward.id, { appointmentId: again }),
      ).toMatchObject({ state: "RESERVED" });
    });

    it("desconto entra pelo valor final, e desfazer volta ao que era", async () => {
      const reward = await earn({ reward: { kind: "DISCOUNT", amount: 20 } });
      expect(reward.name).toBe("Desconto de R$ 20");
      const id = await visit(1);
      await service.useReward(reward.id, { appointmentId: id, finalValue: 70 });
      const value = async () =>
        (
          await prisma.appointment.findFirstOrThrow({ where: { id } })
        ).finalValue?.toNumber() ?? null;
      expect(await value()).toBe(70);
      await service.undoReward(reward.id);
      expect(await value()).toBeNull();
    });

    it("vai junto de serviço pago; sozinho, só se a profissional liberar", async () => {
      const reward = await earn();
      const alone = await visit(1, { serviceIds: [spa] });
      await expect(
        service.useReward(reward.id, { appointmentId: alone }),
      ).rejects.toMatchObject({ code: "LOYALTY_REWARD_NEEDS_PAID_SERVICE" });
      await service.useReward(reward.id, {
        appointmentId: alone,
        standalone: true,
      });
      await sweep();
      // Visita só com o prêmio não dá selo.
      expect(await stamps()).toBeNull();
    });

    it("visita com prêmio e serviço pago dá selo e começa outro cartão", async () => {
      const reward = await earn();
      const id = await visit(1, { serviceIds: [lash, spa] });
      await service.useReward(reward.id, { appointmentId: id });
      await sweep();
      // 11 dias depois da anterior: visita mais prazo.
      expect(await stamps()).toBe(2);
    });

    it("duas baixas ao mesmo tempo valem uma, e um atendimento leva um prêmio", async () => {
      const reward = await earn();
      const [one, two] = [
        await visit(-3, { status: "CONFIRMED" }),
        await visit(-4, { status: "CONFIRMED" }),
      ];
      const results = await Promise.allSettled(
        [one, two].map((appointmentId) =>
          service.useReward(reward.id, { appointmentId }),
        ),
      );
      expect(results.map((result) => result.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
    });

    it("vencido, de outra cliente ou em horário cancelado é recusado", async () => {
      const reward = await earn();
      const bia = (
        await prisma.customer.create({ data: { tenantId, name: "Bia" } })
      ).id;
      const hers = await visit(1, { customerId: bia });
      await expect(
        service.useReward(reward.id, { appointmentId: hers }),
      ).rejects.toMatchObject({ code: "LOYALTY_REWARD_WRONG_CUSTOMER" });
      const cancelled = await visit(1, { status: "CANCELLED" });
      await expect(
        service.useReward(reward.id, { appointmentId: cancelled }),
      ).rejects.toMatchObject({ code: "LOYALTY_APPOINTMENT_NOT_ATTENDED" });
      const farAway = await visit(-120, { status: "CONFIRMED" });
      await expect(
        service.useReward(reward.id, { appointmentId: farAway }),
      ).rejects.toMatchObject({ code: "LOYALTY_REWARD_NOT_AVAILABLE" });
    });
  });

  describe("regra e participação", () => {
    it("cartão aberto termina na regra antiga; o próximo usa a nova", async () => {
      await enable({ stampsRequired: 3 });
      await visit(40);
      await sweep();
      await service.saveProgram(config({ stampsRequired: 8 }));
      expect((await service.customer(ana)).card).toMatchObject({
        stamps: 1,
        stampsRequired: 3,
      });
      await visit(25);
      await visit(2);
      await sweep();
      expect((await service.customer(ana)).card).toMatchObject({
        stamps: 2,
        stampsRequired: 8,
      });
    });

    it("salvar sem mudar nada não cria versão", async () => {
      const first = await service.saveProgram(config());
      const second = await service.saveProgram(config());
      expect(second.id).toBe(first.id);
      expect(
        await prisma.loyaltyProgram.count({ where: { tenantId } }),
      ).toBe(1);
    });

    it("desligada, cartão aberto segue e nenhum novo nasce", async () => {
      await enable({ stampsRequired: 10 });
      await visit(30);
      await sweep();
      expect(await service.turnOff()).toEqual({ openCards: 1 });
      const bia = (
        await prisma.customer.create({ data: { tenantId, name: "Bia" } })
      ).id;
      await visit(12);
      await visit(12, { customerId: bia });
      await sweep();
      expect(await stamps()).toBe(3);
      expect(await stamps(bia)).toBeNull();
    });

    it("fora do programa não ganha selo, e de volta só conta dali em diante", async () => {
      await enable({ stampsRequired: 10 });
      await visit(30);
      await sweep();
      await service.setParticipation(ana, false);
      await visit(12);
      await sweep();
      expect(await service.customer(ana)).toMatchObject({
        participates: false,
        leftBy: "OWNER",
      });
      await service.setParticipation(ana, true);
      await sweep();
      expect(await stamps()).toBe(1);
    });

    it("correção à mão guarda o motivo e respeita os limites do cartão", async () => {
      await enable({ stampsRequired: 4 });
      await service.adjust(ana, {
        quantity: 3,
        reason: "Cartão de papel",
        requestKey: "pedido-1",
      });
      expect(await stamps()).toBe(3);
      await expect(
        service.adjust(ana, {
          quantity: -4,
          reason: "erro",
          requestKey: "pedido-2",
        }),
      ).rejects.toMatchObject({ code: "LOYALTY_ADJUSTMENT_OUT_OF_RANGE" });
      await service.adjust(ana, {
        quantity: 1,
        reason: "Último selo",
        requestKey: "pedido-3",
      });
      expect(await rewards()).toMatchObject([{ state: "AVAILABLE" }]);
      const log = await prisma.activityLog.findMany({
        where: { tenantId, action: "loyalty.adjusted" },
      });
      expect(log).toHaveLength(2);
    });

    it("sem visita por 12 meses o cartão vence", async () => {
      await enable({ stampsRequired: 10 }, 500);
      await visit(400);
      await sweep();
      expect(await stamps()).toBe(1);
      // O cartão nasceu agora, na varredura; envelhece junto com a visita.
      await prisma.loyaltyCard.updateMany({
        where: { tenantId },
        data: { openedAt: at(400) },
      });
      await sweep();
      expect(
        await prisma.loyaltyCard.count({
          where: { tenantId, status: "EXPIRED" },
        }),
      ).toBe(1);
      expect(await stamps()).toBeNull();
    });
  });

  describe("rotas internas", () => {
    it("a pessoa monta, corrige e tira a cliente; a IA é recusada em todas", async () => {
      const app = Fastify();
      await registerLoyaltyRoutes(app, prisma);
      app.setErrorHandler((error, _request, reply) =>
        error instanceof AppError
          ? reply.code(error.statusCode).send({ error: { code: error.code } })
          : reply.code(500).send({ error: { code: (error as Error).message } }),
      );
      const call = async (
        caller: "ai-orchestrator" | "bff",
        method: "DELETE" | "GET" | "POST" | "PUT",
        url: string,
        payload?: object,
      ) => {
        const token = deriveInternalToken(
          TEST_INTERNAL_SERVICE_TOKEN,
          caller,
          SERVICE_AUDIENCE,
          "command",
        );
        const response = await app.inject({
          method,
          url,
          payload,
          headers: {
            authorization: `Bearer ${token}`,
            "x-tenant-id": tenantId,
            "x-user-id": "owner-1",
            "x-request-id": "req-loyalty",
          },
        });
        return {
          status: response.statusCode,
          data: response.json<{ data: Record<string, unknown> }>().data,
        };
      };
      try {
        const root = "/internal/loyalty";
        expect(
          await call("bff", "PUT", `${root}/program`, config()),
        ).toMatchObject({ status: 200, data: { stampsRequired: 4 } });
        const adjusted = await call(
          "bff",
          "POST",
          `${root}/customers/${ana}/adjustments`,
          {
            quantity: 2,
            reason: "Cartão de papel",
            requestKey: "pedido-4",
          },
        );
        expect(adjusted.data).toMatchObject({ card: { stamps: 2 } });
        expect(
          await call("bff", "PUT", `${root}/customers/${ana}/participation`, {
            participates: false,
          }),
        ).toMatchObject({ data: { participates: false } });
        expect(
          await call("bff", "GET", `${root}/appointments?ids=nenhum`),
        ).toMatchObject({ status: 200, data: [] });
        expect(
          (await call("bff", "PUT", `${root}/program`, { stampsRequired: 4 }))
            .status,
        ).toBe(400);
        for (const [method, url] of [
          ["GET", "/program"],
          ["DELETE", "/program"],
          ["GET", "/overview"],
          ["GET", `/customers/${ana}`],
          ["POST", "/rewards/r1/undo"],
        ] as const) {
          const { status } = await call("ai-orchestrator", method, root + url);
          expect([url, status]).toEqual([url, 403]);
        }
      } finally {
        await app.close();
      }
    });
  });

  describe("leituras", () => {
    it("previsão usa os horários marcados, com tempo e valor do prêmio", async () => {
      await enable({ stampsRequired: 4 });
      await visit(20);
      await sweep();
      const soon = await visit(0, {
        status: "CONFIRMED",
        startAt: new Date(Date.now() + 60_000),
      });
      const later = await visit(-15, { status: "CONFIRMED" });
      const [first, second] = await service.appointments([soon, later]);
      const byId = new Map(
        [first, second].map((row) => [row.appointmentId, row.completesCard]),
      );
      // 1 selo + 2 da próxima + 2 da seguinte: completa só na segunda.
      expect(byId.get(soon)).toBe(false);
      expect(byId.get(later)).toBe(true);
      const overview = await service.overview();
      expect(overview.cards).toMatchObject([
        { customerName: "Ana Paula", stamps: 1, visitsLeft: 2 },
      ]);
      const day = instantToLocalDateTime(at(-15), "America/Sao_Paulo").date;
      expect(overview.cards[0].completesOn).toBe(day);
      const thisMonth = day.slice(0, 7) === overview.forecast.month;
      expect(overview.forecast).toMatchObject(
        thisMonth
          ? { rewards: 1, minutes: 45, value: 60 }
          : { rewards: 0, minutes: 0, value: 0 },
      );
    });

    it("um negócio não vê nem mexe na Fidelidade do outro", async () => {
      await enable({ stampsRequired: 3 });
      await visit(30);
      await visit(12);
      await sweep();
      const [reward] = await rewards();
      const stranger = new LoyaltyService(prisma, {
        tenantId: other,
        userId: "owner-2",
        requestId: "req",
        caller: "bff",
      });
      expect(await stranger.overview()).toMatchObject({
        program: null,
        cards: [],
        rewards: [],
      });
      await expect(stranger.customer(ana)).rejects.toMatchObject({
        code: "CUSTOMER_NOT_FOUND",
      });
      await expect(stranger.undoReward(reward.id)).rejects.toMatchObject({
        code: "LOYALTY_REWARD_NOT_FOUND",
      });
      await expect(
        stranger.saveProgram(config()),
      ).rejects.toMatchObject({ code: "SERVICE_NOT_FOUND" });
    });
  });
});
