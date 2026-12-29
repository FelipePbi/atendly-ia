import { beforeEach, describe, expect, it, vi } from "vitest";

const reply = (status: number, body: unknown, csrf = "token-1") =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "x-csrf-token": csrf },
  });

describe("cliente da API administrativa", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("a mutação leva o token de CSRF que a leitura devolveu", async () => {
    const api = await import("@/lib/api");
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        data: { email: "a@example.invalid", expiresAt: "2026-12-29T00:00:00Z" },
      }),
    );
    await api.session();
    fetchMock.mockResolvedValueOnce(reply(200, { data: { ok: true } }));
    await api.suspendUser("u/1", "motivo");
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("/api/bff/v1/admin/users/u%2F1/suspend");
    expect(new Headers(init?.headers).get("x-csrf-token")).toBe("token-1");
    expect(init?.credentials).toBe("include");
  });

  it("erro do servidor vira frase em português, sem a mensagem técnica", async () => {
    const api = await import("@/lib/api");
    fetchMock.mockResolvedValueOnce(
      reply(502, { error: { code: "UPSTREAM_ERROR", message: "boom" } }),
    );
    await expect(api.reactivateUser("u1")).rejects.toMatchObject({
      status: 502,
      message:
        "Um serviço não respondeu e nada mudou. Tente de novo em instantes.",
    });
  });

  it("resposta fora do contrato não chega à tela", async () => {
    const api = await import("@/lib/api");
    fetchMock.mockResolvedValueOnce(reply(200, { data: { ok: "talvez" } }));
    await expect(api.logout()).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});
