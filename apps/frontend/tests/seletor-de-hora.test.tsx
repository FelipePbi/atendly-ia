// @vitest-environment jsdom
/**
 * Tambor de horas e minutos (Seletores-de-Data-e-Hora.dc.html), revisão de
 * 2026-12-25: ia só das 07 às 21, perdia setas do teclado e dizia "dentro do
 * seu horário" para um atendimento que terminava depois de fechar.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { TimePicker } from "@/shared/ui/pickers/TimePicker";

const HOURS = { end: "19:00", start: "09:00" };

function Harness({
  duration,
  initial = "",
}: {
  duration?: number;
  initial?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TimePicker
        businessHours={HOURS}
        duration={duration}
        onChange={setValue}
        value={value}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("tambor de horas", () => {
  test("oferece o dia inteiro e abre no começo do expediente", () => {
    render(<Harness />);
    const drum = screen.getByRole("listbox", { name: "Horas" });
    const options = [...drum.querySelectorAll('[role="option"]')];
    expect(options.map((item) => item.textContent)).toEqual(
      Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0")),
    );
    expect(
      drum.querySelector('[aria-selected="true"]')?.textContent,
    ).toBe("09");
  });

  test("setas rápidas contam todas, mesmo com a rolagem animada no meio do caminho", () => {
    vi.useFakeTimers();
    render(<Harness initial="09:00" />);
    const drum = screen.getByRole("listbox", { name: "Horas" });
    // O navegador anima a rolagem: aqui ela fica sempre no meio do caminho.
    drum.scrollTo = vi.fn() as typeof drum.scrollTo;
    for (let step = 1; step <= 8; step += 1) {
      fireEvent.keyDown(drum, { key: "ArrowDown" });
      drum.scrollTop = 9 * 44 + 20;
      fireEvent.scroll(drum);
      act(() => void vi.advanceTimersByTime(120));
    }
    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByTestId("value")).toHaveTextContent("17:00");
  });

  test("girar a roda do mouse continua escolhendo onde o tambor para", () => {
    vi.useFakeTimers();
    render(<Harness initial="09:00" />);
    const drum = screen.getByRole("listbox", { name: "Horas" });
    drum.scrollTo = vi.fn() as typeof drum.scrollTo;
    fireEvent.keyDown(drum, { key: "ArrowDown" });
    fireEvent.wheel(drum);
    drum.scrollTop = 14 * 44;
    fireEvent.scroll(drum);
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByTestId("value")).toHaveTextContent("14:00");
  });

  test("começar dentro e terminar depois de fechar avisa", () => {
    render(<Harness duration={120} initial="18:00" />);
    expect(
      screen.getByText(/Termina depois do seu horário de atendimento/),
    ).toBeVisible();
    expect(screen.queryByText(/^Dentro do seu/)).not.toBeInTheDocument();
  });

  test("terminar na hora de fechar ainda é dentro", () => {
    render(<Harness duration={120} initial="17:00" />);
    expect(screen.getByText(/^Dentro do seu horário/)).toBeVisible();
  });
});
