// @vitest-environment jsdom
/**
 * Dia, Semana e Mês, revisão de 2026-12-25. Cada caso é um defeito visto na
 * tela com a agenda cheia da conta de teste: "Novo" sempre em hoje, o dia que
 * se perdia ao recarregar, a Agenda aberta que não mostrava o que a IA marcou, o
 * dia fechado que esticava a semana para 24 horas e textos de sistema.
 */

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Appointment, AvailabilityException } from "@/data";
import { AgendaBoard } from "@/features/agenda/AgendaBoard";
import { AgendaDayColumn } from "@/features/agenda/AgendaDayColumn";
import type { AgendaEntry } from "@/features/agenda/occupancy";
import { layoutDayEntries } from "@/features/agenda/timeGrid";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";
import { forget } from "@/shared/runtime/sessionMemory";

import { expectNoA11yViolations } from "./support/a11y";

vi.mock("next/navigation", () => ({
  usePathname: () => "/agenda",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const calendar = {
  getCalendar: vi.fn(),
  listAppointments: vi.fn(),
  listAvailabilityExceptions: vi.fn(),
  listTimeBlocks: vi.fn(),
};
const getAgendaViewPreference = vi.fn();
const getSettings = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    calendar,
    serviceCatalog: { list: () => Promise.resolve({ items: [] }) },
    settings: { get: getSettings, getAgendaViewPreference },
  }),
  useProductRuntime: () => ({ session: null }),
}));

const CALENDAR = {
  capabilities: {
    createAppointments: true,
    manageAvailability: true,
    manageCustomers: true,
    manageServices: true,
    migrate: false,
  },
  integration: null,
  source: "AVENLY" as const,
  timezone: "America/Sao_Paulo",
};

function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    bufferAfterMinutes: 0,
    bufferBeforeMinutes: 0,
    comments: null,
    customer: { id: "c1", name: "Ana Paula", phone: null },
    customerId: "c1",
    date: "2026-09-29",
    durationMinutes: 60,
    endTime: "11:00",
    id: "apt-1",
    presenceConfirmedAt: null,
    services: [
      {
        durationMinutes: 60,
        name: "Manicure",
        price: 45,
        priceType: "FIXED",
        serviceId: "s1",
      },
    ],
    source: "USER",
    startTime: "10:00",
    status: "CONFIRMED",
    title: null,
    totalPrice: 45,
    totalPriceType: "FIXED",
    ...overrides,
  } as Appointment;
}

function closedDay(date: string, reason: string | null): AvailabilityException {
  return {
    available: false,
    date,
    decidedBy: null,
    decidedReason: null,
    endTime: null,
    id: `exc-${date}`,
    reason,
    startTime: null,
  };
}

