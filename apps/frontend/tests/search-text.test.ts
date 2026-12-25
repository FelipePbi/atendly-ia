import { describe, expect, test } from "vitest";

import { matchesPerson, searchText } from "@/shared/searchText";

// Revisão da área logada de 2026-12-25: a busca não achava nome sem acento nem
// telefone com máscara, e a tela sugeria cadastrar a cliente de novo.
describe("busca que ignora acento e máscara", () => {
  test.each([
    ["natalia", "Natália Barros"],
    ["NATÁLIA", "Natalia Barros"],
    ["ursula", "Úrsula Pires"],
    ["d'arc", "Joana D'Arc Silva"],
  ])("%s acha %s", (query, name) => {
    expect(matchesPerson(query, { name })).toBe(true);
  });

  test.each(["(11) 98100-1357", "11 98100", "+55 11 98100-1357", "981001357"])(
    "%s acha pelo telefone",
    (query) => {
      expect(
        matchesPerson(query, { name: "Beatriz", phone: "+5511981001357" }),
      ).toBe(true);
    },
  );

  test("texto com número no meio não vira busca de telefone", () => {
    expect(
      matchesPerson("Ana 2", { name: "Beatriz", phone: "5511922222222" }),
    ).toBe(false);
  });

  test("busca vazia aceita todo mundo", () => {
    expect(matchesPerson("  ", { name: null })).toBe(true);
    expect(searchText(" Pé e Mão ")).toBe("pe e mao");
  });
});
