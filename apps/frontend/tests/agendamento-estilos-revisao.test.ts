/**
 * Revisão de 2026-12-25 do fluxo de agendamento. jsdom não faz layout: a prova
 * é a regra da folha; a medida no navegador foi feita com o Playwright.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

const sheet = (name: string) =>
  readFileSync(path.join(__dirname, "../src/shared/styles", name), "utf8");
const agenda = sheet("avenly-agenda.css");
const pickers = sheet("avenly-pickers.css");

function rule(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("}", at));
}

describe("fluxo de agendamento", () => {
  test("um link colado na observação quebra em vez de alargar a tela", () => {
    const text = rule(agenda, ".agenda-appt-text");
    expect(text).toContain("overflow-wrap: anywhere");
    expect(text).toContain("white-space: pre-line");
  });

  test("ao rolar, o ×, os passos, o rodapé e a coluna do dia continuam à vista", () => {
    // A tela tem a altura da janela e só o meio rola (D-258): o rodapé fixado
    // por distância deixava conteúdo aparecendo embaixo dele no tablet deitado.
    expect(
      rule(agenda, ".app-frame > main:has(.agenda-new-screen)"),
    ).toContain("height: 100dvh");
    expect(rule(agenda, ".booking-body")).toContain("overflow: hidden auto");
    expect(rule(agenda, ".booking-footer")).toContain("flex: none");
    expect(rule(agenda, ".booking-footer")).not.toContain("sticky");
    expect(
      rule(
        agenda,
        ".agenda-appt-split.agenda-appt-split-barless .list-detail-list",
      ),
    ).toContain("position: sticky");
  });

  test("o horário do detalhe não parte em duas linhas por causa do estado", () => {
    // "Concluído automaticamente" quebrava "13:15 – 14:45" em 390 px (2026-12-26).
    expect(rule(agenda, ".agenda-appt-hero")).toContain("white-space: nowrap");
    expect(rule(agenda, ".agenda-appt-when-row")).toContain("flex-wrap: wrap");
  });

  test("dia sem atendimento é legível, e o motivo não dá zoom no iPhone", () => {
    // `ink-faint` dava 3,3:1; `ink-muted` passa de 4,5:1 nos dois temas.
    expect(rule(pickers, ".date-picker-day[data-muted]")).toContain(
      "var(--at-color-ink-muted)",
    );
    expect(rule(agenda, ".agenda-cancel-reason")).toContain("font-size: 16px");
  });
});
