import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.stubEnv("INTERNAL_SERVICE_TOKEN", "root-internal-secret-with-32-chars-min");

const [{ registerInternalRoutes }, { expectedToken }, { searchNeedles }] =
  await Promise.all([
    import("../../src/modules/internal/routes.js"),
    import("../../src/lib/internal-credentials.js"),
    import("../../src/modules/conversations/inbox-list.js"),
  ]);

/**
 * Lista, mensagens e fim da espera da tela de Conversas (revisão de
 * 2026-12-25). O dublê aplica ordem, corte e cursor como o Prisma: o defeito
 * estava justamente na combinação dos três.
 */
const TENANT = "tenant-1";

interface Thread {
  id: string;
  status: "ACTIVE" | "HUMAN_HANDOFF";
  updatedAt: Date;
}

const minute = (value: number) =>
  new Date(Date.parse("2026-12-25T12:00:00.000Z") + value * 60_000);

function thread(id: string, at: number, waiting = false): Thread {
  return {
    id,
    status: waiting ? "HUMAN_HANDOFF" : "ACTIVE",
    updatedAt: minute(at),
  };
}

function fakePrisma(threads: Thread[], messageCount = 0) {
  const messages = Array.from({ length: messageCount }, (_, index) => ({
    id: `m${index + 1}`,
    attachments: [],
    body: `Mensagem ${index + 1}`,
    conversationId: "c1",
    createdAt: minute(index),
    direction: "INBOUND",
    source: "CUSTOMER",
  }));
  const shape = (item: Thread) => ({
    ...item,
    channel: { id: "channel-1" },
    channelId: "channel-1",
    contact: {
      aiPaused: false,
      customerId: null,
      ignored: false,
      ignoredAt: null,
    },
    customerName: item.id,
    externalContactId: "5511999999999",
    handoffs: [],
    humanHandoff: item.status === "HUMAN_HANDOFF",
    messages: [],
    sessions: [],
    tenantId: TENANT,
  });
  const handoffUpdates: unknown[] = [];
  return {
    handoffUpdates,
    prisma: {
      $queryRaw: async () => [],
      activityLog: { create: async () => ({}) },
      conversation: {
        findFirst: async ({ where }: { where: { id: string } }) => {
          const found = threads.find((item) => item.id === where.id);
          return found ? shape(found) : null;
        },
        findMany: async (args: { take: number; where: { AND?: unknown } }) =>
          threads
            .filter((item) => !args.where.AND || item.status !== "ACTIVE")
            .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
            .slice(0, args.take)
            .map(shape),
        updateMany: async (args: {
          data: Partial<Thread>;
          where: { id: string; status: string };
        }) => {
          const found = threads.filter(
            (item) =>
              item.id === args.where.id && item.status === args.where.status,
          );
          for (const item of found) Object.assign(item, args.data);
          return { count: found.length };
        },
      },
      handoff: {
        updateMany: async (args: unknown) => {
          handoffUpdates.push(args);
          return { count: 1 };
        },
      },
      message: {
        findMany: async (args: {
          cursor?: { id: string };
          orderBy: Array<{ createdAt?: "asc" | "desc" }>;
          skip?: number;
          take: number;
        }) => {
          const ordered = [...messages];
          if (args.orderBy[0]?.createdAt === "desc") ordered.reverse();
          const from = args.cursor
            ? ordered.findIndex((item) => item.id === args.cursor?.id)
            : 0;
          return ordered
            .slice(from + (args.skip ?? 0))
            .slice(0, args.take);
        },
      },
    } as never,
  };
}

const sessions = {
  resolveContext: async () => ({ sessionId: "s1" }),
  setCategoryOverride: async () => null,
  setIgnored: async () => null,
} as never;

let app: FastifyInstance | undefined;

