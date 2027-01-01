/** Horários em botões (D-284): só com a função ligada, e só o que está livre. */
import { expect, it } from "vitest";

import { createEvalWorld, proibirRede } from "./harness.js";

proibirRede();

const slots = ["09:00", "14:00", "16:30"].map((startTime) => ({
  date: "2026-06-08",
  startTime,
  endTime: "17:30",
}));
const turno = {
  cliente: "quero marcar design de sobrancelha na segunda",
  modelo: [
    {
      nota: "consulta o dia",
      toolCalls: [
        {
          id: "call-1",
          name: "get_availability",
          args: { serviceId: "service-2", startDate: "2026-06-08" },
        },
      ],
    },
    {
      nota: "oferece",
      decision: {
        action: "send_message",
        messages: [
          "Na segunda (08/06) tenho às 9h, 14h ou 16h30. Qual fica melhor?",
        ],
        confidence: 0.9,
      },
    },
  ],
} as never;

it("ligada, os horários vão no texto e nos botões", async () => {
  const reply = await createEvalWorld({ slots, timeButtons: true }).send(turno);
  expect(reply.text).toContain("9h, 14h ou 16h30");
  expect(reply.buttons).toEqual([
    { id: "horario:2026-06-08:09:00", label: "9h" },
    { id: "horario:2026-06-08:14:00", label: "14h" },
    { id: "horario:2026-06-08:16:30", label: "16h30" },
  ]);
});

it("desligada, que é o padrão, só o texto", async () => {
  const reply = await createEvalWorld({ slots }).send(turno);
  expect(reply.text).toContain("9h, 14h ou 16h30");
  expect(reply.buttons).toBeUndefined();
});
