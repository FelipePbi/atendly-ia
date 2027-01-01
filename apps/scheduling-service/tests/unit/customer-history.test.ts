/** Costume da cliente (D-281): o palpite de serviço que a IA oferece. */
import { describe, expect, it } from "vitest";

import { usualServices } from "../../src/modules/customers/customer-history.js";

const visits = (...services: string[][]) =>
  services.map((names, index) => ({
    date: `2026-12-${String(28 - index).padStart(2, "0")}`,
    services: names,
  }));
const FOX = ["Manutenção Efeito Fox"];

describe("usualServices", () => {
  it("três visitas iguais entre as cinco últimas são costume", () => {
    expect(
      usualServices(visits(["Aplicação"], FOX, ["5D"], FOX, FOX)),
    ).toEqual(FOX);
  });
  it("a ordem dos serviços na visita não muda a combinação", () => {
    expect(
      usualServices(visits(["Pé", "Mão"], ["Mão", "Pé"], ["Pé", "Mão"])),
    ).toEqual(["Pé", "Mão"]);
  });
  it("sem repetição bastante, não há costume", () => {
    expect(usualServices(visits(FOX, FOX, ["5D"], ["Design"]))).toBeNull();
    expect(usualServices([])).toBeNull();
  });
  it("o que ela fazia antes das cinco últimas não conta", () => {
    expect(
      usualServices(
        visits(["A"], ["B"], ["C"], ["D"], FOX, FOX, FOX, FOX),
      ),
    ).toBeNull();
  });
});
