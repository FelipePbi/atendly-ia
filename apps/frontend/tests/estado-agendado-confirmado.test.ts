import { describe, expect, test } from "vitest";

import { appointmentStatusLabel } from "@/data";

// Pedido de 2026-12-27 (D-242): todo agendamento novo nascia "Confirmado".
describe("estado do agendamento", () => {
  test.each([
    ["CONFIRMED", null, "Agendado"],
    ["SCHEDULED", undefined, "Agendado"],
    ["CONFIRMED", "2026-12-27T12:00:00.000Z", "Confirmado"],
    ["COMPLETED", "2026-12-27T12:00:00.000Z", "Concluído"],
    ["NO_SHOW", null, "Não compareceu"],
    ["CANCELLED", "2026-12-27T12:00:00.000Z", "Cancelado"],
  ])("%s com confirmação %s é %s", (status, presenceConfirmedAt, label) => {
    expect(appointmentStatusLabel({ presenceConfirmedAt, status })).toBe(label);
  });
});
