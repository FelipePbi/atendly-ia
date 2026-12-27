// @vitest-environment jsdom
/**
 * Ajustes da Agenda pedidos em 2026-12-27 (D-236):
 *
 * 1. editar um agendamento: serviço, duração, dia e hora num ato só;
 * 2. o Dia mostra os espaços livres, e tocar num deles leva dia e hora;
 * 3. o bloqueio que já existe é editado, e não só movido ou removido.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { AppointmentEditDialog } from "@/features/agenda/AppointmentEditDialog";
import { DayView } from "@/features/agenda/DayView";
import {
  type AgendaEntry,
  appointmentEntries,
  freeRanges,
  timeBlockEntries,
} from "@/features/agenda/occupancy";
import { OccurrenceActions } from "@/features/agenda/OccurrenceActions";

import { expectNoA11yViolations } from "./support/a11y";

const calendar = vi.hoisted(() => ({
  editAppointment: vi.fn(),
  listAppointments: vi.fn(),
  listAvailabilityExceptions: vi.fn(),
  listTimeBlocks: vi.fn(),
  moveBlockOccurrence: vi.fn(),
}));

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    calendar,
    serviceCatalog: {
      list: async () => ({
        items: [
          service("corte", "Corte", 40),
          service("escova", "Escova", 30),
          { ...service("antigo", "Antigo", 30), active: false },
        ],
      }),
    },
    settings: { get: async () => ({ availability: null }) },
  }),
}));

function service(id: string, name: string, durationMinutes: number) {
  return { active: true, durationMinutes, id, name };
}

const DAY = "2027-02-02"; // terça-feira

function appointment(overrides: Record<string, unknown> = {}) {
  return {
    bufferAfterMinutes: 0,
    bufferBeforeMinutes: 0,
    customer: { id: "ana", name: "Ana Paula", phone: "+5511999990000" },
    customerId: "ana",
    date: DAY,
    durationMinutes: 40,
    endTime: "09:40",
    id: "appt-1",
    services: [
      {
        defaultDurationMinutes: 40,
        durationMinutes: 40,
        name: "Corte",
        price: 50,
        priceType: "FIXED",
        serviceId: "corte",
      },
    ],
    startTime: "09:00",
    status: "CONFIRMED",
    title: null,
    totalPrice: 50,
    totalPriceType: "FIXED",
    ...overrides,
  } as never;
}

function block(startAt: string, endAt: string) {
  return {
    createdAt: null,
    endAt: `${DAY}T${endAt}:00-03:00`,
    id: "block-1",
    kind: "BLOCK",
    reason: "Todo dia",
    seriesId: null,
    startAt: `${DAY}T${startAt}:00-03:00`,
    title: "Almoço",
  } as never;
}

const TZ = "America/Sao_Paulo";
const RULES = [
  { active: true, dayOfWeek: 2, endTime: "18:00", startTime: "09:00" },
];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-02-01T12:00:00-03:00"), toFake: ["Date"] });
  calendar.listAppointments.mockResolvedValue([]);
  calendar.listAvailabilityExceptions.mockResolvedValue([]);
  calendar.listTimeBlocks.mockResolvedValue([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("espaços livres do Dia", () => {
  const entries: AgendaEntry[] = [
    ...appointmentEntries([appointment()]),
    ...timeBlockEntries([block("12:00", "13:00")], TZ),
  ];

  test("sai do expediente o que está ocupado; trecho menor que 15 min não conta", () => {
    expect(freeRanges(RULES, entries, 2)).toEqual([
      [580, 720],
      [780, 1080],
    ]);
    const almost = appointmentEntries([
      appointment({ endTime: "17:50", startTime: "09:00" }),
    ]);
    expect(freeRanges(RULES, almost, 2)).toEqual([]);
  });

  test("hoje, só daqui em diante, no próximo quarto de hora", () => {
    expect(freeRanges(RULES, entries, 2, 14 * 60 + 7)).toEqual([[855, 1080]]);
  });

  test("sem as regras, ou em dia que não atende, nada é dito livre", () => {
    expect(freeRanges(null, entries, 2)).toEqual([]);
    expect(freeRanges(RULES, entries, 0)).toEqual([]);
  });

  test("tocar no espaço livre leva o dia e a hora; no passado não há espaço", async () => {
    const onCreateAt = vi.fn();
    const { container, rerender } = render(
      <DayView
        availabilityRules={RULES}
        date={DAY}
        entries={entries}
        onCreateAt={onCreateAt}
        onSelectDay={() => undefined}
      />,
    );
    const free = screen.getByRole("button", { name: /13:00.*Livre até 18:00/ });
    await userEvent.click(free);
    expect(onCreateAt).toHaveBeenCalledWith(DAY, "13:00");
    await expectNoA11yViolations(container);

    vi.setSystemTime(new Date("2027-02-05T12:00:00-03:00"));
    rerender(
      <DayView
        availabilityRules={RULES}
        date={DAY}
        entries={[...entries]}
        key="depois"
        onCreateAt={onCreateAt}
        onSelectDay={() => undefined}
      />,
    );
    expect(screen.queryByText("Livre")).toBeNull();
  });
});

describe("editar agendamento", () => {
  function open(current = appointment()) {
    const onSaved = vi.fn();
    render(
      <AppointmentEditDialog
        appointment={current}
        onClose={() => undefined}
        onSaved={onSaved}
        serviceColors={new Map()}
        timezone={TZ}
      />,
    );
    return { dialog: screen.getByRole("dialog"), onSaved };
  }

  test("troca o serviço e salva tudo de uma vez, com o aviso à cliente marcado", async () => {
    const saved = appointment({ endTime: "09:30" });
    calendar.editAppointment.mockResolvedValue(saved);
    const user = userEvent.setup();
    const { dialog, onSaved } = open();
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeDisabled();

    await user.click(
      await within(dialog).findByRole("button", { name: "Adicionar serviço" }),
    );
    // Serviço desativado não entra.
    expect(within(dialog).queryByRole("button", { name: "Antigo" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Escova" }));
    await user.click(within(dialog).getByRole("button", { name: "Tirar Corte" }));
    expect(within(dialog).getByText(/09:00 – 09:30/)).toBeVisible();
    await expectNoA11yViolations(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(calendar.editAppointment.mock.calls[0]?.[1]).toMatchObject({
      date: DAY,
      notifyCustomer: true,
      services: [{ durationMinutes: 30, serviceId: "escova" }],
      startTime: "09:00",
    });
  });

  test("só a duração mudou: a cliente não precisa saber", async () => {
    calendar.editAppointment.mockResolvedValue(appointment());
    const user = userEvent.setup();
    const { dialog } = open();
    await user.click(
      within(dialog).getByRole("button", { name: /Aumentar|Mais 5/ }),
    );
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(calendar.editAppointment).toHaveBeenCalled());
    expect(calendar.editAppointment.mock.calls[0]?.[1]).toMatchObject({
      notifyCustomer: false,
    });
  });

  test("sem serviço nenhum não salva, e a lista para escolher outro já abre", async () => {
    const user = userEvent.setup();
    const { dialog } = open();
    await user.click(within(dialog).getByRole("button", { name: "Tirar Corte" }));
    expect(within(dialog).getByRole("button", { name: "Salvar" })).toBeDisabled();
    expect(
      await within(dialog).findByRole("group", { name: "Adicionar serviço" }),
    ).toBeVisible();
  });
});

test("editar bloqueio manda horário, título, motivo e tipo", async () => {
  calendar.moveBlockOccurrence.mockResolvedValue(block("12:00", "13:00"));
  const user = userEvent.setup();
  render(<OccurrenceActions block={block("12:00", "13:00")} timezone={TZ} />);
  await user.click(screen.getByRole("button", { name: "Editar bloqueio" }));
  const title = screen.getByLabelText("Título (opcional)");
  await user.clear(title);
  await user.type(title, "Dentista");
  await user.click(
    screen.getByRole("switch", { name: "É um compromisso pessoal" }),
  );
  await user.click(screen.getByRole("button", { name: "Salvar" }));

  await waitFor(() =>
    expect(calendar.moveBlockOccurrence).toHaveBeenCalledWith(
      "block-1",
      expect.objectContaining({
        kind: "PERSONAL",
        reason: "Todo dia",
        title: "Dentista",
      }),
    ),
  );
});