function setup() {
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

async function renderBoard(initialDate?: string) {
  const view = render(
    <ShellConfigProvider>
      <AgendaBoard initialDate={initialDate} />
    </ShellConfigProvider>,
  );
  await screen.findByRole("tab", { name: "Dia" });
  return view;
}

async function openView(user: ReturnType<typeof setup>, name: string) {
  await user.click(await screen.findByRole("tab", { name }));
}

beforeEach(() => {
  forget();
  window.localStorage.clear();
  window.innerWidth = 390;
  window.history.replaceState(null, "", "/agenda");
  vi.useFakeTimers({ shouldAdvanceTime: true });
  // Terça, 29 de setembro.
  vi.setSystemTime(new Date(2026, 8, 29, 12, 0, 0));
  for (const mock of Object.values(calendar)) mock.mockReset();
  calendar.getCalendar.mockResolvedValue(CALENDAR);
  calendar.listAppointments.mockResolvedValue([]);
  calendar.listAvailabilityExceptions.mockResolvedValue([]);
  calendar.listTimeBlocks.mockResolvedValue([]);
  getAgendaViewPreference.mockResolvedValue({
    hiddenWeekdays: [],
    initialView: null,
  });
  getSettings.mockResolvedValue({ availability: { rules: [] } });
});

afterEach(() => vi.useRealTimers());

describe("o dia aberto acompanha a pessoa", () => {
  test("'Novo' e o toque na grade levam o dia aberto", async () => {
    const user = setup();
    await renderBoard("2026-10-14");
    await user.click(
      await screen.findByRole("button", { name: /^Novo às 10:00/ }),
    );
    expect(
      await screen.findByRole("link", { name: "Agendamento" }),
    ).toHaveAttribute("href", "/agenda/novo?date=2026-10-14&time=10%3A00");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Novo" }));
    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByRole("link", { name: "Agendamento" }),
    ).toHaveAttribute("href", "/agenda/novo?date=2026-10-14");
    expect(
      within(sheet).getByRole("link", { name: "Bloquear horário" }),
    ).toHaveAttribute("href", "/agenda/bloquear?date=2026-10-14");
  });

  test("no Mês, 'Novo' abre no dia marcado; dia que já passou não vai junto", async () => {
    const user = setup();
    await renderBoard();
    await openView(user, "Mês");
    await user.click(
      await screen.findByRole("button", { name: /^30 de setembro/ }),
    );
    await user.click(screen.getByRole("button", { name: "Novo" }));
    expect(
      await screen.findByRole("link", { name: "Agendamento" }),
    ).toHaveAttribute("href", "/agenda/novo?date=2026-09-30");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: /^10 de setembro/ }));
    await user.click(screen.getByRole("button", { name: "Novo" }));
    expect(
      await screen.findByRole("link", { name: "Agendamento" }),
    ).toHaveAttribute("href", "/agenda/novo");
  });

  test("andar de dia põe o dia na URL, sem empilhar no histórico; hoje fica limpo", async () => {
    const user = setup();
    await renderBoard();
    const steps = window.history.length;
    await user.click(await screen.findByRole("button", { name: "Próximo dia" }));
    await screen.findByText("Quarta, 30");
    expect(window.location.search).toBe("?dia=2026-09-30");

    await user.click(screen.getByRole("button", { name: "Dia anterior" }));
    await screen.findByText("Hoje, terça 29");
    expect(window.location.search).toBe("");
    expect(window.history.length).toBe(steps);
  });

  test("no voltar do navegador vale o dia da URL, não o que a página trouxe quando nasceu", async () => {
    window.history.replaceState(null, "", "/agenda?dia=2026-10-14");
    await renderBoard(undefined);
    expect(await screen.findByText("Quarta, 14")).toBeVisible();
  });
});

