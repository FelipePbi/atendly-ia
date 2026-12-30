import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { AvenlyAppointmentLifecycleService } from "../../src/modules/appointments/appointment-lifecycle-service.js";
import { readCustomerArea } from "../../src/modules/loyalty/customer-area.js";
import { loyaltyByPhone } from "../../src/modules/loyalty/loyalty-conversation.js";
import { runLoyaltySweep } from "../../src/modules/loyalty/loyalty-ledger.js";
import { LoyaltyService } from "../../src/modules/loyalty/loyalty-service.js";
import {
  readReferralInvite,
  type ReferralProgramInput,
  ReferralService,
} from "../../src/modules/loyalty/referral-service.js";
import { registerLoyaltyRoutes } from "../../src/modules/loyalty/routes.js";
import {
  deriveInternalToken,
  SERVICE_AUDIENCE,
} from "../../src/shared/auth/internal-credentials.js";
import { instantToLocalDateTime } from "../../src/shared/date-time/calendar-date-time.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { TEST_INTERNAL_SERVICE_TOKEN } from "../unit/support/test-env.js";
import { resetTenant } from "./support/reset-tenant.js";

/** Indique e ganhe (D-249) contra PostgreSQL real. */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenantId = "referral-tenant";
const other = "referral-other-tenant";
const DAY = 86_400_000;

