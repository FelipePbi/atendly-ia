import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import {
  attachReminderLoyalty,
  loyaltyByPhone,
  oneVisitFromReward,
  type ReminderLoyalty,
  reminderLoyalty,
  rememberAnnouncedLink,
} from "../../src/modules/loyalty/loyalty-conversation.js";
import { runLoyaltySweep } from "../../src/modules/loyalty/loyalty-ledger.js";
import {
  LoyaltyService,
  type ProgramInput,
} from "../../src/modules/loyalty/loyalty-service.js";
import { registerLoyaltyRoutes } from "../../src/modules/loyalty/routes.js";
import { registerPlatformRoutes } from "../../src/modules/platform/routes.js";
import {
  deriveInternalToken,
  SERVICE_AUDIENCE,
} from "../../src/shared/auth/internal-credentials.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { TEST_INTERNAL_SERVICE_TOKEN } from "../unit/support/test-env.js";
import { resetTenant } from "./support/reset-tenant.js";

/** Fidelidade na conversa (D-247): o que a IA lê e pode, lembrete e Retorno. */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenantId = "loyalty-talk-tenant";
const DAY = 86_400_000;
const PHONE = "5551999997777";

describe.skipIf(!connectionString)("fidelidade na conversa", () => {
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let owner: LoyaltyService;
  let ai: LoyaltyService;
  let ana: string;
  let lash: string;
  let spa: string;

  const context = (caller: "ai-orchestrator" | "bff") => ({
    tenantId,
    userId: "owner-1",
    requestId: "req-talk",
    caller,
  });
  const enable = async (extra: Partial<ProgramInput> = {}) => {
    await owner.saveProgram({
      stampsRequired: 4,
      reward: { kind: "SERVICE", serviceId: spa },
      eligibleServiceIds: [],
      onTimeBonus: 0,
      expiryNoticeDays: 30,
      rewardValidDays: 90,
      reminderLine: true,
      cardColor: "#993556",
      ...extra,
    });
    await prisma.loyaltyProgram.updateMany({
      where: { tenantId, endedAt: null },
      data: { activatedAt: new Date(Date.now() - 200 * DAY) },
    });
  };
  async function visit(
    daysAgo: number,
    options: { customerId?: string; serviceIds?: string[] } = {},
  ): Promise<string> {
    // O dia é o de São Paulo: depois das 21h, o de UTC já virou.
    const startAt = new Date(Date.now() - 3 * 3_600_000 - daysAgo * DAY);
    startAt.setUTCHours(18, 0, 0, 0);
    const row = await prisma.appointment.create({
      data: {
        tenantId,
        customerId: options.customerId ?? ana,
        source: "USER",
        startAt,
        endAt: new Date(startAt.getTime() + 3_600_000),
        status: daysAgo > 0 ? "COMPLETED" : "CONFIRMED",
        createdBy: "owner-1",
        items: {
          create: (options.serviceIds ?? [lash]).map((serviceId) => ({
            service: {
              connect: { tenantId_id: { tenantId, id: serviceId } },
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
  /** Quatro visitas: um prêmio liberado. */
  async function earnReward(): Promise<string> {
    for (const day of [80, 60, 40, 20]) await visit(day);
    await sweep();
    return (await owner.customer(ana)).rewards[0].id;
  }

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    owner = new LoyaltyService(prisma, context("bff"));
    ai = new LoyaltyService(prisma, context("ai-orchestrator"));
    app = Fastify();
    app.setErrorHandler((error, _request, reply) =>
      error instanceof AppError
        ? reply.code(error.statusCode).send({ error: { code: error.code } })
        : reply.code(500).send({ error: { code: (error as Error).message } }),
    );
    await registerLoyaltyRoutes(app, prisma);
  });
  afterAll(async () => {
    await app.close();
    await resetTenant(prisma, tenantId);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await resetTenant(prisma, tenantId);
    await prisma.calendarSettings.deleteMany({ where: { tenantId } });
    await prisma.calendarSettings.create({
      data: { tenantId, source: "AVENLY", timezone: "America/Sao_Paulo" },
    });
    ana = (
      await prisma.customer.create({
        data: {
          tenantId,
          name: "Ana Paula",
          phone: `+${PHONE}`,
          normalizedPhone: PHONE,
        },
      })
    ).id;
    [lash, spa] = await Promise.all(
      [
        ["Cílios", 90],
        ["Hidratação", 60],
      ].map(async ([name, price]) => {
        const row = await prisma.service.create({
          data: {
            tenantId,
            name: String(name),
            durationMinutes: 60,
            priceType: "FIXED",
            price: Number(price),
          },
        });
        return row.id;
      }),
    );
  });

  describe("cartão de quem escreve", () => {
    const read = (phone = PHONE) =>
      loyaltyByPhone(prisma, context("ai-orchestrator"), phone);

    it("negócio que nunca ligou a Fidelidade não tem nada a dizer", async () => {
      expect(await read()).toEqual([]);
    });

    it("traz selos e prêmios pelo número, com ou sem o nono dígito", async () => {
      await enable();
      const rewardId = await earnReward();
      await visit(5);
      await sweep();
      for (const phone of [PHONE, "555199997777"]) {
        expect(await read(phone)).toMatchObject([
          {
            customerId: ana,
            participates: true,
            card: { stamps: 1, stampsRequired: 4, visitsLeft: 3 },
            rewards: [{ id: rewardId, serviceId: spa, reservedFor: null }],
          },
        ]);
      }
      expect(await read("5551988880000")).toEqual([]);
    });

    // O número da filha não pode abrir o cartão da mãe.
    it("quem depende de outra pessoa não recebe os dados dela", async () => {
      await enable();
      const bia = await prisma.customer.create({
        data: { tenantId, name: "Bia", normalizedPhone: "5551988887777" },
      });
      await prisma.customerRelation.create({
        data: {
          tenantId,
          customerId: bia.id,
          relatedCustomerId: ana,
          proposedBy: "PROFESSIONAL",
          status: "CONFIRMED",
        },
      });
      expect(await read("5551988887777")).toEqual([]);
    });

    it("quem pediu para sair pode voltar; quem a profissional tirou, não", async () => {
      await enable();
      await ai.setParticipation(ana, false, "CUSTOMER");
      expect(await read()).toMatchObject([
        { participates: false, card: null, rewards: [] },
      ]);
      await ai.setParticipation(ana, true, "CUSTOMER");
      expect(await read()).toMatchObject([{ participates: true }]);
      await owner.setParticipation(ana, false);
      expect(await read()).toEqual([]);
      await expect(
        ai.setParticipation(ana, true, "CUSTOMER"),
      ).rejects.toMatchObject({ code: "LOYALTY_REMOVED_BY_OWNER" });
      const left = await prisma.activityLog.findMany({
        where: { tenantId, action: "loyalty.left" },
        orderBy: { occurredAt: "asc" },
      });
      expect(left.map((row) => row.details)).toEqual([
        { by: "CUSTOMER" },
        { by: "OWNER" },
      ]);
    });
  });

  describe("prêmio combinado na conversa", () => {
    it("reserva para o horário que vem, com o serviço de graça, e repetir não muda", async () => {
      await enable();
      const rewardId = await earnReward();
      const next = await visit(-5, { serviceIds: [lash, spa] });
      for (let time = 0; time < 2; time += 1) {
        expect(await ai.reserveReward(rewardId, next)).toMatchObject({
          state: "RESERVED",
          appointmentId: next,
        });
      }
      const items = await prisma.appointmentItem.findMany({
        where: { appointmentId: next },
        orderBy: { serviceNameSnapshot: "asc" },
      });
      expect(items.map((item) => Number(item.priceSnapshot))).toEqual([90, 0]);
      expect(
        await prisma.activityLog.count({
          where: { tenantId, action: "loyalty.reward_reserved" },
        }),
      ).toBe(1);
    });

    // Dar baixa é da profissional: a IA não usa prêmio em visita que já passou.
    it("recusa visita que já aconteceu e horário só com o prêmio", async () => {
      await enable();
      const rewardId = await earnReward();
      const past = await visit(1);
      await expect(ai.reserveReward(rewardId, past)).rejects.toMatchObject({
        code: "LOYALTY_APPOINTMENT_NOT_UPCOMING",
      });
      const alone = await visit(-3, { serviceIds: [spa] });
      await expect(ai.reserveReward(rewardId, alone)).rejects.toMatchObject({
        code: "LOYALTY_REWARD_NEEDS_PAID_SERVICE",
      });
    });
  });

  describe("linha do lembrete", () => {
    const line = (appointmentId: string) =>
      reminderLoyalty(prisma, tenantId, appointmentId);

    it("sem Fidelidade, com a linha desligada ou fora do programa, o lembrete não muda", async () => {
      const next = await visit(-2);
      expect(await line(next)).toBeNull();
      await enable({ reminderLine: false });
      expect(await line(next)).toBeNull();
      await enable();
      expect(await line(next)).not.toBeNull();
      await owner.setParticipation(ana, false);
      expect(await line(next)).toBeNull();
    });

    it("diz onde o cartão chega e leva o link na primeira vez", async () => {
      await enable();
      await visit(30);
      await sweep();
      const next = await visit(-2);
      expect(await line(next)).toMatchObject({
        stamps: 2,
        stampsRequired: 4,
        completes: false,
        reserved: null,
        available: null,
        announces: ["first"],
      });
      expect((await line(next))?.areaCode).toMatch(/^[\w-]{32}$/u);
    });

    it("avisa quando a visita completa o cartão, e o seguinte não repete a conta", async () => {
      await enable();
      for (const day of [60, 40, 20]) await visit(day);
      await sweep();
      const next = await visit(-2);
      const later = await visit(-9);
      expect(await line(next)).toMatchObject({
        stamps: 4,
        completes: true,
        rewardName: "Hidratação",
      });
      expect(await line(later)).toBeNull();
    });

    // O lembrete vai para o número de quem é atendida.
    it("dependente com número próprio não recebe o link da responsável", async () => {
      await enable();
      const bia = await prisma.customer.create({
        data: { tenantId, name: "Bia", normalizedPhone: "5551988887777" },
      });
      await prisma.customerRelation.create({
        data: {
          tenantId,
          customerId: bia.id,
          relatedCustomerId: ana,
          proposedBy: "PROFESSIONAL",
          status: "CONFIRMED",
        },
      });
      expect(await line(await visit(-2, { customerId: bia.id }))).toBeNull();
    });

    it("o link só volta por um motivo novo, depois de a mensagem sair", async () => {
      await enable();
      const next = await visit(-2);
      const intent = await prisma.appointmentNotificationIntent.create({
        data: {
          tenantId,
          appointmentId: next,
          kind: "REMINDER",
          slot: "FIRST",
          appointmentVersion: 1,
          dueAt: new Date(),
        },
      });
      const claimed = {
        id: intent.id,
        tenantId,
        appointmentId: next,
        kind: "REMINDER",
        facts: { customerName: "Ana" } as {
          customerName: string;
          loyalty?: ReminderLoyalty;
        },
      };
      await attachReminderLoyalty(prisma, [claimed], (error) => {
        throw error;
      });
      expect(claimed.facts.loyalty?.areaCode).not.toBeNull();
      // Reivindicado e não entregue: o link continua devido.
      expect((await line(next))?.areaCode).not.toBeNull();
      await rememberAnnouncedLink(prisma, tenantId, intent.id);
      expect(await line(next)).toMatchObject({ areaCode: null, announces: [] });
      await earnReward();
      expect((await line(next))?.announces).toEqual([
        expect.stringMatching(/^reward:/u),
      ]);
    });

    it("uma falha não segura os outros lembretes", async () => {
      await enable();
      const next = await visit(-2);
      const errors: unknown[] = [];
      const good = {
        id: "nao-existe",
        tenantId,
        appointmentId: next,
        kind: "REMINDER",
        facts: {},
      };
      await attachReminderLoyalty(prisma, [good], (error) =>
        errors.push(error),
      );
      expect(errors).toHaveLength(1);
    });
  });

  it("Retorno: só quem está a uma visita do prêmio", async () => {
    await enable();
    for (const day of [60, 40]) await visit(day);
    await sweep();
    expect(await oneVisitFromReward(prisma, tenantId, [ana])).toEqual(new Map());
    await visit(20);
    await sweep();
    expect(await oneVisitFromReward(prisma, tenantId, [ana])).toEqual(
      new Map([[ana, "Hidratação"]]),
    );
  });

  // D-248: desligar para uma conta não pode deixar a IA falando do cartão.
  it("função retirada: a cliente não ouve mais do cartão, e tudo volta depois", async () => {
    await enable();
    for (const day of [60, 40, 20]) await visit(day);
    await sweep();
    const next = await visit(-2);
    const seen = async () => ({
      talk: (await loyaltyByPhone(prisma, context("ai-orchestrator"), PHONE))
        .length,
      line: (await reminderLoyalty(prisma, tenantId, next)) !== null,
      near: (await oneVisitFromReward(prisma, tenantId, [ana])).size,
    });
    expect(await seen()).toEqual({ talk: 1, line: true, near: 1 });
    const platform = Fastify();
    await registerPlatformRoutes(platform, prisma);
    const set = (enabled: boolean, use: "command" | "platform" = "platform") =>
      platform
        .inject({
          method: "PUT",
          url: "/internal/platform/loyalty-access",
          headers: {
            authorization: `Bearer ${deriveInternalToken(TEST_INTERNAL_SERVICE_TOKEN, "bff", SERVICE_AUDIENCE, use)}`,
          },
          payload: { tenantId, feature: "LOYALTY", enabled },
        })
        // O BFF lê `{ ok: true }` direto, como nas outras rotas da administração:
        // com um envelope em volta, ligar a função falhava sempre (simulação de
        // 2026-12-29).
        .then((response) =>
          response.body === '{"ok":true}' ? response.statusCode : response.body,
        );
    expect(await set(false, "command")).not.toBe(200);
    expect(await set(false)).toBe(200);
    expect(await seen()).toEqual({ talk: 0, line: false, near: 0 });
    const bia = await prisma.customer.create({ data: { tenantId, name: "Bia" } });
    await expect(owner.areaCode(bia.id)).rejects.toMatchObject({
      code: "LOYALTY_NOT_ENABLED",
    });
    expect((await owner.customer(ana)).card).toBeNull();
    expect(await set(true)).toBe(200);
    // Desligar esconde, e não apaga: os selos continuam lá.
    expect((await owner.customer(ana)).card?.stamps).toBe(3);
    expect(await seen()).toEqual({ talk: 1, line: true, near: 1 });
    await platform.close();
  });

  it("a IA só alcança as rotas da conversa, e a pessoa não as alcança", async () => {
    await enable();
    const call = (caller: "ai-orchestrator" | "bff", url: string) =>
      app
        .inject({
          url,
          headers: {
            authorization: `Bearer ${deriveInternalToken(TEST_INTERNAL_SERVICE_TOKEN, caller, SERVICE_AUDIENCE, "command")}`,
            "x-tenant-id": tenantId,
            "x-user-id": "u1",
            "x-request-id": "r1",
          },
        })
        .then((response) => response.statusCode);
    const talk = `/internal/loyalty/conversation?phone=${PHONE}`;
    expect(await call("ai-orchestrator", talk)).toBe(200);
    expect(await call("bff", talk)).toBe(403);
    expect(await call("ai-orchestrator", "/internal/loyalty/overview")).toBe(403);
  });
});
