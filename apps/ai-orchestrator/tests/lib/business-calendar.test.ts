import { describe, expect, it } from "vitest";

import {
  addMissingDates,
  alignRelativeDays,
  alignWeekdaysToDates,
  dayLabel,
  mentionsDate,
  outdatedDays,
  shortTime,
  upcomingDays,
  weekdayMismatches,
} from "../../src/lib/business-calendar.js";

// Bateria de conversas de 2026-12-25: a cliente pediu quinta, a IA ofereceu
// "quinta (15/01)" quando 15/01/2027 é sexta, e o atendimento foi gravado na
// sexta. O dia da semana passou a sair daqui, nunca do modelo.
const TODAY = "2027-01-12";

describe("dia da semana e data", () => {
  it("escreve o dia como a IA fala com a cliente", () => {
    expect(dayLabel("2027-01-14")).toBe("quinta (14/01)");
    expect(dayLabel("2027-01-16")).toBe("sábado (16/01)");
    expect(shortTime("09:00")).toBe("9h");
    expect(shortTime("13:30")).toBe("13h30");
    expect(upcomingDays(TODAY, 3)).toBe(
      "terça (12/01), quarta (13/01), quinta (14/01)",
    );
  });

  it("acusa o dia da semana que não bate com a data", () => {
    expect(weekdayMismatches("Na quinta (15/01) tenho às 9h.", TODAY)).toEqual([
      { said: "quinta", date: "15/01", actual: "sexta" },
    ]);
    expect(
      weekdayMismatches(
        "Na quinta (14/01) tenho às 9h e na sexta-feira, 15/01, às 11h.",
        TODAY,
      ),
    ).toEqual([]);
  });

  it("vale o ano que a agenda devolveu, não o de hoje", () => {
    // 08/06/2026 foi segunda; 08/06/2027 é terça.
    expect(
      weekdayMismatches("segunda 08/06", "2026-12-25", [
        '{"date":"2026-06-08"}',
      ]),
    ).toEqual([]);
  });

  it("corrige o nome do dia pela data e acerta o artigo", () => {
    expect(alignWeekdaysToDates("Na quinta (16/01) tenho às 9h.", TODAY)).toBe(
      "No sábado (16/01) tenho às 9h.",
    );
    expect(
      alignWeekdaysToDates("Posso marcar na terça-feira, 13/01, às 9h?", TODAY),
    ).toBe("Posso marcar na quarta-feira, 13/01, às 9h?");
    expect(alignWeekdaysToDates("Na sábado tenho às 9h", TODAY)).toBe(
      "No sábado tenho às 9h",
    );
  });

  it("põe a data que faltou, quando a agenda consultada só tem um dia", () => {
    expect(
      addMissingDates("No sábado, tenho às 9h ou 11h.", [
        "2027-01-16",
        "2027-01-16",
      ]),
    ).toBe("No sábado (16/01), tenho às 9h ou 11h.");
    // Dois sábados, data já dita e despedida ficam como estão.
    expect(
      addMissingDates("No sábado tenho às 9h.", ["2027-01-16", "2027-01-23"]),
    ).toBe("No sábado tenho às 9h.");
    expect(addMissingDates("Te vejo sábado!", ["2027-01-16"])).toBe(
      "Te vejo sábado!",
    );
  });

  it("acusa oferta antiga: dia que já passou ou 'amanhã' de outro dia", () => {
    const old = "Amanhã, quarta (13/01), tenho às 9h ou 13h.";
    expect(outdatedDays(old, "2027-01-12")).toEqual([]);
    expect(outdatedDays(old, "2027-01-14")).toEqual(["13/01 ja passou"]);
    expect(outdatedDays("Hoje, quinta (14/01), tenho às 9h.", TODAY)).toEqual([
      "14/01 nao e hoje",
    ]);
  });

  it("troca hoje e amanhã pelo dia certo", () => {
    expect(
      alignRelativeDays("Amanhã, quinta (14/01), às 11h.", "2027-01-14"),
    ).toBe("Hoje, quinta (14/01), às 11h.");
    expect(alignRelativeDays("tenho amanhã, quinta (14/01)", TODAY)).toBe(
      "tenho quinta (14/01)",
    );
    const right = "Amanhã, quarta (13/01), tenho às 9h.";
    expect(alignRelativeDays(right, TODAY)).toBe(right);
  });

  it("sabe se a conversa falou de um dia", () => {
    expect(mentionsDate("pode ser sexta", "2027-01-15", TODAY)).toBe(true);
    expect(mentionsDate("dia 21, 15h", "2027-01-21", TODAY)).toBe(true);
    expect(mentionsDate("amanhã de tarde", "2027-01-13", TODAY)).toBe(true);
    // A cliente respondeu "10h" para a sexta e a IA preparou o sábado.
    expect(
      mentionsDate(
        "Posso mudar para sexta (22/01) às 10h?",
        "2027-01-23",
        TODAY,
      ),
    ).toBe(false);
  });

  it("não mexe em texto certo nem em número que não é data", () => {
    const text =
      "Quinta (14/01) às 9h, sexta (15/01) às 11h. Custa R$ 35 e leva 1/2 hora.";
    expect(alignWeekdaysToDates(text, TODAY)).toBe(text);
  });
});
