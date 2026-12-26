import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O WhatsApp cai, a dona abre a tela do WhatsApp (a queda é gravada) e ele
 * volta sozinho: o status dizia "conectado" e responder a cliente seguia
 * recusado até ela abrir aquela tela outra vez (revisão de 2026-12-25).
 */
const row = { connectedAt: null as Date | null, qrcode: null as string | null, status: "DISCONNECTED" };
const writes: unknown[] = [];

vi.mock("../src/lib/prisma.js", () => ({
  getPrisma: () => ({
    whatsAppInstance: {
      updateMany: async ({ data, where }: { data: Partial<typeof row>; where: { status?: string } }) => {
        if (where.status && where.status !== row.status) return { count: 0 };
        writes.push(data);
        Object.assign(row, data);
        return { count: 1 };
      },
    },
  }),
}));
vi.mock("../src/modules/whatsapp/instance-link.js", () => ({
  findLinkedInstance: async () => ({ id: "wa-1", phoneNumber: null, ...row }),
  resolveInstanceCredential: async () => "credencial",
}));

const { whatsappSummary } = await import("../src/modules/dashboard/routes.js");
const { confirmConnected } = await import("../src/modules/whatsapp/live-connection.js");

const tenant = { role: "OWNER", tenantId: "t-1", userId: "u-1" } as Parameters<typeof whatsappSummary>[0];
const evolution = (connected: boolean) => ({
  getStatus: vi.fn(async () => ({ connected, phoneNumber: null })),
});
const linked = () => ({ id: "wa-1", ...row }) as Parameters<typeof confirmConnected>[0];

beforeEach(() => {
  Object.assign(row, { connectedAt: null, qrcode: null, status: "DISCONNECTED" });
  writes.length = 0;
});

describe("o estado lido ao vivo vale para o envio", () => {
  it("o status grava a volta e o envio seguinte nem precisa conferir", async () => {
    await whatsappSummary(tenant, "r1", evolution(true) as never);
    expect(row.status).toBe("CONNECTED");
    const live = evolution(true);
    expect(await confirmConnected(linked(), live as never, "r2")).toBe(true);
    expect(live.getStatus).not.toHaveBeenCalled();
  });

  it("sem ninguém ler o status, o envio confere ao vivo antes de recusar", async () => {
    expect(await confirmConnected(linked(), evolution(true) as never, "r1")).toBe(true);
    expect(row.status).toBe("CONNECTED");
  });

  it("caído de verdade, ou sem resposta, continua recusando", async () => {
    expect(await confirmConnected(linked(), evolution(false) as never, "r1")).toBe(false);
    const down = { getStatus: async () => Promise.reject(new Error("fora")) };
    expect(await confirmConnected(linked(), down as never, "r1")).toBe(false);
    expect(row.status).toBe("DISCONNECTED");
  });

  it("não escreve quando já concorda e não derruba uma vinculação em curso", async () => {
    await whatsappSummary(tenant, "r1", evolution(false) as never);
    row.status = "WAITING_QR";
    row.qrcode = "qr";
    await whatsappSummary(tenant, "r2", evolution(false) as never);
    expect(writes).toEqual([]);
    expect(row).toMatchObject({ qrcode: "qr", status: "WAITING_QR" });
  });
});
