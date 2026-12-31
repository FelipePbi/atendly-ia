import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { recordAreaVisit } from "../../src/modules/loyalty/customer-area-visits.js";
import {
  chooseRecap,
  customerRecap,
  recapByPhone,
  recapSettings,
} from "../../src/modules/loyalty/customer-recap.js";
import { LoyaltyService } from "../../src/modules/loyalty/loyalty-service.js";
import { resetTenant } from "./support/reset-tenant.js";

/** Retrospectiva (D-267) no banco: de quem são as visitas, e quem a libera. */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenantId = "recap-tenant";
const PHONE = "5551988887777";
const SEASON = new Date("2026-12-30T15:00:00Z");
const context = {
  tenantId,
  userId: "owner-1",
  requestId: "req-recap",
  caller: "ai-orchestrator" as const,
};

describe.skipIf(!connectionString)("retrospectiva", () => {
  let prisma: PrismaClient;
  let ana: string;
  let leo: string;
  let lash: string;

  async function visit(startAt: string, customerId = ana, withService = true) {
    const start = new Date(startAt);
    await prisma.appointment.create({
      data: {
        tenantId,
        customerId,
        source: "INTEGRATION",
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        status: "COMPLETED",
        createdBy: "import",
        title: withService ? null : "Particular",
        items: withService
          ? {
              create: [
                {
                  service: {
                    connect: { tenantId_id: { tenantId, id: lash } },
                  },
                  serviceNameSnapshot: "Cílios",
                  priceTypeSnapshot: "FIXED",
                  priceSnapshot: 91.37,
                },
              ],
            }
          : undefined,
      },
    });
  }
  const access = (data: object) =>
    prisma.loyaltyAccess.update({ where: { tenantId }, data });

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  });
  afterAll(async () => {
    await resetTenant(prisma, tenantId);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await resetTenant(prisma, tenantId);
    await prisma.calendarSettings.deleteMany({ where: { tenantId } });
    await prisma.calendarSettings.create({
      data: { tenantId, source: "AVENLY", timezone: "America/Sao_Paulo" },
    });
    await prisma.loyaltyAccess.create({
      data: {
        tenantId,
        enabled: true,
        referralEnabled: false,
        recapEnabled: true,
      },
    });
    lash = (
      await prisma.service.create({
        data: {
          tenantId,
          name: "Cílios",
          durationMinutes: 60,
          priceType: "FIXED",
          price: 91.37,
        },
      })
    ).id;
    ana = (
      await prisma.customer.create({
        data: { tenantId, name: "Ana", phone: PHONE, normalizedPhone: PHONE },
      })
    ).id;
    leo = (await prisma.customer.create({ data: { tenantId, name: "Léo" } })).id;
    await prisma.customerRelation.create({
      data: {
        tenantId,
        customerId: leo,
        relatedCustomerId: ana,
        proposedBy: "PROFESSIONAL",
        status: "CONFIRMED",
      },
    });
    await visit("2025-02-10T15:00:00Z");
    await visit("2026-03-10T15:00:00Z");
    await visit("2026-05-10T15:00:00Z");
    // 22h de 31/12 em São Paulo: já é 2027 em UTC, e ainda é 2026 para ela.
    await visit("2027-01-01T01:00:00Z", ana, false);
    for (const day of ["01", "02", "03"]) {
      await visit(`2026-06-${day}T15:00:00Z`, leo);
    }
  });

  const JANUARY = new Date("2027-01-05T15:00:00Z");

  it("conta o importado no fuso do negócio, e as do filho ficam fora", async () => {
    expect(await customerRecap(prisma, tenantId, ana, JANUARY)).toEqual({
      year: 2026,
      visits: 3,
      topMonth: null,
      favoriteService: "Cílios",
      since: "2025-02",
    });
    expect(await recapSettings(prisma, tenantId, JANUARY)).toEqual({
      on: true,
      open: true,
      year: 2026,
      customers: 1,
      visitsWithoutService: 1,
      used: { opened: 0, ownPhoto: 0, shared: 0 },
    });
  });

  it("some fora da época, sem a função e escondida pela profissional", async () => {
    const read = (now = SEASON) => customerRecap(prisma, tenantId, ana, now);
    expect(await read()).not.toBeNull();
    expect(await read(new Date("2027-01-11T15:00:00Z"))).toBeNull();
    expect((await chooseRecap(prisma, tenantId, false)).on).toBe(false);
    expect(await read()).toBeNull();
    expect(await recapByPhone(prisma, context, PHONE, SEASON)).toBeNull();
    expect((await chooseRecap(prisma, tenantId, true)).on).toBe(true);
    await access({ recapEnabled: false });
    expect(await read()).toBeNull();
  });

  it("pelo WhatsApp: acha a dona, e não diz por que não achou", async () => {
    const ask = (phone: string) => recapByPhone(prisma, context, phone, SEASON);
    expect(await ask(PHONE)).toEqual({ year: 2026, customerId: ana, areaCustomerId: ana });
    const none = { year: 2026, customerId: null, areaCustomerId: null };
    expect(await ask("5551900000000")).toEqual(none);
    // Sem visitas bastantes, vai o link da página de quem é titular (31/12/2026).
    const bia = await prisma.customer.create({
      data: {
        tenantId,
        name: "Bia",
        phone: "5551977776666",
        normalizedPhone: "5551977776666",
      },
    });
    expect(await ask("5551977776666")).toEqual({ ...none, areaCustomerId: bia.id });
    await prisma.customer.update({
      where: { tenantId_id: { tenantId, id: ana } },
      data: { loyaltyOptOutAt: SEASON, loyaltyOptOutBy: "CUSTOMER" },
    });
    expect(await ask(PHONE)).toEqual(none);
    // Sem cartão nem indicação a página não abre: não há o que mandar.
    await access({ enabled: false });
    expect(await ask(PHONE)).toBeNull();
  });

  // O banco tem a própria lista de toques: sem ela, o acesso inteiro se perdia.
  it("guarda que ela abriu a retrospectiva e criou o story", async () => {
    const loyalty = new LoyaltyService(prisma, { ...context, caller: "bff" });
    await loyalty.saveProgram({
      stampsRequired: 10,
      reward: { kind: "SERVICE", serviceId: lash },
      eligibleServiceIds: [],
      onTimeBonus: 1,
      expiryNoticeDays: 30,
      rewardValidDays: 90,
      reminderLine: true,
      cardColor: "#993556",
    });
    await recordAreaVisit(prisma, {
      token: await loyalty.areaCode(ana),
      parts: ["CARD"],
      actions: ["RECAP", "STORY"],
      viewerTenantId: null,
    });
    const saved = await prisma.customerAreaVisit.findFirstOrThrow({
      where: { tenantId },
    });
    expect(saved.actions).toEqual(["RECAP", "STORY"]);
  });

  // D-274 (2026-12-30): clientes, e não toques, e só desta edição.
  it("conta quantas clientes abriram, compartilharam e puseram foto", async () => {
    const opened = (customerId: string, at: string, actions: string[]) =>
      prisma.customerAreaVisit.create({
        data: {
          tenantId,
          customerId,
          openedAt: new Date(at),
          lastSeenAt: new Date(at),
          parts: ["CARD"],
          actions,
        },
      });
    await opened(ana, "2026-12-20T15:00:00Z", ["RECAP", "OWN_PHOTO"]);
    await opened(ana, "2027-01-02T15:00:00Z", ["RECAP", "SHARE"]);
    await opened(leo, "2026-12-21T15:00:00Z", ["RECAP"]);
    await opened(leo, "2026-12-22T15:00:00Z", ["BOOK"]);
    // A edição passada, e 1º de dezembro ainda não chegou para o negócio.
    await opened(leo, "2026-01-05T15:00:00Z", ["RECAP", "SHARE"]);
    await opened(leo, "2026-12-01T01:00:00Z", ["OWN_PHOTO"]);
    const { used } = await recapSettings(prisma, tenantId, JANUARY);
    expect(used).toEqual({ opened: 2, ownPhoto: 1, shared: 1 });
  });
});
