import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

const ROOT = "root-internal-secret-with-32-chars-min";
vi.stubEnv("INTERNAL_SERVICE_TOKEN", ROOT);

const [{ registerInternalRoutes }, { expectedToken }] = await Promise.all([
  import("../../src/modules/internal/routes.js"),
  import("../../src/lib/internal-credentials.js"),
]);

/**
 * "Precisa da sua atencao" no Inicio (revisao da area logada, 2026-12-25).
 *
 * O problema real: as conversas que a profissional ja tinha assumido entravam
 * na mesma consulta, ordenadas pela mais recente e cortadas em 5. Com 5
 * assumidas depois, quem pediu para falar com ela sumia do Inicio, e o topo
 * dizia "7 aguardam voce" sem mostrar ninguem.
 */
const TENANT = "tenant-a";

interface Row {
  id: string;
  humanHandling: boolean;
  ignored?: boolean;
  handoffAt: Date;
  updatedAt: Date;
}

function row(id: string, minute: number, extra: Partial<Row> = {}): Row {
  const handoffAt = new Date(Date.UTC(2026, 11, 25, 12, minute));
  return { id, humanHandling: false, handoffAt, updatedAt: handoffAt, ...extra };
}

/** Aplica o mesmo filtro que o banco aplicaria sobre as linhas dadas. */
function fakePrisma(rows: Row[]) {
  return {
    aiTenantConfig: { findUnique: async () => null },
    conversation: {
      findMany: async ({
        where,
      }: {
        where: {
          tenantId: string;
          sessions?: { some: { endedAt: null; humanHandling: boolean } };
          NOT?: { contact: { is: { ignored: boolean } } };
        };
      }) => {
        expect(where.tenantId).toBe(TENANT);
        return rows
          .filter(
            (item) =>
              !where.sessions ||
              item.humanHandling === where.sessions.some.humanHandling,
          )
          .filter((item) => !(where.NOT && item.ignored))
          .map((item) => ({
            id: item.id,
            externalContactId: "5511900000001",
            customerName: item.id,
            status: "HUMAN_HANDOFF",
            humanHandoff: true,
            updatedAt: item.updatedAt,
            handoffs: [
              { reason: "human_requested", createdAt: item.handoffAt },
            ],
            messages: [],
            contact: null,
            sessions: [],
          }));
      },
    },
    aiToolCall: { findMany: async () => [] },
    aiRun: { findMany: async () => [] },
    humanTakeover: { findMany: async () => [] },
  } as never;
}

describe("quem aguarda a profissional no /internal/dashboard", () => {
  let app: FastifyInstance;
  afterEach(async () => app?.close());

  async function dashboard(rows: Row[]) {
    app = Fastify();
    await registerInternalRoutes(app, fakePrisma(rows), {
      inbox: { countDeadLetters: async () => 0 },
    });
    const response = await app.inject({
      method: "GET",
      url: "/internal/dashboard",
      headers: {
        authorization: `Bearer ${expectedToken("command")}`,
        "x-service-audience": "ai-orchestrator",
        "x-tenant-id": TENANT,
        "x-user-id": "user-tenant-a",
      },
    });
    expect(response.statusCode).toBe(200);
    return response.json().data as {
      conversationsNeedingAttention: Array<{ id: string; handoffAt: string }>;
      conversationsNeedingAttentionCount: number;
    };
  }

  it("conversa assumida nao tira o lugar de quem espera nem entra na conta", async () => {
    const taken = [1, 2, 3, 4, 5].map((n) =>
      row(`assumida-${n}`, 30 + n, { humanHandling: true }),
    );
    const data = await dashboard([...taken, row("patricia", 0)]);
    expect(data.conversationsNeedingAttention.map((c) => c.id)).toEqual([
      "patricia",
    ]);
    expect(data.conversationsNeedingAttentionCount).toBe(1);
  });

  it("quem espera ha mais tempo vem primeiro, mesmo que tenha escrito de novo", async () => {
    const data = await dashboard([
      row("recente", 40),
      row("antiga", 5, { updatedAt: new Date(Date.UTC(2026, 11, 25, 15)) }),
      row("do-meio", 20),
    ]);
    expect(data.conversationsNeedingAttention.map((c) => c.id)).toEqual([
      "antiga",
      "do-meio",
      "recente",
    ]);
    // A espera conta da passagem, nao da ultima mensagem.
    expect(data.conversationsNeedingAttention[0]?.handoffAt).toBe(
      "2026-12-25T12:05:00.000Z",
    );
  });

  it("mostra 5 e conta todas", async () => {
    const data = await dashboard([1, 2, 3, 4, 5, 6, 7].map((n) => row(`c${n}`, n)));
    expect(data.conversationsNeedingAttention).toHaveLength(5);
    expect(data.conversationsNeedingAttentionCount).toBe(7);
  });
});