async function call(
  prisma: never,
  request: { method?: "GET" | "PUT"; payload?: object; url: string },
) {
  app = Fastify();
  await registerInternalRoutes(app, prisma, {
    inbox: { countDeadLetters: async () => 0 },
    sessions,
  });
  const response = await app.inject({
    headers: {
      authorization: `Bearer ${expectedToken("command")}`,
      "x-service-audience": "ai-orchestrator",
      "x-tenant-id": TENANT,
      "x-user-id": "user-1",
    },
    method: request.method ?? "GET",
    payload: request.payload,
    url: request.url,
  });
  return response;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe("GET /internal/conversations", () => {
  // Uma cliente esperava a profissional e 50 outras tinham mensagem mais
  // nova: ela sumia da lista e o contador dizia um a menos.
  it("traz quem espera a profissional mesmo fora do recorte das mais recentes", async () => {
    const { prisma } = fakePrisma([
      thread("espera-antiga", 0, true),
      thread("espera-nova", 9, true),
      ...Array.from({ length: 5 }, (_, index) => thread(`c${index}`, index + 1)),
    ]);

    const response = await call(prisma, {
      url: "/internal/conversations?category=COMMERCIAL&limit=3",
    });

    expect(response.statusCode).toBe(200);
    expect(
      response.json().data.map((item: { id: string }) => item.id),
    ).toEqual(["espera-nova", "c4", "c3", "espera-antiga"]);
  });

  it("aceita o limite maior que o Mostrar mais pede", async () => {
    const { prisma } = fakePrisma([]);
    const ok = await call(prisma, { url: "/internal/conversations?limit=500" });
    expect(ok.statusCode).toBe(200);
  });
});

describe("GET /internal/conversations/:id/messages", () => {
  const ids = (response: { json: () => { data: Array<{ id: string }> } }) =>
    response.json().data.map((item) => item.id);

  // Com 523 mensagens a tela mostrava as 500 mais antigas, e a resposta que a
  // profissional acabava de mandar sumia.
  it("devolve as mais novas, em ordem de leitura", async () => {
    const { prisma } = fakePrisma([thread("c1", 0)], 523);
    const got = ids(
      await call(prisma, { url: "/internal/conversations/c1/messages" }),
    );
    expect(got).toHaveLength(200);
    expect([got[0], got.at(-1)]).toEqual(["m324", "m523"]);
  });

  it("before devolve as anteriores, sem repetir nem pular", async () => {
    const { prisma } = fakePrisma([thread("c1", 0)], 523);
    const got = ids(
      await call(prisma, {
        url: "/internal/conversations/c1/messages?before=m324&limit=200",
      }),
    );
    expect([got[0], got.at(-1), got.length]).toEqual(["m124", "m323", 200]);
  });
});

describe("a espera acaba quando a conversa deixa de ser atendimento", () => {
  // Marcada como pessoal, a conversa seguia "Aguardando você" e o aviso de
  // cliente esperando continuava na central.
  it.each([
    ["category", { category: "PERSONAL", scope: "CONTACT" }],
    ["ignore", { ignored: true }],
  ])("PUT %s resolve o encaminhamento aberto", async (path, payload) => {
    const threads = [thread("c1", 0, true)];
    const { handoffUpdates, prisma } = fakePrisma(threads);

    const response = await call(prisma, {
      method: "PUT",
      payload,
      url: `/internal/conversations/c1/${path}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.status).toBe("ACTIVE");
    expect(handoffUpdates).toHaveLength(1);
  });

  it("mover para Comercial nao encerra a espera", async () => {
    const { handoffUpdates, prisma } = fakePrisma([thread("c1", 0, true)]);
    const response = await call(prisma, {
      method: "PUT",
      payload: { category: "COMMERCIAL" },
      url: "/internal/conversations/c1/category",
    });
    expect(response.json().data.status).toBe("HUMAN_HANDOFF");
    expect(handoffUpdates).toHaveLength(0);
  });
});

// "natalia" não achava "Natália" e o telefone como a tela escreve não achava
// ninguém.
describe("o que a busca compara", () => {
  it.each([
    ["Natália", { digits: "", name: "natalia" }],
    ["11 98100-1357", { digits: "11981001357", name: "11 98100-1357" }],
    ["+55 (11) 98100", { digits: "551198100", name: "+55 (11) 98100" }],
    ["Ana 2", { digits: "", name: "ana 2" }],
  ])("%s", (typed, expected) => {
    expect(searchNeedles(typed)).toEqual(expected);
  });
});
