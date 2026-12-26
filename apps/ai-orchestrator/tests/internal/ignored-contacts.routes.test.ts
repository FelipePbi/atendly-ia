import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ROOT = "root-internal-secret-with-32-chars-min";
vi.stubEnv("INTERNAL_SERVICE_TOKEN", ROOT);

const [{ registerInternalRoutes, requiredScope }, { expectedToken }] =
  await Promise.all([
    import("../../src/modules/internal/routes.js"),
    import("../../src/lib/internal-credentials.js"),
  ]);

/**
 * Goal019/WU-07 — `PUT /internal/contacts/ignore`, a etapa opcional de
 * contatos ignorados entre conectar e testar aceitando telefone informado
 * manualmente, sem conversa aberta ainda.
 *
 * O que esta suite prova: o contato nasce quando nao existe (upsert por
 * `tenantId_channelId_externalContactId`), o telefone chega normalizado (so
 * digitos), a origem e distinguivel ("onboarding", nao "panel"), a rota
 * recusa sem canal WhatsApp ativo e sem telefone valido, e o escopo exigido e
 * o mesmo de `ignore` por conversa.
 */
interface ContactRow {
  id: string;
  tenantId: string;
  channelId: string;
  externalContactId: string;
  ignored: boolean;
  ignoredAt: Date | null;
  ignoredBy: string | null;
  ignoredSource: string | null;
}

function fakePrisma(options: { activeChannel: boolean }) {
  const contacts: ContactRow[] = [];
  const withConversation = new Set<string>();
  let sequence = 0;
  const findByKey = (key: {
    tenantId: string;
    channelId: string;
    externalContactId: string;
  }) =>
    contacts.find(
      (row) =>
        row.tenantId === key.tenantId &&
        row.channelId === key.channelId &&
        row.externalContactId === key.externalContactId,
    );
  const prisma = {
    // Registro de atividade (D-176): gravado, não conferido aqui.
    activityLog: { create: async () => ({}) },
    contacts,
    withConversation,
    // Goal141: "Remover" grava numa transacao; o falso nao desfaz nada.
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(prisma),
    channelConnection: {
      findUnique: async ({
        where,
      }: {
        where: { tenantId_provider: { tenantId: string; provider: string } };
      }) => {
        if (!options.activeChannel) return null;
        return {
          id: `channel-${where.tenantId_provider.tenantId}`,
          tenantId: where.tenantId_provider.tenantId,
          status: "ACTIVE",
        };
      },
    },
    // Goal139/141: "Remover" procura as sessoes abertas do contato que
    // desmarcou; esta suite nao tem sessao.
    conversationSession: { findMany: async () => [] },
    contact: {
      findMany: async ({
        where,
      }: {
        where: { tenantId: string; externalContactId: { in: string[] } };
      }) =>
        contacts
          .filter(
            (row) =>
              row.tenantId === where.tenantId &&
              where.externalContactId.in.includes(row.externalContactId),
          )
          .map((row) => ({
            ...row,
            _count: { conversations: withConversation.has(row.externalContactId) ? 1 : 0 },
          })),
      deleteMany: async ({
        where,
      }: {
        where: { externalContactId: { in: string[] } };
      }) => {
        for (const id of where.externalContactId.in) {
          const index = contacts.findIndex(
            (row) =>
              row.externalContactId === id && row.ignored && !withConversation.has(id),
          );
          if (index >= 0) contacts.splice(index, 1);
        }
        return { count: 0 };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          tenantId: string;
          channelId: string;
          externalContactId: string;
          ignored: boolean;
        };
        data: Partial<ContactRow>;
      }) => {
        const existing = findByKey(where);
        if (!existing || existing.ignored !== where.ignored) return { count: 0 };
        Object.assign(existing, data);
        return { count: 1 };
      },
      findUnique: async ({
        where,
      }: {
        where: {
          tenantId_channelId_externalContactId: {
            tenantId: string;
            channelId: string;
            externalContactId: string;
          };
        };
      }) => {
        const key = where.tenantId_channelId_externalContactId;
        return (
          contacts.find(
            (row) =>
              row.tenantId === key.tenantId &&
              row.channelId === key.channelId &&
              row.externalContactId === key.externalContactId,
          ) ?? null
        );
      },
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: {
          tenantId_channelId_externalContactId: {
            tenantId: string;
            channelId: string;
            externalContactId: string;
          };
        };
        update: Partial<ContactRow>;
        create: Omit<ContactRow, "id">;
      }) => {
        const key = where.tenantId_channelId_externalContactId;
        const existing = contacts.find(
          (row) =>
            row.tenantId === key.tenantId &&
            row.channelId === key.channelId &&
            row.externalContactId === key.externalContactId,
        );
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        sequence += 1;
        const created: ContactRow = { id: `contact-${sequence}`, ...create };
        contacts.push(created);
        return created;
      },
    },
  };
  return prisma;
}

async function buildApp(options: { activeChannel: boolean }) {
  const prisma = fakePrisma(options);
  const app = Fastify();
  await registerInternalRoutes(app, prisma as never, {
    inbox: { countDeadLetters: async () => 0 },
  });
  return { app, prisma };
}

