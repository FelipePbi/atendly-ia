import "./support/test-env.js";

import { describe, expect, it } from "vitest";

import { middle, personPace } from "../../src/modules/loyalty/loyalty-measurement.js";

/** Medição do teste da Fidelidade (D-250): a conta de uma pessoa. */
describe("ritmo de uma pessoa", () => {
  const start = "2026-06-01";

  it("compara os dias entre visitas, antes e depois do cartão", () => {
    // 30 em 30 antes; 20 em 20 depois.
    expect(
      personPace(
        ["2026-04-01", "2026-05-01", "2026-05-31", "2026-06-20", "2026-07-10"],
        start,
        "2026-07-15",
      ),
    ).toEqual({ before: 30, after: 20 });
  });
  it("sem duas visitas antes não há com o que comparar", () => {
    expect(personPace(["2026-05-31", "2026-06-20"], start, "2026-07-15")).toBeNull();
    expect(personPace([], start, "2026-07-15")).toBeNull();
  });
  it("duas visitas no mesmo dia são uma", () => {
    expect(
      personPace(["2026-04-01", "2026-04-01", "2026-05-01"], start, "2026-06-05"),
    ).toEqual({ before: 30, after: null });
  });
  // Sem isto só quem voltou entraria na conta, e o resultado sairia melhor do
  // que é.
  it("quem está demorando mais do que costumava conta como demora", () => {
    expect(
      personPace(["2026-04-01", "2026-05-01", "2026-06-05"], start, "2026-08-04"),
    ).toEqual({ before: 30, after: (35 + 60) / 2 });
  });
  // Na simulação, uma cliente que sumiu levava a média de -30% para +464%.
  it("vale a cliente do meio: uma que sumiu não decide sozinha", () => {
    expect(middle([-30, -20, -15, -10, 900])).toBe(-15);
    expect(middle([-20, -10])).toBe(-15);
    expect(middle([])).toBeNull();
  });
  it("quem sumiu antes do cartão só passa a demorar a partir dele", () => {
    const visits = ["2025-01-01", "2025-01-31"];
    expect(personPace(visits, start, "2026-06-20")).toEqual({ before: 30, after: null });
    expect(personPace(visits, start, "2026-07-11")).toEqual({ before: 30, after: 40 });
  });
});
