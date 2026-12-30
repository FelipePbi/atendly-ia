import { describe, expect, it } from "vitest";

import {
  buildRecap,
  recapYear,
  type RecapVisit,
} from "../../src/modules/loyalty/customer-recap.js";

/** Retrospectiva (D-267): a época e a conta do ano. */

const visit = (date: string, ...ids: string[]): RecapVisit => ({
  date,
  services: ids.map((id) => ({ id, name: `Serviço ${id}` })),
});
const build = (visits: RecapVisit[], hidden: string[] = []) =>
  buildRecap(2026, visits, "2025-03-08", new Set(hidden));

describe("época", () => {
  it.each([
    ["2026-11-30", null],
    ["2026-12-01", 2026],
    ["2026-12-31", 2026],
    ["2027-01-01", 2026],
    ["2027-01-10", 2026],
    ["2027-01-11", null],
  ])("%s", (date, year) => {
    expect(recapYear(date)).toBe(year);
  });
});

describe("o ano dela", () => {
  it("conta dias do ano, o mês, o serviço e desde quando", () => {
    expect(
      build([
        visit("2025-12-20", "b"),
        visit("2026-03-01", "a"),
        visit("2026-05-02", "a"),
        visit("2026-05-28", "b"),
        visit("2027-01-03", "b"),
      ]),
    ).toEqual({
      year: 2026,
      visits: 3,
      topMonth: 5,
      favoriteService: "Serviço a",
      since: "2025-03",
    });
  });

  it("dois atendimentos no mesmo dia são uma visita, e duas não bastam", () => {
    expect(
      build([
        visit("2026-03-01", "a"),
        visit("2026-03-01", "b"),
        visit("2026-04-01", "a"),
      ]),
    ).toBeNull();
  });

  // Mostrar o segundo colocado no lugar do discreto contaria uma mentira.
  it("preferido discreto não aparece, nem o segundo no lugar dele", () => {
    const visits = [
      visit("2026-01-05", "a"),
      visit("2026-02-05", "a"),
      visit("2026-03-05", "a", "b"),
      visit("2026-04-05", "b"),
    ];
    expect(build(visits)?.favoriteService).toBe("Serviço a");
    expect(build(visits, ["a"])?.favoriteService).toBeNull();
  });

  it("empate, visita única e falta de serviço não viram destaque", () => {
    expect(
      build([visit("2026-01-05"), visit("2026-02-05", "a"), visit("2026-03-05", "b")]),
    ).toMatchObject({ visits: 3, topMonth: null, favoriteService: null });
  });
});
