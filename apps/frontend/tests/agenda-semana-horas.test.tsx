// @vitest-environment jsdom
/**
 * Semana com todas as horas no eixo (pedido de 2026-12-30): de duas em duas em
 * destaque, as do meio mais leves, e o quarto de hora sob o mouse escrito na
 * grade, para saber onde tocar.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { WeekView } from "@/features/agenda/WeekView";

function week(onCreateAt = vi.fn()) {
  const view = render(
    <WeekView
      entries={[]}
      onCreateAt={onCreateAt}
      onSelectDay={vi.fn()}
      start="2026-09-28"
    />,
  );
  return { ...view, onCreateAt };
}

test("o eixo traz todas as horas, com uma sim e outra não em destaque", () => {
  const { container } = week();
  const hours = [...container.querySelectorAll(".week-map-hour")];
  expect(hours.map((hour) => hour.textContent)).toEqual(
    Array.from({ length: 13 }, (_, index) => `${index + 8}h`),
  );
  expect(
    hours
      .filter((hour) => !hour.classList.contains("is-between"))
      .map((hour) => hour.textContent),
  ).toEqual(["8h", "10h", "12h", "14h", "16h", "18h", "20h"]);
});

test("o horário escrito sob o mouse é o mesmo que o clique abre", () => {
  const { onCreateAt } = week();
  const slot = screen.getByRole("button", { name: /^Novo às 10:00, terça/u });
  expect(slot).toHaveAttribute("data-time", "10:00");
  vi.spyOn(slot, "getBoundingClientRect").mockReturnValue({
    height: 40,
    top: 0,
  } as DOMRect);
  fireEvent.mouseMove(slot, { clientY: 25 });
  expect(slot).toHaveAttribute("data-time", "10:30");
  fireEvent.click(slot, { clientY: 25, detail: 1 });
  expect(onCreateAt).toHaveBeenCalledExactlyOnceWith("2026-09-29", "10:30");
});
