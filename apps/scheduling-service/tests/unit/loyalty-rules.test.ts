import { describe, expect, it } from "vitest";

import {
  promisedDate,
  returnedOnTime,
  rewardState,
  stampsExpireOn,
  visitsLeft,
  welcomeStamps,
} from "../../src/modules/loyalty/loyalty-rules.js";

/** Regras puras da Fidelidade (D-247), sem banco. */

const lash = {
  serviceIds: ["cilios"],
  lastVisitByService: new Map([["cilios", "2027-01-01"]]),
  intervalByService: new Map<string, number | null>([["cilios", 21]]),
};

describe("voltou no prazo", () => {
  // Data esperada: 22/01. A folga vai até 29/01.
  it.each([
    ["2027-01-10", true],
    ["2027-01-22", true],
    ["2027-01-29", true],
    ["2027-01-30", false],
  ])("volta em %s: %s", (promised, expected) => {
    expect(returnedOnTime({ ...lash, promised })).toBe(expected);
  });

  it("serviço sem prazo ou feito pela primeira vez não dá o extra", () => {
    const promised = "2027-01-10";
    expect(
      returnedOnTime({
        ...lash,
        promised,
        intervalByService: new Map([["cilios", null]]),
      }),
    ).toBe(false);
    expect(
      returnedOnTime({ ...lash, promised, lastVisitByService: new Map() }),
    ).toBe(false);
  });
});

describe("data que vale para o prazo", () => {
  const moved = (source: string, beforeDate: string, afterDate: string) => ({
    source,
    beforeDate,
    afterDate,
  });

  it("adiamento pela profissional mantém a data original", () => {
    expect(
      promisedDate("2027-02-05", [moved("USER", "2027-01-28", "2027-02-05")]),
    ).toBe("2027-01-28");
  });

  it("adiamento pedido pela cliente vale a data nova", () => {
    expect(
      promisedDate("2027-02-05", [moved("AI", "2027-01-28", "2027-02-05")]),
    ).toBe("2027-02-05");
  });

  it("cliente adia e depois a profissional adia: vale a que a cliente pediu", () => {
    expect(
      promisedDate("2027-02-10", [
        moved("AI", "2027-01-28", "2027-02-05"),
        moved("USER", "2027-02-05", "2027-02-10"),
      ]),
    ).toBe("2027-02-05");
  });

  it("antecipar nunca piora a data", () => {
    expect(
      promisedDate("2027-01-20", [moved("USER", "2027-01-28", "2027-01-20")]),
    ).toBe("2027-01-20");
  });
});

describe("selos e validade", () => {
  it("selos iniciais: até dois, e nunca completam o cartão", () => {
    expect([0, 1, 2, 9].map((visits) => welcomeStamps(visits, 10))).toEqual([
      0, 1, 2, 2,
    ]);
    expect(welcomeStamps(9, 3)).toBe(2);
  });

  it("visitas que faltam, voltando no prazo", () => {
    expect(visitsLeft(0, 10, 1)).toBe(5);
    expect(visitsLeft(8, 10, 1)).toBe(1);
    expect(visitsLeft(8, 10, 0)).toBe(2);
    expect(visitsLeft(10, 10, 1)).toBe(0);
  });

  it("vence 12 meses depois da última visita, também em ano bissexto", () => {
    expect(stampsExpireOn("2027-01-15")).toBe("2028-01-15");
    expect(stampsExpireOn("2028-02-29")).toBe("2029-02-28");
  });
});

describe("situação do prêmio", () => {
  const reward = { cancelledAt: null, expiresOn: "2027-03-01" };
  it("sai do atendimento ligado a ele e da validade", () => {
    const today = "2027-03-02";
    const state = (status: string | null, on = today) =>
      rewardState({ ...reward, appointment: status ? { status } : null }, on);
    expect(state("COMPLETED")).toBe("USED");
    // Reservado antes de vencer continua valendo no dia marcado.
    expect(state("CONFIRMED")).toBe("RESERVED");
    expect(state(null)).toBe("EXPIRED");
    expect(state(null, "2027-03-01")).toBe("AVAILABLE");
    // Horário cancelado ou com falta devolve o prêmio, na validade original.
    expect(state("CANCELLED", "2027-02-01")).toBe("AVAILABLE");
    expect(state("NO_SHOW", "2027-02-01")).toBe("AVAILABLE");
  });
});
