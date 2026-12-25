import { afterEach, describe, expect, it, vi } from "vitest";

import { lookupPostalCode } from "../src/modules/address/postal-code.js";

/**
 * Endereço pelo CEP (D-215, revisão da criação de conta de 2026-12-25): eram
 * seis campos digitados no celular.
 */
function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lookupPostalCode", () => {
  it("devolve o endereço do ViaCEP e só manda o CEP", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      answer({
        bairro: "Bela Vista",
        localidade: "São Paulo",
        logradouro: "Avenida Paulista",
        uf: "SP",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(lookupPostalCode("01310100")).resolves.toEqual({
      address: {
        city: "São Paulo",
        district: "Bela Vista",
        state: "SP",
        street: "Avenida Paulista",
      },
      status: "FOUND",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://viacep.com.br/ws/01310100/json/");
    expect(init?.headers).toEqual({ accept: "application/json" });
  });

  it("CEP que não existe não tenta o segundo serviço", async () => {
    const fetchMock = vi.fn(async () => answer({ erro: "true" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(lookupPostalCode("99999999")).resolves.toEqual({
      status: "NOT_FOUND",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("com o ViaCEP fora do ar, usa a BrasilAPI", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("viacep")) throw new Error("timeout");
        return answer({
          city: "Itu",
          neighborhood: null,
          state: "SP",
          street: null,
        });
      }),
    );
    // CEP geral de cidade: sem rua nem bairro ainda ajuda.
    await expect(lookupPostalCode("13300000")).resolves.toEqual({
      address: { city: "Itu", district: "", state: "SP", street: "" },
      status: "FOUND",
    });
  });

  it("com os dois fora do ar, a pessoa digita", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer("<html>", 502)),
    );
    await expect(lookupPostalCode("01310100")).resolves.toEqual({
      status: "UNAVAILABLE",
    });
  });
});
