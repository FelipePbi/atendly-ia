import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { forgetOldAreaVisits } from "../../src/modules/loyalty/customer-area-visits.js";
import { LoyaltyService } from "../../src/modules/loyalty/loyalty-service.js";
import { registerLoyaltyRoutes } from "../../src/modules/loyalty/routes.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import {
  deriveInternalToken,
  type InternalUse,
  SERVICE_AUDIENCE,
} from "../../src/shared/auth/internal-credentials.js";
import { TEST_INTERNAL_SERVICE_TOKEN } from "../unit/support/test-env.js";
import { resetTenant } from "./support/reset-tenant.js";

/** Área da cliente (D-247): o que o link pessoal mostra, e o que nunca mostra. */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenantId = "area-tenant";
const other = "area-other-tenant";
const DAY = 86_400_000;

interface Area {
  tenantId: string;
  customerName: string | null;
  cardColor: string;
  card: Record<string, unknown> | null;
  rewards: Array<Record<string, unknown>>;
  upcoming: Array<{ services: string[]; person: string | null }>;
  history: Array<{ services: string[]; person: string | null }>;
}

describe.skipIf(!connectionString)("área da cliente", () => {
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let ana: string;
  let lash: string;
  let wax: string;

  const loyalty = (tenant = tenantId) =>
    new LoyaltyService(prisma, {
      tenantId: tenant,
      userId: "owner-1",
      requestId: "req-area",
      caller: "bff",
    });

  const token = (use: InternalUse) =>
    deriveInternalToken(
      TEST_INTERNAL_SERVICE_TOKEN,
      "bff",
      SERVICE_AUDIENCE,
      use,
    );

  async function open(code: string, use: InternalUse = "customer-area") {
    const response = await app.inject({
      method: "POST",
      url: "/internal/customer-area",
      headers: { authorization: `Bearer ${token(use)}` },
      payload: { token: code },
    });
    return {
      status: response.statusCode,
      raw: response.body,
      area: response.json<{ data?: Area }>().data,
    };
  }

  async function seed(tenant: string, name: string) {
    await resetTenant(prisma, tenant);
    await prisma.calendarSettings.deleteMany({ where: { tenantId: tenant } });
    await prisma.calendarSettings.create({
      data: { tenantId: tenant, source: "AVENLY", timezone: "America/Sao_Paulo" },
    });
    const customer = await prisma.customer.create({
      data: {
        tenantId: tenant,
        name,
        phone: "5551999998888",
        normalizedPhone: "5551999998888",
      },
    });
    await prisma.customerNote.create({
      data: {
        tenantId: tenant,
        customerId: customer.id,
        body: "Observação sigilosa",
        createdBy: "owner-1",
      },
    });
    const service = await prisma.service.create({
      data: {
        tenantId: tenant,
        name: "Cílios",
        durationMinutes: 60,
        priceType: "FIXED",
        price: 91.37,
      },
    });
    await loyalty(tenant).saveProgram({
      stampsRequired: 10,
      reward: { kind: "SERVICE", serviceId: service.id },
      eligibleServiceIds: [],
      onTimeBonus: 1,
      expiryNoticeDays: 30,
      rewardValidDays: 90,
      reminderLine: true,
      cardColor: "#993556",
    });
    return { customerId: customer.id, serviceId: service.id };
  }

  async function visit(
    daysAgo: number,
    options: {
      customerId?: string;
      serviceId?: string | null;
      status?: string;
    } = {},
  ) {
    // O dia é o de São Paulo: depois das 21h, o de UTC já virou.
    const startAt = new Date(Date.now() - 3 * 3_600_000 - daysAgo * DAY);
    startAt.setUTCHours(18, 0, 0, 0);
    const serviceId =
      options.serviceId === undefined ? lash : options.serviceId;
    await prisma.appointment.create({
      data: {
        tenantId,
        customerId: options.customerId ?? ana,
        source: "USER",
        startAt,
        endAt: new Date(startAt.getTime() + 3_600_000),
        status: options.status ?? "COMPLETED",
        createdBy: "owner-1",
        title: serviceId ? null : "Título particular",
        comments: "Comentário particular",
        finalValue: 73.19,
        items: serviceId
          ? {
              create: [
                {
                  service: {
                    connect: { tenantId_id: { tenantId, id: serviceId } },
                  },
                  serviceNameSnapshot:
                    serviceId === wax ? "Depilação íntima" : "Cílios",
                  priceTypeSnapshot: "FIXED",
                  priceSnapshot: 91.37,
                },
              ],
            }
          : undefined,
      },
    });
  }

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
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
    await resetTenant(prisma, other);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    ({ customerId: ana, serviceId: lash } = await seed(tenantId, "Ana Paula"));
    wax = (
      await prisma.service.create({
        data: {
          tenantId,
          name: "Depilação íntima",
          durationMinutes: 45,
          priceType: "FIXED",
          price: 60,
          discreet: true,
        },
      })
    ).id;
  });

  it("mostra horários, cartão e histórico pela lista fechada", async () => {
    await visit(-5, { status: "CONFIRMED" });
    await visit(20);
    const { status, area } = await open(await loyalty().areaCode(ana));
    expect(status).toBe(200);
    expect(area).toMatchObject({
      tenantId,
      customerName: "Ana",
      cardColor: "#993556",
      // Já era cliente: um selo inicial pela visita anterior.
      card: { stamps: 1, stampsRequired: 10, rewardName: "Cílios" },
      upcoming: [{ time: "15:00", services: ["Cílios"], person: null }],
      history: [{ time: "15:00", services: ["Cílios"], person: null }],
    });
    expect(Object.keys(area!).sort()).toEqual([
      "card",
      "cardColor",
      "cardEnabled",
      "customerName",
      "history",
      "look",
      "recap",
      "referral",
      "rewards",
      "tenantId",
      "upcoming",
    ]);
  });

  // Quem tiver o link vê a página: nada aqui pode virar constrangimento.
  it("nunca devolve preço, telefone, observação, título nem serviço discreto", async () => {
    await visit(-5, { serviceId: wax, status: "CONFIRMED" });
    await visit(20, { serviceId: wax });
    await visit(30, { serviceId: null });
    await visit(40, { status: "NO_SHOW" });
    await visit(41, { status: "CANCELLED" });
    const { raw, area } = await open(await loyalty().areaCode(ana));
    expect(raw).not.toMatch(
      /91[.,]37|73[.,]19|99999|sigilosa|particular|íntima|NO_SHOW|CANCELLED|Paula/u,
    );
    expect(area!.upcoming.map((row) => row.services)).toEqual([["Atendimento"]]);
    expect(area!.history.map((row) => row.services)).toEqual([
      ["Atendimento"],
      ["Atendimento"],
    ]);
  });

  it("prêmio que é um serviço discreto também não diz o nome", async () => {
    await prisma.service.update({
      where: { tenantId_id: { tenantId, id: lash } },
      data: { discreet: true },
    });
    const { raw, area } = await open(await loyalty().areaCode(ana));
    expect(area!.card).toMatchObject({ rewardName: "Um atendimento grátis" });
    expect(raw).not.toContain("Cílios");
  });

  it("corta o histórico nas 10 últimas visitas", async () => {
    for (let day = 1; day <= 12; day += 1) await visit(day);
    const { area } = await open(await loyalty().areaCode(ana));
    expect(area!.history).toHaveLength(10);
  });

  it("o filho aparece na área da mãe; o link dele leva à dela e o antigo dele para", async () => {
    const leo = (
      await prisma.customer.create({ data: { tenantId, name: "Léo Souza" } })
    ).id;
    const ownCode = await loyalty().areaCode(leo);
    expect((await open(ownCode)).status).toBe(200);
    await prisma.customerRelation.create({
      data: {
        tenantId,
        customerId: leo,
        relatedCustomerId: ana,
        proposedBy: "PROFESSIONAL",
        status: "CONFIRMED",
      },
    });
    await visit(10, { customerId: leo });
    expect((await open(ownCode)).status).toBe(404);
    const code = await loyalty().areaCode(leo);
    expect(code).toBe(await loyalty().areaCode(ana));
    expect((await open(code)).area!.history).toMatchObject([{ person: "Léo" }]);
  });

  it("o link é o mesmo toda vez; trocar para o antigo e registra", async () => {
    const first = await loyalty().areaCode(ana);
    expect(await loyalty().areaCode(ana)).toBe(first);
    const second = await loyalty().areaCode(ana, { rotate: true });
    expect(second).not.toBe(first);
    expect((await open(first)).status).toBe(404);
    expect((await open(second)).status).toBe(200);
    expect(await loyalty().areaCode(ana)).toBe(second);
    expect(
      await prisma.activityLog.count({
        where: { tenantId, action: "loyalty.link_rotated", entityId: ana },
      }),
    ).toBe(1);
  });

  // Vazamento do banco não abre página: o código não está em lugar nenhum.
  it("o banco guarda só o hash", async () => {
    const code = await loyalty().areaCode(ana);
    const link = await prisma.customerAreaLink.findFirstOrThrow({
      where: { tenantId },
    });
    expect(JSON.stringify(link)).not.toContain(code);
    expect((await open(link.tokenHash.slice(0, 32))).status).toBe(404);
  });

  it("código errado, de quem saiu e de quem foi excluída respondem igual", async () => {
    const code = await loyalty().areaCode(ana);
    const unknown = await open("x".repeat(32));
    expect(unknown.status).toBe(404);
    expect((await open("curto")).raw).toBe(unknown.raw);
    await loyalty().setParticipation(ana, false);
    expect((await open(code)).raw).toBe(unknown.raw);
    await expect(loyalty().areaCode(ana)).rejects.toMatchObject({
      code: "LOYALTY_NOT_PARTICIPATING",
    });
    await loyalty().setParticipation(ana, true);
    expect((await open(code)).status).toBe(200);
    await prisma.loyaltyCard.deleteMany({ where: { tenantId } });
    await prisma.customer.delete({
      where: { tenantId_id: { tenantId, id: ana } },
    });
    expect((await open(code)).raw).toBe(unknown.raw);
  });

  it("desligada: cartão aberto continua com página; sem cartão, não há link", async () => {
    const code = await loyalty().areaCode(ana);
    await loyalty().turnOff();
    expect((await open(code)).status).toBe(200);
    const bia = (
      await prisma.customer.create({ data: { tenantId, name: "Bia" } })
    ).id;
    await expect(loyalty().areaCode(bia)).rejects.toMatchObject({
      code: "LOYALTY_NOT_ENABLED",
    });
  });

  it("o código de um negócio só traz o negócio dele", async () => {
    const { customerId } = await seed(other, "Vizinha");
    await visit(10);
    const { area } = await open(await loyalty(other).areaCode(customerId));
    expect(area).toMatchObject({ tenantId: other, customerName: "Vizinha" });
    expect(area!.history).toEqual([]);
    await expect(loyalty(other).areaCode(ana)).rejects.toMatchObject({
      code: "CUSTOMER_NOT_FOUND",
    });
  });

  it("a credencial da página não abre mais nada, e as outras não abrem a página", async () => {
    const code = await loyalty().areaCode(ana);
    expect((await open(code, "command")).status).toBe(401);
    expect((await open(code, "platform")).status).toBe(401);
    const response = await app.inject({
      url: "/internal/loyalty/overview",
      headers: {
        authorization: `Bearer ${token("customer-area")}`,
        "x-tenant-id": tenantId,
        "x-user-id": "owner-1",
        "x-request-id": "r1",
      },
    });
    expect(response.statusCode).toBe(401);
  });

  // Pedido do usuário em 2026-12-30 (D-260): a profissional quer saber quem
  // abriu a página, até onde foi e o que tocou.
  describe("acessos", () => {
    const report = async (
      code: string,
      parts: string[] = [],
      actions: string[] = [],
      viewerTenantId: string | null = null,
      use: InternalUse = "customer-area",
    ) => {
      const response = await app.inject({
        method: "POST",
        url: "/internal/customer-area/visit",
        headers: { authorization: `Bearer ${token(use)}` },
        payload: { token: code, parts, actions, viewerTenantId },
      });
      return { status: response.statusCode, body: response.json<{ data?: unknown }>().data };
    };
    const read = async (path: string, tenant = tenantId, caller = "bff") => {
      const response = await app.inject({
        method: "GET",
        url: `/internal/loyalty/${path}`,
        headers: {
          authorization: `Bearer ${deriveInternalToken(TEST_INTERNAL_SERVICE_TOKEN, caller as "bff", SERVICE_AUDIENCE, "command")}`,
          "x-tenant-id": tenant,
          "x-user-id": "owner-1",
          "x-request-id": "req-visits",
        },
      });
      return { status: response.statusCode, data: response.json<{ data?: any }>().data }; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    /** Envelhece os acessos, como se o tempo tivesse passado. */
    const age = (minutes: number) =>
      prisma.$executeRaw`UPDATE "CustomerAreaVisit" SET
        "openedAt" = "openedAt" - make_interval(mins => ${minutes}::int),
        "lastSeenAt" = "lastSeenAt" - make_interval(mins => ${minutes}::int)
        WHERE "tenantId" = ${tenantId}`;

    it("junta o que veio aos poucos num acesso só, na ordem da página", async () => {
      const code = await loyalty().areaCode(ana);
      await report(code);
      await report(code, ["UPCOMING", "CARD"], ["BOOK"]);
      // A mesma notícia de novo, como numa rede que cai e volta.
      await report(code, ["UPCOMING", "CARD"], ["BOOK"]);
      expect((await report(code, ["END"], ["CHANGE"])).body).toEqual({
        received: true,
      });
      const { data } = await read(`customers/${ana}/area-visits`);
      expect(data).toMatchObject({
        total: 1,
        visits: [
          { parts: ["CARD", "UPCOMING", "END"], actions: ["BOOK", "CHANGE"] },
        ],
      });
    });

    it("avisos ao mesmo tempo não abrem dois acessos", async () => {
      const code = await loyalty().areaCode(ana);
      await Promise.all(
        ["CARD", "UPCOMING", "HISTORY", "END"].map((part) =>
          report(code, [part]),
        ),
      );
      const { data } = await read(`customers/${ana}/area-visits`);
      expect(data.total).toBe(1);
      expect(data.visits[0].parts).toEqual(["CARD", "UPCOMING", "HISTORY", "END"]);
    });

    it("voltar depois de meia hora é outro acesso, e o de antes não muda", async () => {
      const code = await loyalty().areaCode(ana);
      await report(code, ["CARD", "END"]);
      await age(29);
      await report(code, ["CARD"]);
      expect((await read(`customers/${ana}/area-visits`)).data.total).toBe(1);
      await age(31);
      await report(code, ["CARD"]);
      const { data } = await read(`customers/${ana}/area-visits`);
      expect(data.visits.map((row: { parts: string[] }) => row.parts)).toEqual([
        ["CARD"],
        ["CARD", "END"],
      ]);
    });

    it("não conta a própria profissional, link trocado, nem quem saiu; e não conta para quem pergunta", async () => {
      const code = await loyalty().areaCode(ana);
      const same = await report("x".repeat(32), ["CARD"]);
      expect(await report(code, ["CARD"], [], tenantId)).toEqual(same);
      expect(await report("curto")).toEqual(same);
      const fresh = await loyalty().areaCode(ana, { rotate: true });
      expect(await report(code, ["CARD"])).toEqual(same);
      await loyalty().setParticipation(ana, false);
      expect(await report(fresh, ["CARD"])).toEqual(same);
      expect(await prisma.customerAreaVisit.count({ where: { tenantId } })).toBe(0);
      await loyalty().setParticipation(ana, true);
      // Outra profissional, com a Avenly aberta, pode ser cliente desta.
      await report(fresh, ["CARD"], [], other);
      expect(await prisma.customerAreaVisit.count({ where: { tenantId } })).toBe(1);
    });

    it("recusa parte ou botão que não existe, e credencial que não é a da página", async () => {
      const code = await loyalty().areaCode(ana);
      expect((await report(code, ["SENHA"])).status).toBe(400);
      expect((await report(code, [], ["<script>"])).status).toBe(400);
      expect((await report(code, [], [], null, "command")).status).toBe(401);
      expect(await prisma.customerAreaVisit.count({ where: { tenantId } })).toBe(0);
    });

    it("lista quem abriu nos últimos 30 dias, da mais recente à mais antiga, só deste negócio", async () => {
      await report(await loyalty().areaCode(ana), ["CARD", "END"], ["INVITE"]);
      await age(60 * 24);
      const bia = (
        await prisma.customer.create({ data: { tenantId, name: "Bia" } })
      ).id;
      const biaCode = await loyalty().areaCode(bia);
      await report(biaCode, ["CARD"]);
      await age(60);
      await report(biaCode, []);
      const { data } = await read("area-visits");
      expect(data).toMatchObject({
        days: 30,
        total: 2,
        customers: [
          { customerId: bia, customerName: "Bia", visits: 2, last: { parts: [] } },
          { customerId: ana, visits: 1, last: { parts: ["CARD", "END"], actions: ["INVITE"] } },
        ],
      });
      expect((await read("area-visits", other)).data).toMatchObject({ total: 0 });
      expect((await read(`customers/${ana}/area-visits`, other)).status).toBe(404);
      await age(60 * 24 * 31);
      expect((await read("area-visits")).data.total).toBe(0);
    });

    it("a IA não lê acesso", async () => {
      expect((await read("area-visits", tenantId, "ai-orchestrator")).status).toBe(403);
    });

    // A política de privacidade promete um ano.
    it("apaga o que passou de um ano e guarda o resto", async () => {
      const code = await loyalty().areaCode(ana);
      await report(code, ["CARD"]);
      await age(60 * 24 * 366);
      await report(code, ["END"]);
      await forgetOldAreaVisits(prisma);
      const rows = await prisma.customerAreaVisit.findMany({ where: { tenantId } });
      expect(rows.map((row) => row.parts)).toEqual([["END"]]);
    });
  });

  // Pedido do usuário em 2026-12-30 (D-263): a foto dela no topo da página.
  describe("foto da cliente", () => {
    const image = Buffer.from("ffd8ffc0000b080064006401011100ffd9", "hex").toString("base64");
    const call = async (path: string, payload: object, use: InternalUse = "customer-area") => {
      const response = await app.inject({
        method: "POST",
        url: `/internal/customer-area/photo${path}`,
        headers: { authorization: `Bearer ${token(use)}` },
        payload,
      });
      return {
        status: response.statusCode,
        raw: response.body,
        data: response.json<{ data?: { choice: object; phone: string } }>().data,
      };
    };
    const choose = (code: string, choice: object) =>
      call("/choice", { token: code, choice });

    it("sem escolha vale a do WhatsApp; a dela entra, sai e some do banco", async () => {
      const code = await loyalty().areaCode(ana);
      expect((await call("", { token: code })).data).toMatchObject({
        choice: { kind: "WHATSAPP" },
        phone: "5551999998888",
      });
      await choose(code, { image, kind: "OWN" });
      expect((await call("", { token: code })).data?.choice).toEqual({ image, kind: "OWN" });
      await choose(code, { kind: "HIDDEN" });
      expect((await call("", { token: code })).data?.choice).toEqual({ kind: "HIDDEN" });
      // Esconder não guarda a imagem anterior.
      expect(
        await prisma.customerAreaPhoto.findFirst({ where: { tenantId } }),
      ).toMatchObject({ hidden: true, image: null });
      await choose(code, { kind: "WHATSAPP" });
      expect(await prisma.customerAreaPhoto.count({ where: { tenantId } })).toBe(0);
    });

    it("link trocado, inventado ou de quem saiu não lê nem troca, e responde igual", async () => {
      const old = await loyalty().areaCode(ana);
      const fresh = await loyalty().areaCode(ana, { rotate: true });
      const wrong = await call("", { token: "x".repeat(32) });
      expect(wrong.status).toBe(404);
      expect((await call("", { token: old })).raw).toBe(wrong.raw);
      expect((await choose(old, { image, kind: "OWN" })).raw).toBe(wrong.raw);
      await loyalty().setParticipation(ana, false);
      expect((await choose(fresh, { image, kind: "OWN" })).raw).toBe(wrong.raw);
      expect(await prisma.customerAreaPhoto.count({ where: { tenantId } })).toBe(0);
    });

    it("recusa imagem que não é base64, enorme ou com outra credencial", async () => {
      const code = await loyalty().areaCode(ana);
      for (const wrong of ["<svg/>", "A".repeat(400_000), ""])
        expect((await choose(code, { image: wrong, kind: "OWN" })).status).toBe(400);
      expect((await call("", { token: code }, "command")).status).toBe(401);
    });
  });

  // Pedido do usuário em 2026-12-30 (D-265).
  it("o visual dela fica guardado, segue com o link trocado e some quando ela volta ao original", async () => {
    const choose = async (code: string, look: object | null) =>
      (
        await app.inject({
          method: "POST",
          url: "/internal/customer-area/look",
          headers: { authorization: `Bearer ${token("customer-area")}` },
          payload: { look, token: code },
        })
      ).statusCode;
    const look = { color: "#c2506e", theme: "garden" };
    const lookOf = async (code: string) =>
      ((await open(code)).area as unknown as { look: object | null } | undefined)?.look;
    const old = await loyalty().areaCode(ana);
    expect(await lookOf(old)).toBeNull();
    expect(await choose(old, look)).toBe(200);
    expect(await lookOf(old)).toEqual(look);
    const fresh = await loyalty().areaCode(ana, { rotate: true });
    expect(await lookOf(fresh)).toEqual(look);
    // O link trocado não muda mais nada.
    expect(await choose(old, null)).toBe(404);
    expect(await lookOf(fresh)).toEqual(look);
    for (const wrong of [{ color: "red", theme: "garden" }, { color: "#c2506e" }, { ...look, x: 1 }])
      expect(await choose(fresh, wrong)).toBe(400);
    expect(await choose(fresh, null)).toBe(200);
    expect(await lookOf(fresh)).toBeNull();
  });
});
