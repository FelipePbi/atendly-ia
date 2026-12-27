import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { freeRefusalText } from "@/features/agenda/ConflictPanel";

/**
 * Validacao de 2026-10-12: no Remarcar, toda recusa sem nada ocupando dizia
 * "fora da grade de atendimento do negocio", mesmo com o horario dentro do
 * expediente. Agora o motivo segue o mesmo criterio do Novo agendamento.
 */
const availability = {
  granularityMinutes: 30,
  maxLeadDays: 90,
  minLeadMinutes: 120,
  rules: [
    { active: true, dayOfWeek: 5, startTime: "08:00", endTime: "12:00" },
    { active: true, dayOfWeek: 5, startTime: "13:00", endTime: "19:00" },
  ],
};
// A tela agora diz tambem quando o horario ja passou; o teste para o relogio
// na segunda anterior para falar dos outros motivos.
beforeAll(() => {
  vi.useFakeTimers({ now: new Date("2026-10-12T12:00:00-03:00") });
});
afterAll(() => {
  vi.useRealTimers();
});

// 16/10/2026 e sexta.
const friday = (startTime: string) => ({
  date: "2026-10-16",
  durationMinutes: 75,
  startTime,
});

describe("aviso de recusa no Remarcar", () => {
  test("fora do expediente: diz o horario de atendimento do dia", () => {
    expect(freeRefusalText({ availability, interval: friday("19:30") })).toBe(
      "Nenhum evento da agenda cobre este intervalo, mas ele fica fora do seu horário de atendimento: seu atendimento neste dia é das 08:00 às 12:00 e das 13:00 às 19:00.",
    );
  });

  test("dentro do expediente mas fora do passo: diz o passo da grade", () => {
    expect(freeRefusalText({ availability, interval: friday("13:15") })).toBe(
      "Nenhum evento da agenda cobre este intervalo, mas 13:15 não está entre os horários que a sua agenda oferece (de 30 em 30 minutos).",
    );
  });

  test("dentro do expediente e na grade: nunca diz fora do horario", () => {
    const text = freeRefusalText({ availability, interval: friday("13:30") });
    expect(text).not.toMatch(/fora do seu horário|fora da grade/);
    expect(text).toContain("pode estar reservado numa confirmação em andamento");
  });

  test("sem as regras lidas, nao inventa motivo", () => {
    expect(freeRefusalText({ availability: null, interval: friday("19:30") })).not.toMatch(
      /fora do seu horário/,
    );
  });
});

/**
 * Revisao de 2026-12-25: alem dos 90 dias, cedo demais ou no passado, o aviso
 * inventava "pode estar reservado numa confirmacao em andamento".
 */
describe("limites de antecedencia no aviso do Remarcar", () => {
  test("data alem do limite do negocio diz o limite", () => {
    const text = freeRefusalText({
      availability,
      interval: { ...friday("09:00"), date: "2027-12-17" },
    });
    expect(text).toContain("aceita marcar com até 365 dias de antecedência");
    expect(text).not.toContain("reservado");
  });

  test("horario que ja passou diz que passou", () => {
    expect(
      freeRefusalText({
        availability,
        interval: { ...friday("09:00"), date: "2026-10-09" },
      }),
    ).toContain("esse horário já passou");
  });

  // A profissional era avisada da antecedencia minima e maxima, que valem so
  // para a IA (decisao do dono, 2026-12-26).
  test("antecedencia da IA nao vira motivo de recusa para a profissional", () => {
    const text = freeRefusalText({
      availability: {
        ...availability,
        rules: [
          { active: true, dayOfWeek: 1, startTime: "08:00", endTime: "19:00" },
        ],
        timezone: "America/Sao_Paulo",
        ...{ minLeadMinutes: 10_080, maxLeadDays: 1 },
      },
      interval: { ...friday("13:00"), date: "2026-10-12" },
    });
    expect(text).not.toContain("antecedência");
  });
});