describe.skipIf(!connectionString)("indique e ganhe", () => {
  let prisma: PrismaClient;
  let loyalty: LoyaltyService;
  let referrals: ReferralService;
  let talk: ReferralService;
  let lifecycle: AvenlyAppointmentLifecycleService;
  let maria: string;
  let lash: string;
  let spa: string;

  const discount: ReferralProgramInput = {
    friend: { kind: "DISCOUNT", amount: 20 },
    referrer: { kind: "DISCOUNT", amount: 20 },
    rewardValidDays: 90,
  };
  const context = (caller: "ai-orchestrator" | "bff", tenant = tenantId) => ({
    tenantId: tenant,
    userId: "owner-1",
    requestId: "req-referral",
    caller,
  });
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
    status = daysAgo > 0 ? "COMPLETED" : "CONFIRMED",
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
        status,
        createdBy: "owner-1",
        items: {
          create: serviceIds.map((id) => ({
            service: { connect: { tenantId_id: { tenantId, id } } },
            serviceNameSnapshot: "Serviço",
            priceTypeSnapshot: "FIXED" as const,
            priceSnapshot: 90,
          })),
        },
      },
    });
    return row.id;
  }
  const inviteOf = async (customerId: string) =>
    (await referrals.inviteCodes(customerId)).code;
  const sweep = () =>
    runLoyaltySweep(prisma, {
      onError: (error) => {
        throw error;
      },
    });
  const rewards = async (customerId: string) =>
    (await loyalty.customer(customerId)).rewards.map((row) => [
      row.name,
      row.state,
    ]);
  const card = (extra = {}) =>
    loyalty.saveProgram({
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

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    loyalty = new LoyaltyService(prisma, context("bff"));
    referrals = new ReferralService(prisma, context("bff"));
    talk = new ReferralService(prisma, context("ai-orchestrator"));
    lifecycle = new AvenlyAppointmentLifecycleService(prisma, tenantId, "owner-1");
  });
  beforeEach(async () => {
    await resetTenant(prisma, tenantId);
    await resetTenant(prisma, other);
    maria = await customer("Maria Silva", "5511987650001");
    const service = async (name: string) =>
      (
        await prisma.service.create({
          data: { tenantId, name, durationMinutes: 60, priceType: "FIXED", price: 60 },
        })
      ).id;
    lash = await service("Cílios");
    spa = await service("Hidratação");
    await referrals.saveProgram(discount);
  });
  afterAll(async () => {
    await resetTenant(prisma, tenantId);
    await resetTenant(prisma, other);
    await prisma.$disconnect();
  });

  it("pelo link: a amiga usa já na primeira visita, e quem indicou ganha depois dela", async () => {
    const invite = await inviteOf(maria);
    expect(await inviteOf(maria)).toBe(invite);
    const { registered, referral } = await talk.fromConversation({
      phone: "+55 11 98765-0002",
      name: "Ana",
      code: invite,
    });
    expect(registered).toBe(true);
    expect(referral).toMatchObject({
      status: "CONFIRMED",
      friendOffer: "Desconto de R$ 20",
      reward: { kind: "DISCOUNT", amount: 20 },
    });
    // Nada do que volta para a conversa diz quem indicou.
    expect(JSON.stringify(referral)).not.toContain("Maria");

    // O número guardado sem o nono dígito é a mesma pessoa.
    const ana = await customer("Ana", "551187650002");
    const first = await visit(ana, -2);
    const reserved = await new LoyaltyService(
      prisma,
      context("ai-orchestrator"),
    ).reserveReward(referral?.reward?.id ?? "", first);
    expect(reserved).toMatchObject({ customerId: ana, state: "RESERVED", origin: "REFERRAL" });
    await sweep();
    expect(await rewards(maria)).toEqual([]);

    await prisma.appointment.update({
      where: { id: first },
      data: {
        status: "COMPLETED",
        startAt: new Date(Date.now() - 2 * DAY),
        endAt: new Date(Date.now() - 2 * DAY + 3_600_000),
      },
    });
    await Promise.all([sweep(), sweep()]);
    expect(await rewards(maria)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
    expect(await rewards(ana)).toEqual([["Desconto de R$ 20", "USED"]]);
    const overview = await referrals.overview();
    // A tela dizia o dia da varredura, e não o da visita (2026-12-29).
    expect(overview.items[0].cameOn).toBe(
      instantToLocalDateTime(new Date(Date.now() - 2 * DAY), "America/Sao_Paulo").date,
    );
    expect(overview.totals).toEqual({ came: 1, waiting: 0, revenue: 90 });
    expect(overview.ranking).toEqual([
      { customerId: maria, name: "Maria Silva", came: 1, waiting: 0, revenue: 90 },
    ]);
  });

  it("na conversa: guarda o nome dito, espera a profissional e só então libera", async () => {
    const ana = await customer("Ana", "5511987650002");
    const first = await talk.fromConversation({
      phone: "5511987650002",
      referredBy: "Maria",
    });
    expect(first).toMatchObject({
      registered: true,
      referral: { status: "PENDING", reward: null },
    });
    expect(await rewards(ana)).toEqual([]);
    const [question] = (await referrals.questions()).pending;
    expect(question).toMatchObject({ friendName: "Ana", claimedName: "Maria" });
    await referrals.resolve(question.id, { referrerId: maria });
    expect(await rewards(ana)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
    // Vale a primeira: o segundo nome e um convite de outra não mudam nada.
    const bia = await customer("Bia", "5511987650003");
    for (const input of [
      { referredBy: "Bia" },
      { code: await inviteOf(bia) },
    ]) {
      expect(
        (await talk.fromConversation({ phone: "5511987650002", ...input })).registered,
      ).toBe(false);
    }
    expect((await referrals.customer(ana)).referredBy?.referrerName).toBe("Maria Silva");
  });

  // Simulação de 2026-12-29: cadastrada depois da conversa, a amiga ficava sem
  // o desconto até a varredura seguinte, de dez em dez minutos.
  it("quem vira cliente depois da conversa recebe na hora em que a dúvida é resolvida", async () => {
    await talk.fromConversation({ phone: "5511987650002", referredBy: "Maria" });
    const ana = await customer("Ana", "5511987650002");
    const [question] = (await referrals.questions()).pending;
    await referrals.resolve(question.id, { referrerId: maria });
    expect(await rewards(ana)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
    // E o prêmio aparece uma vez só para a conversa.
    expect((await talk.byPhone("5511987650002"))?.reward).toBeNull();
  });

  it("código falado: libera na hora, do jeito que ela escrever", async () => {
    const { shareCode } = await referrals.inviteCodes(maria);
    expect(shareCode).toMatch(/^MARIA\d{4}$/u);
    expect((await referrals.inviteCodes(maria)).shareCode).toBe(shareCode);
    const digits = shareCode.slice(-4);
    const said = async (phone: string, code: string) =>
      (await talk.fromConversation({ phone, code })).referral?.status;
    expect(await said("5511987650011", shareCode)).toBe("CONFIRMED");
    expect(await said("5511987650012", `maria ${digits}`)).toBe("CONFIRMED");
    // Só os números valem depois que ela disse o nome.
    expect(await said("5511987650013", digits)).toBe("ELIGIBLE");
    await talk.fromConversation({ phone: "5511987650013", referredBy: "Maria" });
    expect(await said("5511987650013", digits)).toBe("CONFIRMED");
    // Código errado não registra nem apaga o nome que ela já disse.
    await talk.fromConversation({ phone: "5511987650014", referredBy: "Maria" });
    const wrong = digits === "1000" ? "1001" : "1000";
    expect(await said("5511987650014", `MARIA${wrong}`)).toBe("PENDING");
  });

  it("a profissional anota pelo código, e o errado é recusado", async () => {
    const [ana, bia] = [await customer("Ana"), await customer("Bia")];
    const { shareCode } = await referrals.inviteCodes(maria);
    expect(
      await referrals.register({ friendCustomerId: ana, referrerCode: shareCode.toLowerCase() }),
    ).toMatchObject({ referrerId: maria, status: "CONFIRMED" });
    expect(
      await code(referrals.register({ friendCustomerId: bia, referrerCode: "NINGUEM1234" })),
    ).toBe("REFERRAL_CODE_NOT_FOUND");
    const acento = await customer("Conceição Silva");
    expect((await referrals.inviteCodes(acento)).shareCode).toMatch(/^CONCEICAO\d{4}$/u);
    const semNome = await prisma.customer.create({ data: { tenantId } });
    expect((await referrals.inviteCodes(semNome.id)).shareCode).toMatch(/^AMIGA\d{4}$/u);
    // O código de um negócio não vale no outro.
    const foreign = new ReferralService(prisma, context("bff", other));
    await foreign.saveProgram(discount);
    const theirs = await prisma.customer.create({ data: { tenantId: other, name: "Zoe" } });
    expect(
      await code(foreign.register({ friendCustomerId: theirs.id, referrerCode: shareCode })),
    ).toBe("REFERRAL_CODE_NOT_FOUND");
  });

  it("à mão: vale até 30 dias depois da primeira visita", async () => {
    const [late, old] = [await customer("Tarde"), await customer("Antiga")];
    await visit(late, 29);
    await visit(old, 32);
    expect((await referrals.customer(late)).canNote).toBe(true);
    expect((await referrals.customer(old)).canNote).toBe(false);
    await referrals.register({ friendCustomerId: late, referrerId: maria });
    expect(
      await code(referrals.register({ friendCustomerId: old, referrerId: maria })),
    ).toBe("REFERRAL_FRIEND_NOT_NEW");
    expect(
      await code(referrals.register({ friendCustomerId: late, referrerId: old })),
    ).toBe("REFERRAL_ALREADY_REGISTERED");
    await sweep();
    expect(await rewards(maria)).toHaveLength(1);
  });

  it("não vale: ela mesma, a família dela, nem telefone que já foi atendido", async () => {
    const child = await customer("Filho");
    await prisma.customerRelation.create({
      data: {
        tenantId,
        customerId: child,
        relatedCustomerId: maria,
        status: "CONFIRMED",
        proposedBy: "PROFESSIONAL",
      },
    });
    for (const [friendCustomerId, referrerId] of [
      [maria, maria],
      [child, maria],
      [maria, child],
    ]) {
      expect(await code(referrals.register({ friendCustomerId, referrerId }))).toBe(
        "REFERRAL_SELF",
      );
    }
    const invite = await inviteOf(maria);
    expect(
      (await talk.fromConversation({ phone: "5511987650001", code: invite })).registered,
    ).toBe(false);
    await visit(await customer("Já Veio", "5511987650009"), 3);
    const known = await talk.fromConversation({ phone: "5511987650009", code: invite });
    expect(known).toMatchObject({ registered: false, referral: { status: "NONE" } });
    expect(await prisma.referral.count({ where: { tenantId } })).toBe(0);
  });

  it("falta marcada depois: quem indicou perde o não usado, e a indicação volta a esperar", async () => {
    const ana = await customer("Ana");
    await referrals.register({ friendCustomerId: ana, referrerId: maria });
    const came = await visit(ana, 3);
    await sweep();
    expect(await rewards(maria)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
    await lifecycle.markNoShow(came, {});
    expect(await rewards(maria)).toEqual([["Desconto de R$ 20", "CANCELLED"]]);
    await sweep();
    expect((await referrals.overview()).totals).toMatchObject({ came: 0, waiting: 1 });
    await visit(ana, 2);
    await sweep();
    // O mesmo prêmio volta: uma indicação nunca vira dois.
    expect(await rewards(maria)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
  });

  it("selos: caem no cartão dos dois lados depois da visita e saem com a falta", async () => {
    expect(
      await code(
        referrals.saveProgram({ ...discount, referrer: { kind: "STAMPS", stamps: 2 } }),
      ),
    ).toBe("LOYALTY_NOT_ENABLED");
    await card();
    await prisma.loyaltyProgram.updateMany({
      where: { tenantId },
      data: { activatedAt: new Date(Date.now() - 100 * DAY) },
    });
    await referrals.saveProgram({
      friend: { kind: "STAMPS", stamps: 1 },
      referrer: { kind: "STAMPS", stamps: 4 },
      rewardValidDays: 90,
    });
    const ana = await customer("Ana");
    await referrals.register({ friendCustomerId: ana, referrerId: maria });
    expect(await rewards(ana)).toEqual([]);
    const came = await visit(ana, 3);
    await sweep();
    expect((await loyalty.customer(ana)).card?.stamps).toBe(2);
    // Quatro selos numa meta de quatro: completa e libera o prêmio do cartão.
    expect(await rewards(maria)).toEqual([["Hidratação", "AVAILABLE"]]);
    await lifecycle.markNoShow(came, {});
    expect(await rewards(maria)).toEqual([["Hidratação", "CANCELLED"]]);
    expect((await loyalty.customer(maria)).card?.stamps).toBe(0);
  });

  it("a indicação registrada guarda a recompensa do dia, mesmo mudando ou desligando", async () => {
    const [ana, bia] = [await customer("Ana"), await customer("Bia")];
    await referrals.register({ friendCustomerId: ana, referrerId: maria });
    await referrals.saveProgram({
      ...discount,
      referrer: { kind: "TEXT", text: "Um brinde" },
    });
    await referrals.turnOff();
    expect(
      await code(referrals.register({ friendCustomerId: bia, referrerId: maria })),
    ).toBe("REFERRAL_NOT_ENABLED");
    await visit(ana, 2);
    await sweep();
    expect(await rewards(maria)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
  });

  it("um prêmio por visita, e texto livre não mexe em preço", async () => {
    await referrals.saveProgram({
      ...discount,
      friend: { kind: "TEXT", text: "Um brinde" },
    });
    const ana = await customer("Ana");
    await referrals.register({ friendCustomerId: ana, referrerId: maria });
    const next = await visit(ana, -1);
    const [tag] = await loyalty.appointments([next]);
    expect(tag).toMatchObject({
      canNoteReferral: false,
      referredBy: { referrerName: "Maria Silva" },
      available: [{ name: "Um brinde", kind: "TEXT", origin: "REFERRAL" }],
    });
    await loyalty.useReward(tag.available[0].id, { appointmentId: next });
    const item = await prisma.appointmentItem.findFirstOrThrow({
      where: { tenantId, appointmentId: next },
    });
    expect(Number(item.priceSnapshot)).toBe(90);
  });

  it("pergunta uma vez quem indicou, só para cliente nova, e aceita 'ninguém'", async () => {
    await prisma.referralProgram.update({
      where: { tenantId },
      data: { activatedAt: new Date(Date.now() - 60 * DAY) },
    });
    const [ana, old] = [await customer("Ana"), await customer("Antiga")];
    await visit(ana, 2);
    await visit(old, 40);
    await visit(old, 2);
    // Mesmo telefone de quem já foi atendida: não é gente nova.
    await visit(await customer("Cadastro 1", "5511987650020"), 40);
    await visit(await customer("Cadastro 2", "5511987650020"), 2);
    const asked = async () =>
      (await referrals.questions()).firstVisits.map((row) => row.customerId);
    expect(await asked()).toEqual([ana]);
    await referrals.nobody(ana);
    expect(await asked()).toEqual([]);
    // Lembrou depois: ainda dá para anotar.
    await referrals.register({ friendCustomerId: ana, referrerId: maria });
    expect((await referrals.customer(maria)).referred).toHaveLength(1);
  });

  it("anotou errado: desfazer tira dos dois lados o que não foi usado", async () => {
    const ana = await customer("Ana");
    const { id } = await referrals.register({ friendCustomerId: ana, referrerId: maria });
    await visit(ana, 2);
    await sweep();
    await referrals.dismiss(id);
    expect(await rewards(maria)).toEqual([["Desconto de R$ 20", "CANCELLED"]]);
    expect(await rewards(ana)).toEqual([["Desconto de R$ 20", "CANCELLED"]]);
    const bia = await customer("Bia");
    await referrals.register({ friendCustomerId: ana, referrerId: bia });
    await sweep();
    expect(await rewards(bia)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
    expect(await rewards(ana)).toEqual([["Desconto de R$ 20", "AVAILABLE"]]);
  });

  it("a área mostra a oferta e quantas vieram, sem nome, mesmo sem cartão", async () => {
    const ana = await customer("Anabela");
    await referrals.register({ friendCustomerId: ana, referrerId: maria });
    await visit(ana, 2);
    await sweep();
    const area = await readCustomerArea(prisma, await loyalty.areaCode(maria), "req");
    expect(area).toMatchObject({
      card: null,
      cardEnabled: false,
      referral: { came: 1, friendOffer: "Desconto de R$ 20" },
    });
    expect(JSON.stringify(area)).not.toContain("Anabela");
  });

  it("o convite só mostra a oferta, e para com quem saiu, desligado ou sem a função", async () => {
    await referrals.saveProgram({
      ...discount,
      friend: { kind: "SERVICE", serviceId: spa },
    });
    const invite = await inviteOf(maria);
    expect(await readReferralInvite(prisma, invite)).toEqual({
      tenantId,
      offer: "Hidratação grátis",
      // O mesmo que a área dela mostra e que ela manda por escrito (D-262).
      shareCode: expect.stringMatching(/^MARIA\d{4}$/u) as string,
      look: null,
    });
    // O convite sai com o visual que ela escolheu para a página (D-265).
    await loyalty.areaCode(maria);
    await prisma.customerAreaLink.updateMany({
      where: { tenantId, customerId: maria },
      data: { lookColor: "#c2506e", lookTheme: "garden" },
    });
    expect((await readReferralInvite(prisma, invite))?.look).toEqual({
      color: "#c2506e",
      theme: "garden",
    });
    await prisma.service.update({ where: { id: spa }, data: { discreet: true } });
    expect((await readReferralInvite(prisma, invite))?.offer).toBe("Um atendimento grátis");
    expect(await readReferralInvite(prisma, "A".repeat(10))).toBeNull();
    await prisma.loyaltyAccess.create({
      data: { tenantId, enabled: false, referralEnabled: false },
    });
    expect(await readReferralInvite(prisma, invite)).toBeNull();
    expect(await talk.byPhone("5511987650002")).toBeNull();
    await prisma.loyaltyAccess.deleteMany({ where: { tenantId } });
    await loyalty.setParticipation(maria, false);
    expect(await readReferralInvite(prisma, invite)).toBeNull();
    expect(
      (await talk.fromConversation({ phone: "5511987650002", code: invite })).registered,
    ).toBe(false);
    await loyalty.setParticipation(maria, true);
    await referrals.turnOff();
    expect(await readReferralInvite(prisma, invite)).toBeNull();
  });

  it("sem cartão, a amiga cadastrada leva o prêmio dela para a conversa", async () => {
    const ana = await customer("Ana", "5511987650002");
    await referrals.register({ friendCustomerId: ana, referrerId: maria });
    const [mine] = await loyaltyByPhone(
      prisma,
      context("ai-orchestrator"),
      "5511987650002",
    );
    expect(mine).toMatchObject({
      cardEnabled: false,
      card: null,
      rewards: [{ origin: "REFERRAL", kind: "DISCOUNT" }],
    });
  });

  it("outro negócio não vê nem mexe, e a IA não alcança as rotas da profissional", async () => {
    const ana = await customer("Ana");
    const { id } = await referrals.register({ friendCustomerId: ana, referrerId: maria });
    const invite = await inviteOf(maria);
    const foreign = new ReferralService(prisma, context("bff", other));
    await foreign.saveProgram(discount);
    expect(await code(foreign.dismiss(id))).toBe("REFERRAL_NOT_FOUND");
    expect(await code(foreign.inviteCodes(maria))).toBe("CUSTOMER_NOT_FOUND");
    expect(
      (
        await new ReferralService(prisma, context("ai-orchestrator", other)).fromConversation({
          phone: "5511987650002",
          code: invite,
        })
      ).registered,
    ).toBe(false);

    const app = Fastify();
    app.setErrorHandler((error, _request, reply) => {
      void reply.code(error instanceof AppError ? error.statusCode : 500).send({});
    });
    await registerLoyaltyRoutes(app, prisma);
    const call = async (caller: "ai-orchestrator" | "bff", url: string) =>
      (
        await app.inject({
          url,
          headers: {
            authorization: `Bearer ${deriveInternalToken(TEST_INTERNAL_SERVICE_TOKEN, caller, SERVICE_AUDIENCE, "command")}`,
            "x-tenant-id": tenantId,
            "x-user-id": "owner-1",
            "x-request-id": "req",
          },
        })
      ).statusCode;
    expect(await call("ai-orchestrator", "/internal/loyalty/referrals")).toBe(403);
    expect(await call("bff", "/internal/loyalty/referrals")).toBe(200);
    expect(
      await call("bff", "/internal/loyalty/conversation/referral?phone=5511987650002"),
    ).toBe(403);
    await app.close();
  });
});
