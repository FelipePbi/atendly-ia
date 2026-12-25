/**
 * O outro lado das travas: resposta boa sai como foi escrita.
 *
 * `fixtures/respostas-aprovadas.json` guarda as respostas que o modelo de
 * verdade deu na rodada 21 das conversas simuladas (25/12/2026), lidas uma a
 * uma e aprovadas. Trava nova que mexe numa delas, ou acusa o que não existe,
 * troca um defeito por outro: a cliente recebe um texto genérico no lugar do
 * certo, e o modelo é chamado à toa.
 */
import { describe, expect, it } from "vitest";

import { outdatedDays, weekdayMismatches } from "../../src/lib/business-calendar.js";
import {
  answersTooShort,
  asksDurability,
  capitalizeSentences,
  dropDraftWords,
  dropFarewellAfterQuestion,
  dropPetNames,
  dropSecondConfirmation,
  fixSlips,
  inventedQuality,
  soundsBooked,
  statesDays,
  unknownFact,
} from "../../src/modules/assistant/reply-review.js";
import aprovadas from "./fixtures/respostas-aprovadas.json" with { type: "json" };
import { INFORMACOES } from "./support/studio-bela.js";

const FATOS = [
  INFORMACOES,
  "Unhas",
  "Av. Paulista, 1000, Sala 12, Bela Vista, São Paulo",
];

/** As etapas do acabamento que só mexem no texto, na ordem do serviço. */
const ACABAMENTO: ReadonlyArray<readonly [string, (texto: string) => string]> = [
  ["dropFarewellAfterQuestion", dropFarewellAfterQuestion],
  ["dropSecondConfirmation", dropSecondConfirmation],
  ["dropDraftWords", dropDraftWords],
  ["fixSlips", fixSlips],
  ["dropPetNames", dropPetNames],
  ["capitalizeSentences", capitalizeSentences],
];

describe("respostas aprovadas não são alteradas nem acusadas", () => {
  it("o arquivo cobre os três estilos", () => {
    expect(new Set(aprovadas.map((item) => item.estilo))).toEqual(
      new Set(["BALANCED", "CASUAL", "PROFESSIONAL"]),
    );
    expect(aprovadas.length).toBeGreaterThan(200);
  });

  it.each(ACABAMENTO)("%s devolve o texto igual", (_, etapa) => {
    const mexidas = aprovadas
      .map((item) => ({ ...item, saiu: etapa(item.ia) }))
      .filter((item) => item.saiu !== item.ia)
      .map((item) => `${item.conversa}: "${item.ia}" virou "${item.saiu}"`);
    expect(mexidas).toEqual([]);
  });

  it("nenhuma conferência acusa erro que não existe", () => {
    const acusadas = aprovadas.flatMap((item) => {
      const motivos = [
        weekdayMismatches(item.ia, item.hoje, []).length > 0 && "dia da semana",
        outdatedDays(item.ia, item.hoje).length > 0 && "dia que passou",
        inventedQuality(item.ia, FATOS) && "qualidade inventada",
        unknownFact(item.cliente, item.ia, FATOS) && "assunto não informado",
        answersTooShort(item.cliente, item.ia, FATOS) && "curta demais",
        asksDurability(item.cliente) && statesDays(item.ia) && "prazo inventado",
        item.ia.includes("?") && soundsBooked(item.ia) && "dada como marcada",
      ].filter(Boolean);
      return motivos.map((motivo) => `${item.conversa} (${motivo}): ${item.ia}`);
    });
    expect(acusadas).toEqual([]);
  });
});
