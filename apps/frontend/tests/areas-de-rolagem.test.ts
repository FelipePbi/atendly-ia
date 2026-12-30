/**
 * Defeitos vistos em produção em 2026-12-30. jsdom não faz layout: a prova é a
 * regra da folha, e a medida foi feita no navegador, em todas as telas logadas.
 *
 * - Texto só para leitor de tela (`.sr-only`, absoluto) escapava da área que
 *   rola quando ela não era o bloco de referência dele: a página de Conversas
 *   ganhava um vazio do tamanho da lista.
 * - `.is-past { position: relative }`, da página da cliente, valia no app
 *   inteiro e empilhava os atendimentos passados da Semana.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

const DIR = path.join(__dirname, "../src/shared/styles");
const rules = readdirSync(DIR)
  .filter((file) => file.endsWith(".css"))
  .flatMap((file) => {
    const css = readFileSync(path.join(DIR, file), "utf8").replace(
      /\/\*[\s\S]*?\*\//gu,
      "",
    );
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((match) => ({
      body: match[2],
      file,
      selector: match[1].trim().replace(/\s+/gu, " "),
    }));
  });

/** Já são referência por outro motivo, ou só guardam texto corrido. */
const EXCEPTIONS = new Set([
  ".studio-phone-screen", // `transform`
  ".modal", // dentro do véu, que é fixo
  ".composer-input", // campo de texto
  ".customer-note-quote", // só texto
]);

describe("áreas de rolagem", () => {
  test("toda área que rola na vertical segura o texto oculto que está nela", () => {
    const scrollers = rules.filter(({ body }) =>
      /overflow(?:-y)?:\s*(?:hidden\s+)?(?:auto|scroll)/u.test(body),
    );
    expect(scrollers.length).toBeGreaterThan(10);
    expect(
      scrollers
        .filter(
          ({ body }) => !/position:\s*(?:relative|sticky|fixed)/u.test(body),
        )
        .map(({ file, selector }) => `${file}: ${selector}`)
        .filter((item) => !EXCEPTIONS.has(item.split(": ")[1])),
    ).toEqual([]);
  });

  test("classe de estado nunca posiciona nada sozinha", () => {
    expect(
      rules
        .filter(({ body }) => /(?:^|[;\s])position:/u.test(body))
        .flatMap(({ file, selector }) =>
          selector.split(",").map((part) => ({ file, part: part.trim() })),
        )
        .filter(({ part }) =>
          /^(?:\[[^\]]+\]\s*)?\.(?:is|has)-[\w-]+(?:::\w+)?$/u.test(part),
        )
        .map(({ file, part }) => `${file}: ${part}`),
    ).toEqual([]);
  });

  test("a coluna ao lado desconta só a parte dos avisos que ainda se vê", () => {
    const heights = rules
      .filter(({ selector }) => selector.endsWith(".list-detail-list"))
      .flatMap(({ body }) => body.match(/height:\s*calc\([^;]+/gu) ?? []);
    expect(heights.length).toBeGreaterThan(2);
    for (const height of heights) {
      expect(height).toContain("var(--shell-status-seen, 0px)");
    }
  });
});
