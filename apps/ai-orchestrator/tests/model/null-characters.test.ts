import { describe, expect, it } from "vitest";

import { withoutNullCharacters } from "../../src/modules/model/model-provider.js";

/**
 * Rodada 14 das conversas simuladas (25/12/2026): "onde fica? tem
 * estacionamento?" ficou sem resposta. O modelo mandou um caractere nulo no
 * argumento da ferramenta, o PostgreSQL recusou a gravacao cinco vezes e a
 * mensagem foi descartada.
 */
describe("caractere nulo na resposta do modelo", () => {
  it("devolve o acento e tira o nulo solto, em qualquer profundidade", () => {
    expect(
      withoutNullCharacters({
        query: "endere\u0000e7o e hor\u0000e1rio",
        nested: [{ text: "ok\u0000" }, 3, null, true],
      }),
    ).toEqual({
      query: "endereço e horário",
      nested: [{ text: "ok" }, 3, null, true],
    });
  });

  it("nao mexe no texto normal", () => {
    const value = { text: "ação às 9h", when: new Date(0).toISOString() };
    expect(withoutNullCharacters(value)).toEqual(value);
  });
});
