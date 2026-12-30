import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { AvenlyAppointmentLifecycleService } from "../../src/modules/appointments/appointment-lifecycle-service.js";
import { AvenlyCalendarProvider } from "../../src/modules/integrations/avenly/provider.js";
import { readCustomerArea } from "../../src/modules/loyalty/customer-area.js";
import {
  loyaltyByPhone,
  reminderLoyalty,
} from "../../src/modules/loyalty/loyalty-conversation.js";
import { runLoyaltySweep } from "../../src/modules/loyalty/loyalty-ledger.js";
import { loyaltyMeasurement } from "../../src/modules/loyalty/loyalty-measurement.js";
import { LoyaltyService } from "../../src/modules/loyalty/loyalty-service.js";
import { ReferralService } from "../../src/modules/loyalty/referral-service.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { resetTenant } from "./support/reset-tenant.js";

/**
 * Engano, toque duplo e função desligada pela metade (D-250), contra
 * PostgreSQL real.
 */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenantId = "corrections-tenant";
const DAY = 86_400_000;

describe.skipIf(!connectionString)("correções da fidelidade", () => {
  let prisma: PrismaClient;
  let service: LoyaltyService;
  let referrals: ReferralService;
  let lifecycle: AvenlyAppointmentLifecycleService;
  let ana: string;
  let lash: string;
  let spa: string;

  const context = {
    tenantId,
    userId: "owner-1",
    requestId: "req-corrections",
    caller: "bff" as const,
  };
  const code = async (work: Promise<unknown>) =>
    work.then(
      () => "ok",
      (error: unknown) => (error instanceof AppError ? error.code : String(error)),
    );
  const customer = async (name: string, phone: string | null = null) =>
    (
      await prisma.customer.create({
        data: { tenantId, name, phone, normalizedPhone: phone },
      })
    ).id;
  async function visit(
    customerId: string,
    daysAgo: number,
    serviceIds = [lash],
  ): Promise<string> {
    // O dia é o de São Paulo: depois das 21h, o de UTC já virou.
    const startAt = new Date(Date.now() - 3 * 3_600_000 - daysAgo * DAY);
    startAt.setUTCHours(18, 0, 0, 0);
    const row = await prisma.appointment.create({
      data: {
        tenantId,
        customerId,
        source: "USER",
        startAt,
        endAt: new Date(startAt.getTime() + 3_600_000),
        status: daysAgo > 0 ? "COMPLETED" : "CONFIRMED",
        createdBy: "owner-1",
        items: {
          create: serviceIds.map((id) => ({
            service: { connect: { tenantId_id: { tenantId, id } } },
            serviceNameSnapshot: id === spa ? "Hidratação" : "Cílios",
            durationMinutesSnapshot: 60,
            priceTypeSnapshot: "FIXED" as const,
            priceSnapshot: id === spa ? 60 : 90,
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
  const seen = (customerId = ana) => service.customer(customerId);
  const stamps = async (customerId = ana) =>
    (await seen(customerId)).card?.stamps ?? null;
  const states = async (customerId: string) =>
    (await seen(customerId)).rewards.map((row) => [row.name, row.state]);
  const access = (card: boolean, referral: boolean) =>
    prisma.loyaltyAccess.upsert({
      where: { tenantId },
      create: { tenantId, enabled: card, referralEnabled: referral },
      update: { enabled: card, referralEnabled: referral },
    });
  const program = async (extra = {}) => {
    await service.saveProgram({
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
    await prisma.loyaltyProgram.updateMany({
      where: { tenantId },
      data: { activatedAt: new Date(Date.now() - 200 * DAY) },
    });
  };
  let key = 0;
  const adjust = (quantity: number, requestKey = `pedido-${(key += 1)}-chave`) =>
    service.adjust(ana, { quantity, reason: "Balcão", requestKey });

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    service = new LoyaltyService(prisma, context);
    referrals = new ReferralService(prisma, context);
    lifecycle = new AvenlyAppointmentLifecycleService(prisma, tenantId, "owner-1");
  });
  beforeEach(async () => {
    await resetTenant(prisma, tenantId);
    ana = await customer("Ana", "5511987650101");
    const make = async (name: string, price: number, days: number | null) =>
      (
        await prisma.service.create({
          data: {
            tenantId,
            name,
            durationMinutes: 60,
            priceType: "FIXED",
            price,
            recurrenceIntervalDays: days,
          },
        })
      ).id;
    lash = await make("Cílios", 90, 21);
    spa = await make("Hidratação", 60, null);
    await program();
  });
  afterAll(async () => {
    await prisma.calendarSettings.deleteMany({ where: { tenantId } });
    await resetTenant(prisma, tenantId);
    await prisma.$disconnect();
  });

  describe("selo", () => {
    it("o mesmo pedido repetido, em sequência ou junto, vale um selo", async () => {
      await Promise.all([1, 2, 3, 4, 5].map(() => adjust(1, "toque-duplo-1")));
      await adjust(1, "toque-duplo-1");
      expect(await stamps()).toBe(1);
      expect(
        await prisma.activityLog.count({ where: { tenantId, action: "loyalty.adjusted" } }),
      ).toBe(1);
      // A resposta se perdeu e ela trocou o número: não finge que valeu.
      expect(await code(adjust(2, "toque-duplo-1"))).toBe("LOYALTY_REQUEST_ALREADY_APPLIED");
      // Outro pedido é outro selo: dois de propósito continuam possíveis.
      await adjust(1);
      expect(await stamps()).toBe(2);
    });

    it("cancelar risca o selo e guarda quem, quando e por quê, uma vez só", async () => {
      await adjust(1);
      await adjust(1);
      const [last] = (await seen()).entries;
      await Promise.all([
        service.cancelStamp(last.id, "Toquei duas vezes"),
        service.cancelStamp(last.id, "Toquei duas vezes"),
      ]);
      const after = await seen();
      expect(after.card?.stamps).toBe(1);
      expect(after.entries[0]).toMatchObject({
        voided: true,
        voidReason: "OWNER",
        voidNote: "Toquei duas vezes",
      });
      expect(after.entries[0].voidedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      const log = await prisma.activityLog.findMany({
        where: { tenantId, action: "loyalty.stamp_cancelled" },
      });
      expect(log).toHaveLength(1);
    });

    it("selo de visita cancelado leva o extra do prazo e não volta na varredura", async () => {
      await visit(ana, 25);
      const second = await visit(ana, 5);
      await sweep();
      expect(await stamps()).toBe(3);
      const entry = (await seen()).entries.find((row) => row.kind === "VISIT")!;
      await service.cancelStamp(entry.id, "Não veio");
      await sweep();
      await sweep();
      expect(await stamps()).toBe(1);
      // Marcar a falta depois não tira selo de novo.
      await lifecycle.markNoShow(second, {});
      expect(await stamps()).toBe(1);
    });

    it("engano que completou o cartão: o prêmio não usado cai e o cartão volta", async () => {
      await adjust(3);
      await adjust(1);
      expect(await states(ana)).toEqual([["Hidratação", "AVAILABLE"]]);
      const extra = (await seen()).entries[0];
      expect(extra.completedCard).toBe(true);
      await service.cancelStamp(extra.id, "Selo a mais");
      expect(await states(ana)).toEqual([["Hidratação", "CANCELLED"]]);
      expect(await stamps()).toBe(3);
    });

    it("prêmio já usado não se desfaz cancelando selo", async () => {
      await adjust(4);
      const entry = (await seen()).entries[0];
      const [reward] = (await seen()).rewards;
      await service.useReward(reward.id, { appointmentId: await visit(ana, 2) });
      expect(await code(service.cancelStamp(entry.id, "x"))).toBe("LOYALTY_STAMP_SPENT");
      expect((await seen()).entries).toEqual([]);
    });

    it("não deixa o cartão negativo; cancelar uma retirada devolve o selo", async () => {
      await adjust(2);
      await adjust(-2);
      const [minus, plus] = (await seen()).entries;
      expect(await code(service.cancelStamp(plus.id, "x"))).toBe(
        "LOYALTY_ADJUSTMENT_OUT_OF_RANGE",
      );
      await service.cancelStamp(minus.id, "Tirei sem querer");
      expect(await stamps()).toBe(2);
      const foreign = new LoyaltyService(prisma, { ...context, tenantId: "outro" });
      expect(await code(foreign.cancelStamp(plus.id, "x"))).toBe("LOYALTY_STAMP_NOT_FOUND");
    });
  });

  describe("prêmio e edição do atendimento", () => {
    beforeEach(async () => {
      await prisma.calendarSettings.upsert({
        where: { tenantId },
        create: {
          tenantId,
          source: "AVENLY",
          timezone: "America/Sao_Paulo",
        },
        update: {},
      });
      await prisma.availabilityRule.createMany({
        data: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          tenantId,
          dayOfWeek,
          startTime: new Date("1970-01-01T08:00:00Z"),
          endTime: new Date("1970-01-01T20:00:00Z"),
        })),
      });
    });
    const provider = () =>
      new AvenlyCalendarProvider(prisma, tenantId, "owner-1", "America/Sao_Paulo");
    const edit = async (appointmentId: string, serviceIds: string[]) => {
      const row = await prisma.appointment.findFirstOrThrow({
        where: { tenantId, id: appointmentId },
      });
      const local = new Date(row.startAt.getTime() - 3 * 3_600_000).toISOString();
      await provider().editAppointment({
        appointmentId,
        source: "USER",
        services: serviceIds.map((serviceId) => ({ serviceId })),
        date: local.slice(0, 10),
        startTime: local.slice(11, 16),
      } as never);
    };
    const priceOf = async (appointmentId: string) =>
      Object.fromEntries(
        (
          await prisma.appointmentItem.findMany({ where: { tenantId, appointmentId } })
        ).map((item) => [item.serviceNameSnapshot, Number(item.priceSnapshot)]),
      );
    const earned = async () => {
      await adjust(4);
      return (await seen()).rewards[0].id;
    };

    // O prêmio seguia "reservado" e virava "usado" sem ela ter recebido nada.
    it("tirar o serviço grátis do atendimento devolve o prêmio", async () => {
      const reward = await earned();
      const next = await visit(ana, -3, [lash, spa]);
      await service.useReward(reward, { appointmentId: next });
      await edit(next, [lash]);
      expect(await states(ana)).toEqual([["Hidratação", "AVAILABLE"]]);
      expect(await priceOf(next)).toEqual({ Cílios: 90 });
    });

    // Ela veio para um serviço e fez dois (D-257): o que entrou depois conta.
    it("serviço incluído na visita concluída pode dar o selo, uma vez só", async () => {
      await program({ eligibleServiceIds: [spa] });
      const done = await visit(ana, 2);
      await sweep();
      expect(await stamps()).toBeNull();

      await edit(done, [lash, spa]);
      await sweep();
      expect(await stamps()).toBe(1);
      expect(
        await prisma.appointment.findFirst({ where: { tenantId, id: done } }),
      ).toMatchObject({ status: "COMPLETED" });

      // Selo que ela cancelou não volta porque a visita foi editada de novo.
      const [entry] = (await seen()).entries;
      await service.cancelStamp(entry.id, "Engano");
      await edit(done, [spa]);
      await edit(done, [lash, spa]);
      await sweep();
      expect(await stamps()).toBe(0);
    });

    // "Usar assim mesmo" e depois incluir o serviço cobrava o que era grátis.
    it("incluir o serviço do prêmio depois sai de graça, e desfazer devolve o preço", async () => {
      const reward = await earned();
      const next = await visit(ana, -3);
      await service.useReward(reward, { appointmentId: next });
      await edit(next, [lash, spa]);
      expect(await priceOf(next)).toEqual({ Cílios: 90, Hidratação: 0 });
      await service.undoReward(reward);
      expect(await priceOf(next)).toEqual({ Cílios: 90, Hidratação: 60 });
    });
  });

  describe("trocar quem indicou", () => {
    const R20 = "Desconto de R$ 20";
    let one: string;
    let two: string;
    let friend: string;
    const setup = (referrer: object = { kind: "DISCOUNT", amount: 20 }) =>
      referrals.saveProgram({
        friend: { kind: "DISCOUNT", amount: 20 },
        referrer: referrer as never,
        rewardValidDays: 90,
      });
    beforeEach(async () => {
      await setup();
      [one, two, friend] = [
        await customer("Maria A"),
        await customer("Maria B"),
        await customer("Amiga"),
      ];
    });
    const register = () =>
      referrals.register({ friendCustomerId: friend, referrerId: one });

    it("antes da visita: só muda o nome, e a amiga não perde nada", async () => {
      const { id } = await register();
      const { shareCode } = await referrals.inviteCodes(two);
      expect(
        await referrals.changeReferrer(id, { referrerCode: shareCode }),
      ).toMatchObject({ referrerId: two, referrerName: "Maria B" });
      await visit(friend, 2);
      await sweep();
      expect([await states(one), await states(two), await states(friend)]).toEqual([
        [],
        [[R20, "AVAILABLE"]],
        [[R20, "AVAILABLE"]],
      ]);
      const log = await prisma.activityLog.findFirstOrThrow({
        where: { tenantId, action: "referral.changed" },
      });
      expect(log.details).toMatchObject({ before: "Maria A", referrer: "Maria B" });
    });

    it("depois da visita: o prêmio não usado passa para a certa", async () => {
      const { id } = await register();
      await visit(friend, 2);
      await sweep();
      await Promise.all([
        referrals.changeReferrer(id, { referrerId: two }),
        referrals.changeReferrer(id, { referrerId: two }),
      ]);
      expect([await states(one), await states(two)]).toEqual([[], [[R20, "AVAILABLE"]]]);
      expect(
        await prisma.activityLog.count({ where: { tenantId, action: "referral.changed" } }),
      ).toBe(1);
    });

    it("prêmio já usado pela errada fica com ela, e a certa recebe o seu", async () => {
      const { id } = await register();
      await visit(friend, 5);
      await sweep();
      const [reward] = (await seen(one)).rewards;
      await service.useReward(reward.id, { appointmentId: await visit(one, 1) });
      await referrals.changeReferrer(id, { referrerId: two });
      expect([await states(one), await states(two)]).toEqual([
        [[R20, "USED"]],
        [[R20, "AVAILABLE"]],
      ]);
      // Voltar atrás não cria um segundo prêmio para quem já usou o dela... e
      // tira o da outra.
      await referrals.dismiss(id);
      expect(await states(two)).toEqual([[R20, "CANCELLED"]]);
    });

    it("em selos: saem do cartão da errada e entram no da certa, sem mexer no da amiga", async () => {
      await referrals.saveProgram({
        friend: { kind: "STAMPS", stamps: 1 },
        referrer: { kind: "STAMPS", stamps: 2 },
        rewardValidDays: 90,
      });
      const { id } = await register();
      await visit(friend, 2);
      await sweep();
      expect([await stamps(one), await stamps(friend)]).toEqual([2, 2]);
      await referrals.changeReferrer(id, { referrerId: two });
      expect([await stamps(one), await stamps(two), await stamps(friend)]).toEqual([0, 2, 2]);
    });

    it("não aceita a própria amiga, nem indicação desfeita", async () => {
      const { id } = await register();
      expect(await code(referrals.changeReferrer(id, { referrerId: friend }))).toBe(
        "REFERRAL_SELF",
      );
      await referrals.dismiss(id);
      expect(await code(referrals.changeReferrer(id, { referrerId: two }))).toBe(
        "REFERRAL_NOT_REGISTERED",
      );
    });

    it("amiga que virou dependente de quem indicou não gera prêmio", async () => {
      await register();
      await prisma.customerRelation.create({
        data: {
          tenantId,
          customerId: friend,
          relatedCustomerId: one,
          status: "CONFIRMED",
          proposedBy: "PROFESSIONAL",
        },
      });
      await visit(friend, 2);
      await sweep();
      expect(
        await prisma.loyaltyReward.count({ where: { tenantId, referralSide: "REFERRER" } }),
      ).toBe(0);
    });
  });

  describe("duas funções", () => {
    const invite = {
      friend: { kind: "DISCOUNT" as const, amount: 20 },
      referrer: { kind: "DISCOUNT" as const, amount: 20 },
      rewardValidDays: 90,
    };
    it("a área abre com qualquer uma das duas e fecha sem nenhuma, no mesmo link", async () => {
      await referrals.saveProgram(invite);
      await adjust(2);
      const link = await service.areaCode(ana);
      const area = () => readCustomerArea(prisma, link, "req");
      const shown = async () => {
        const found = await area();
        return found && [found.cardEnabled, found.card !== null, found.referral !== null];
      };
      expect(await shown()).toEqual([true, true, true]);
      await access(false, true);
      expect(await shown()).toEqual([false, false, true]);
      await access(true, false);
      expect(await shown()).toEqual([true, true, false]);
      await access(false, false);
      expect(await shown()).toBeNull();
      expect(await code(service.areaCode(await customer("Nova")))).toBe("LOYALTY_NOT_ENABLED");
      await access(false, true);
      expect(await shown()).toEqual([false, false, true]);
      await access(true, true);
      expect((await area())?.card?.stamps).toBe(2);
    });

    it("cada função cala só a parte dela: prêmio, conversa, lembrete e selo de indicação", async () => {
      await referrals.saveProgram(invite);
      const friend = await customer("Amiga", "5511987650102");
      await referrals.register({ friendCustomerId: friend, referrerId: ana });
      await visit(friend, 2);
      await sweep();
      await adjust(4);
      const next = await visit(ana, -2);
      const names = async () => (await seen()).rewards.map((row) => row.origin).sort();
      const talk = async () =>
        (await loyaltyByPhone(prisma, context, "5511987650101")).map((row) => [
          row.cardEnabled,
          row.rewards.length,
        ]);
      expect([await names(), await talk()]).toEqual([["CARD", "REFERRAL"], [[true, 2]]]);
      expect(await reminderLoyalty(prisma, tenantId, next)).not.toBeNull();
      await access(false, true);
      expect([await names(), await talk()]).toEqual([["REFERRAL"], [[false, 1]]]);
      expect(await reminderLoyalty(prisma, tenantId, next)).toBeNull();
      expect((await service.overview()).cards).toEqual([]);
      expect(
        await code(
          referrals.saveProgram({ ...invite, friend: { kind: "STAMPS", stamps: 1 } }),
        ),
      ).toBe("LOYALTY_NOT_ENABLED");
      await access(true, false);
      expect([await names(), await talk()]).toEqual([["CARD"], [[true, 1]]]);
      expect(await referrals.byPhone("5511987650199")).toBeNull();
      expect(await code(referrals.inviteCodes(ana))).toBe("REFERRAL_NOT_ENABLED");
      await access(false, false);
      expect([await names(), await talk()]).toEqual([[], []]);
    });
  });

  describe("medição", () => {
    it("compara cada cliente com ela mesma, e mudar a regra não recomeça o teste", async () => {
      // Antes do cartão, há 200 dias: 30 em 30. Depois: 20 em 20.
      for (const day of [320, 290, 260, 230, 180, 160, 140, 120, 100, 80, 60, 40, 20, 1]) {
        await visit(ana, day);
      }
      await sweep();
      const nova = await customer("Sem histórico");
      await visit(nova, 10);
      await sweep();
      await program({ stampsRequired: 6 });
      const result = await loyaltyMeasurement(prisma, tenantId);
      expect(result).toMatchObject({
        beforeDays: 30,
        compared: 1,
        customersWithCard: 2,
        earlier: 1,
        later: 0,
        notCompared: 1,
        ready: true,
        solid: false,
      });
      expect(result.changePercent!).toBeLessThan(-20);
      expect(result.endsOn! > result.startedOn!).toBe(true);
    });

    it("sem cartão ligado, não inventa número", async () => {
      await resetTenant(prisma, tenantId);
      expect(await loyaltyMeasurement(prisma, tenantId)).toMatchObject({
        afterDays: null,
        beforeDays: null,
        changePercent: null,
        ready: false,
        startedOn: null,
      });
    });
  });
});