describe("a Agenda aberta se mantém em dia", () => {
  test("o que a IA marcou aparece sozinho, sem esqueleto e com a folha aberta no lugar", async () => {
    const user = setup();
    await renderBoard();
    await screen.findByText(/toque num horário para agendar|nenhum atendimento|você não atende/);
    await user.click(screen.getByRole("button", { name: "Novo" }));
    await screen.findByRole("dialog");

    calendar.listAppointments.mockResolvedValue([appointment()]);
    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(await screen.findByText("Ana Paula")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(document.querySelector(".skeleton")).toBeNull();
  });

  test("releitura automática que falha deixa a agenda na tela", async () => {
    calendar.listAppointments.mockResolvedValue([appointment()]);
    await renderBoard();
    await screen.findByText("Ana Paula");

    calendar.listAppointments.mockRejectedValue(new Error("rede"));
    await act(() => vi.advanceTimersByTimeAsync(61_000));

    expect(screen.getByText("Ana Paula")).toBeVisible();
    expect(screen.queryByText("Agenda indisponível")).toBeNull();
  });
});

describe("dia fechado em 'Bloquear horário'", () => {
  beforeEach(() => {
    // Terça, das 9h às 19h: há horas fora do expediente para a sombra aparecer.
    getSettings.mockResolvedValue({
      availability: {
        rules: [
          { active: true, dayOfWeek: 2, endTime: "19:00", startTime: "09:00" },
          { active: true, dayOfWeek: 3, endTime: "19:00", startTime: "09:00" },
        ],
      },
    });
  });

  test("no Dia, diz 'Dia fechado' e o motivo, sem hora nem termo de sistema", async () => {
    calendar.listAvailabilityExceptions.mockResolvedValue([
      closedDay("2026-09-29", "Feriado"),
    ]);
    await renderBoard();

    const row = (await screen.findByText("Dia fechado")).closest(
      ".agenda-day-row",
    );
    expect(row).toHaveTextContent(/^Dia fechadoFeriado$/);
    const summary = document.querySelector(".agenda-day-summary");
    expect(summary).toHaveTextContent("dia fechado");
    expect(summary).not.toHaveTextContent("0 atendimentos");
  });

  test("na Semana, a grade continua de 8h a 20h e o atendimento usa a coluna inteira", async () => {
    calendar.listAppointments.mockResolvedValue([appointment()]);
    calendar.listAvailabilityExceptions.mockResolvedValue([
      closedDay("2026-09-29", "Feriado"),
    ]);
    const user = setup();
    const { container } = await renderBoard();
    await openView(user, "Semana");

    const map = await screen.findByRole("region", { name: "Mapa da semana" });
    expect(map.style.getPropertyValue("--hours")).toBe("12");
    const bar = within(map).getByRole("link", { name: /Ana Paula/ });
    expect(bar.style.getPropertyValue("--lanes")).toBe("1");
    const closed = within(map).getByText("Fechado");
    expect(closed.parentElement).toHaveTextContent("Fechado: Feriado");
    // A sombra de "fora do horário" cobria a palavra (reteste de 2026-12-26).
    expect(
      closed.closest(".week-map-column")?.querySelector(".week-map-off"),
    ).toBeNull();
    expect(
      screen.getByRole("region", { name: "Resumo do dia" }),
    ).toHaveTextContent("Dia fechado: Feriado");
    await expectNoA11yViolations(container);
  });

  test("no Mês e no resumo, 'dia fechado' em vez de bloqueio ou dia livre", async () => {
    calendar.listAvailabilityExceptions.mockResolvedValue([
      closedDay("2026-09-30", null),
    ]);
    const user = setup();
    await renderBoard();
    await openView(user, "Mês");
    await user.click(
      await screen.findByRole("button", {
        name: "30 de setembro, dia fechado",
      }),
    );
    expect(
      screen.getByRole("region", { name: "Resumo do dia" }),
    ).toHaveTextContent("Dia fechado.");
  });
});

describe("dias ocultos", () => {
  test("a Semana avisa do atendimento em dia oculto, e 'Mostrar' abre os dias visíveis", async () => {
    getAgendaViewPreference.mockResolvedValue({
      hiddenWeekdays: [6],
      initialView: null,
    });
    calendar.listAppointments.mockResolvedValue([
      appointment({ date: "2026-10-03" }),
      appointment({ date: "2026-10-03", id: "apt-2" }),
    ]);
    const user = setup();
    await renderBoard();
    await openView(user, "Semana");

    expect(
      await screen.findByText("1 dia oculto com 2 atendimentos"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(
      await screen.findByRole("dialog", { name: "Dias visíveis" }),
    ).toBeVisible();
  });

  test("dia oculto sem atendimento não gera aviso", async () => {
    getAgendaViewPreference.mockResolvedValue({
      hiddenWeekdays: [0],
      initialView: null,
    });
    const user = setup();
    await renderBoard();
    await openView(user, "Semana");
    await screen.findByRole("region", { name: "Mapa da semana" });
    expect(screen.queryByText(/oculto/)).toBeNull();
  });
});

describe("estado e contagem iguais nas três visões", () => {
  test("no Mês a falta vem riscada, e o dia de hoje só destaca o mês que o contém", async () => {
    window.innerWidth = 1440;
    calendar.listAppointments.mockResolvedValue([
      appointment({ date: "2026-09-08", status: "NO_SHOW" }),
      appointment({
        customer: { id: "c2", name: "Bia Castro", phone: null },
        date: "2026-09-08",
        id: "apt-2",
        status: "COMPLETED",
      }),
    ]);
    const user = setup();
    await renderBoard();
    await openView(user, "Mês");

    const missed = await screen.findByText("Ana Paula");
    expect(missed.closest(".month-line")).toHaveClass("is-no-show");
    expect(
      screen.getByText("Bia Castro").closest(".month-line"),
    ).not.toHaveClass("is-no-show");
    expect(screen.getByText("TER")).toHaveClass("is-today");

    for (let step = 0; step < 2; step += 1) {
      await user.click(screen.getByRole("button", { name: "Próximo mês" }));
    }
    await screen.findByRole("button", { name: /Abrir calendário, Novembro/ });
    expect(screen.getByText("TER")).not.toHaveClass("is-today");
  });

  test("na Semana, o dia de ontem esmaece como o que já passou hoje", async () => {
    calendar.listAppointments.mockResolvedValue([
      appointment({ date: "2026-09-28" }),
      appointment({
        customer: { id: "c2", name: "Bia Castro", phone: null },
        date: "2026-09-30",
        id: "apt-2",
      }),
    ]);
    const user = setup();
    await renderBoard();
    await openView(user, "Semana");

    expect(await screen.findByRole("link", { name: /Ana Paula/ })).toHaveClass(
      "is-past",
    );
    expect(screen.getByRole("link", { name: /Bia Castro/ })).not.toHaveClass(
      "is-past",
    );
  });

  test("o resumo conta o atendimento sem serviço cadastrado", async () => {
    calendar.listAppointments.mockResolvedValue([
      appointment(),
      appointment({ id: "apt-2", services: [], title: "Retoque rápido" }),
    ]);
    const user = setup();
    await renderBoard();
    await openView(user, "Semana");
    const summary = await screen.findByRole("region", {
      name: "Resumo do dia",
    });
    expect(summary).toHaveTextContent("2 atendimentos");
    expect(within(summary).getByText("Retoque rápido")).toBeVisible();
  });

  test("três atendimentos de 10 min seguidos ficam lado a lado; os de 30 não mudam", () => {
    const entry = (start: number, end: number, kind = "appointment") =>
      ({
        date: "2026-09-29",
        endMinutes: end,
        key: `${kind}-${start}`,
        kind,
        startMinutes: start,
      }) as AgendaEntry;
    const lanes = (entries: AgendaEntry[]) =>
      layoutDayEntries(entries).map(({ lane }) => [lane.index, lane.total]);

    expect(lanes([entry(780, 790), entry(790, 800), entry(800, 810)])).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
    ]);
    expect(lanes([entry(600, 630), entry(630, 660)])).toEqual([
      [0, 1],
      [0, 1],
    ]);
    // O intervalo encosta no próprio atendimento, sem dividir a coluna.
    expect(lanes([entry(600, 610), entry(610, 620, "buffer")])).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });
});

describe("a coluna do dia ao lado dos fluxos", () => {
  test.each([
    ["sem a barra (novo, remarcar, cancelar)", false, 0],
    ["com a barra (detalhe)", true, 1],
  ])("%s: os horários tocáveis", async (_name, bar, slots) => {
    window.innerWidth = 1440;
    render(
      <AgendaDayColumn
        bar={bar}
        calendar={CALENDAR}
        date="2026-10-14"
        split
      >
        <p>fluxo</p>
      </AgendaDayColumn>,
    );
    await screen.findByText(/toque num horário para agendar|nenhum atendimento/);
    expect(
      screen.queryAllByRole("button", { name: /^Novo às 10:00/ }),
    ).toHaveLength(slots);
  });
});