function headers(tenantId: string) {
  return {
    authorization: `Bearer ${expectedToken("command")}`,
    "x-service-audience": "ai-orchestrator",
    "x-tenant-id": tenantId,
    "x-user-id": `user-${tenantId}`,
  };
}

describe("PUT /internal/contacts/ignore", () => {
  let app: FastifyInstance;
  let prisma: ReturnType<typeof fakePrisma>;

  beforeEach(async () => {
    ({ app, prisma } = await buildApp({ activeChannel: true }));
  });

  afterEach(async () => {
    await app?.close();
  });

  it("cria o contato ignorado quando ele ainda nao existe, com telefone normalizado", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone: "+55 (11) 99999-0000", ignored: true },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({
      externalContactId: "5511999990000",
      ignored: true,
    });
    expect(prisma.contacts).toHaveLength(1);
    expect(prisma.contacts[0]).toMatchObject({
      tenantId: "tenant-a",
      channelId: "channel-tenant-a",
      externalContactId: "5511999990000",
      ignored: true,
      ignoredBy: "user-tenant-a",
      ignoredSource: "onboarding",
    });
  });

  it("atualiza o mesmo contato em vez de duplicar quando marcado de novo", async () => {
    await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone: "5511999990000", ignored: true },
    });
    const second = await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone: "5511999990000", ignored: false },
    });

    expect(second.json().data).toMatchObject({ ignored: false, ignoredAt: null });
    expect(prisma.contacts).toHaveLength(1);
  });

  it("recusa telefone vazio depois de normalizado", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone: "--------", ignored: true },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("CONTACT_PHONE_INVALID");
    expect(prisma.contacts).toHaveLength(0);
  });

  // Revisão de 2026-12-25: "11 98765-4321" era gravado sem o DDI. A lista
  // mostrava "+55 11 98765-4321" e a IA respondia a pessoa.
  it.each([
    ["11 98765-4321", "5511987654321"],
    ["(31) 98888-7777", "5531988887777"],
    ["011 98765-4321", "5511987654321"],
    ["1134567890", "551134567890"],
    ["+1 202 555 0123", "12025550123"],
    ["+49 30 123456", "4930123456"],
  ])("grava %s como a mensagem chega: %s", async (phone, stored) => {
    const response = await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone, ignored: true, origin: "SETTINGS" },
    });

    expect(response.statusCode).toBe(200);
    expect(prisma.contacts.map((row) => row.externalContactId)).toEqual([stored]);
  });

  it("marca o contato que já conversa, mesmo digitado com o nono dígito que o WhatsApp não tem", async () => {
    const put = (payload: Record<string, unknown>) =>
      app.inject({
        method: "PUT",
        url: "/internal/contacts/ignore",
        headers: headers("tenant-a"),
        payload,
      });
    await put({ phone: "553188886666", ignored: true });
    await put({ phone: "553188886666", ignored: false });
    prisma.withConversation.add("553188886666");

    await put({ phone: "+55 31 98888-6666", ignored: true });

    expect(
      prisma.contacts.map((row) => [row.externalContactId, row.ignored]),
    ).toEqual([["553188886666", true]]);

    // Tirar da lista vale para a pessoa, em qualquer forma do número.
    await put({ phone: "31 98888-6666", ignored: false });
    expect(prisma.contacts.map((row) => row.ignored)).toEqual([false]);
  });

  it("o que ficou gravado sem o DDI vira uma linha só quando a pessoa é marcada de novo", async () => {
    prisma.contacts.push({
      id: "legado",
      tenantId: "tenant-a",
      channelId: "channel-tenant-a",
      externalContactId: "11987654321",
      ignored: true,
      ignoredAt: new Date("2026-12-01T12:00:00.000Z"),
      ignoredBy: "user-tenant-a",
      ignoredSource: "settings",
    });

    await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone: "11 98765-4321", ignored: true, origin: "SETTINGS" },
    });

    expect(prisma.contacts.map((row) => row.externalContactId)).toEqual([
      "5511987654321",
    ]);
  });

  it("guarda o nome de quem foi escolhido na lista do aparelho", async () => {
    await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone: "+5511970000003", ignored: true, displayName: "Vizinha Lu" },
    });

    expect(prisma.contacts[0]).toMatchObject({ displayName: "Vizinha Lu" });
  });

  it("as rotas de contato exigem o mesmo escopo de escrita de conversa", () => {
    const scopeOf = (method: string, url: string) =>
      requiredScope({ method, url } as never);

    expect(scopeOf("PUT", "/internal/contacts/ignore")).toBe(
      "conversations:write",
    );
  });
});

describe("PUT /internal/contacts/ignore sem canal WhatsApp ativo", () => {
  it("recusa com 404 quando o tenant nao tem vinculo ativo", async () => {
    const { app } = await buildApp({ activeChannel: false });
    const response = await app.inject({
      method: "PUT",
      url: "/internal/contacts/ignore",
      headers: headers("tenant-a"),
      payload: { phone: "5511999990000", ignored: true },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe("CHANNEL_CONNECTION_NOT_FOUND");
    await app.close();
  });
});
