// @vitest-environment jsdom
/**
 * Ajustes da Agenda pedidos em 2026-12-27 (D-236):
 *
 * 1. editar um agendamento: serviço, duração, dia e hora num ato só;
 * 2. o Dia é a grade das 24 horas, e tocar num horário leva dia e hora (D-240);
 * 3. o bloqueio que já existe é editado, e não só movido ou removido.
 * 4. o atendimento que já aconteceu também se edita, com o valor cobrado (D-257).
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BffHttpError } from "@/data/http/BffHttpClient";
import { AppointmentEditDialog } from "@/features/agenda/AppointmentEditDialog";
import { DayView } from "@/features/agenda/DayView";
import {
  type AgendaEntry,
  appointmentEntries,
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
          service("avaliar", "Avaliação", 15),
          { ...service("antigo", "Antigo", 30), active: false },
        ],
      }),
    },
    settings: { get: async () => ({ availability: null }) },
  }),
}));

function service(id: string, name: string, durationMinutes: number) {
  return {
    active: true,
    durationMinutes,
    id,
    name,
    price: id === "avaliar" ? null : 50,
    priceType: id === "avaliar" ? "ON_REQUEST" : "FIXED",
  };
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
    finalValue: null,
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

describe("a grade do Dia (D-240)", () => {
  const entries: AgendaEntry[] = [
    ...appointmentEntries([appointment()]),
    ...timeBlockEntries([block("12:00", "13:00")], TZ),
  ];

  function renderDay(props: Partial<Parameters<typeof DayView>[0]> = {}) {
    return render(
      <DayView
        availabilityRules={RULES}
        date={DAY}
        entries={entries}
        onSelectDay={() => undefined}
        {...props}
      />,
    );
  }

  test("o dia inteiro é tocável, antes, entre e depois dos atendimentos", async () => {
    const onCreateAt = vi.fn();
    const { container } = renderDay({ onCreateAt });
    expect(screen.getAllByRole("button", { name: /^Novo às/ })).toHaveLength(24);
    for (const time of ["06:00", "10:00", "22:00"]) {
      const slot = screen.getByRole("button", {
        name: new RegExp(`^Novo às ${time}`),
      });
      slot.focus();
      await userEvent.keyboard("{Enter}");
      expect(onCreateAt).toHaveBeenLastCalledWith(DAY, time);
    }
    await expectNoA11yViolations(container);
  });

  test("o toque cai no quarto de hora em que foi dado", () => {
    const onCreateAt = vi.fn();
    renderDay({ onCreateAt });
    const slot = screen.getByRole("button", { name: /^Novo às 14:00/ });
    vi.spyOn(slot, "getBoundingClientRect").mockReturnValue({
      height: 72,
      top: 100,
    } as DOMRect);
    fireEvent.click(slot, { clientY: 100 + 40, detail: 1 });
    expect(onCreateAt).toHaveBeenCalledWith(DAY, "14:30");
  });

  test("dia sem nada marcado também tem a grade", () => {
    renderDay({ entries: [], onCreateAt: vi.fn() });
    expect(screen.getAllByRole("button", { name: /^Novo às/ })).toHaveLength(24);
    expect(screen.getByText("toque num horário para agendar")).toBeVisible();
  });

  test("fora do expediente fica sombreado; horário extra abre a sombra", () => {
    const { unmount } = renderDay();
    expect(
      screen.getAllByTestId("day-off-hours").map((item) => [
        item.style.getPropertyValue("--start"),
        item.style.getPropertyValue("--span"),
      ]),
    ).toEqual([
      ["0", "9"],
      ["18", "6"],
    ]);
    unmount();
    renderDay({
      entries: [
        {
          date: DAY,
          endMinutes: 20 * 60,
          key: "extra",
          kind: "exception-extra",
          startMinutes: 18 * 60,
        },
      ],
    });
    expect(
      screen.getAllByTestId("day-off-hours")[1]?.style.getPropertyValue("--start"),
    ).toBe("20");
  });

  test("hoje, só daqui em diante; no passado, nenhum horário", () => {
    vi.setSystemTime(new Date(`${DAY}T14:07:00`));
    const { unmount } = renderDay({ onCreateAt: vi.fn() });
    const slots = screen.getAllByRole("button", { name: /^Novo às/ });
    expect(slots[0]).toHaveAccessibleName(/^Novo às 14:15/);
    expect(slots).toHaveLength(10);
    expect(screen.getByTestId("day-now")).toHaveTextContent("Agora, 14:07");
    unmount();
    vi.setSystemTime(new Date("2027-02-05T12:00:00"));
    renderDay({ onCreateAt: vi.fn() });
    expect(screen.queryByRole("button", { name: /^Novo às/ })).toBeNull();
  });

  test("quem se sobrepõe divide a largura", () => {
    renderDay({
      entries: appointmentEntries([
        appointment(),
        appointment({ endTime: "10:00", id: "appt-2", startTime: "09:20" }),
      ]),
    });
    expect(
      Array.from(document.querySelectorAll<HTMLElement>(".agenda-day-entries > li")).map(
        (item) => item.style.getPropertyValue("--lanes"),
      ),
    ).toEqual(["2", "2"]);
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

  // Desconto ou material a mais num atendimento só (D-269, 2026-12-30): antes, o
  // valor só podia mudar depois de o atendimento começar.
  describe("valor deste agendamento, antes de acontecer", () => {
    const field = (dialog: HTMLElement) =>
      within(dialog).getByLabelText("Valor deste agendamento");
    const sent = () => calendar.editAppointment.mock.calls[0]?.[1] as unknown;

    beforeEach(() => {
      calendar.editAppointment.mockResolvedValue(appointment());
    });

    test.each([
      ["desconto", "35", 35],
      ["material a mais", "72,50", 72.5],
      ["cortesia", "0", 0],
    ])("%s: vem o do serviço, e vale o que ela digitou", async (_name, typed, amount) => {
      const user = userEvent.setup();
      const { dialog } = open();
      expect(field(dialog)).toHaveValue("R$\u00a050,00");
      expect(within(dialog).getByText(/preço do serviço não muda/)).toBeVisible();
      await user.clear(field(dialog));
      await user.type(field(dialog), typed);
      await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(calendar.editAppointment).toHaveBeenCalled());
      // Valor não é assunto de aviso à cliente.
      expect(sent()).toMatchObject({ finalValue: amount, notifyCustomer: false });
    });

    test("mudar só a duração não grava valor nenhum", async () => {
      const user = userEvent.setup();
      const { dialog } = open();
      await user.click(within(dialog).getByRole("button", { name: /Aumentar|Mais 5/ }));
      await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(calendar.editAppointment).toHaveBeenCalled());
      expect(sent()).toMatchObject({ finalValue: undefined });
    });

    test("serviço sem preço fechado: campo vazio, e o mínimo não vira preço", async () => {
      const user = userEvent.setup();
      const { dialog } = open();
      await user.click(
        await within(dialog).findByRole("button", { name: "Adicionar serviço" }),
      );
      await user.click(within(dialog).getByRole("button", { name: "Avaliação" }));
      expect(field(dialog)).toHaveValue("");
      await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(calendar.editAppointment).toHaveBeenCalled());
      expect(sent()).toMatchObject({ finalValue: undefined });
    });
  });

  describe("o que já aconteceu (D-257)", () => {
    const done = (overrides: Record<string, unknown> = {}) =>
      appointment({ status: "COMPLETED", ...overrides });
    const value = (dialog: HTMLElement) =>
      within(dialog).getByLabelText("Valor cobrado");
    async function add(dialog: HTMLElement, name: string) {
      const user = userEvent.setup();
      await user.click(
        await within(dialog).findByRole("button", {
          name: "Adicionar serviço",
        }),
      );
      await user.click(within(dialog).getByRole("button", { name }));
      return user;
    }

    beforeEach(() => {
      vi.setSystemTime(new Date("2027-02-03T12:00:00-03:00"));
      calendar.editAppointment.mockResolvedValue(done());
    });

    test("serviço a mais no concluído: soma no valor, sem aviso e sem trocar o dia", async () => {
      const { dialog } = open(done());
      expect(value(dialog)).toHaveValue("R$\u00a050,00");
      const user = await add(dialog, "Escova");
      expect(value(dialog)).toHaveValue("R$\u00a0100,00");
      expect(within(dialog).queryByRole("checkbox")).toBeNull();
      expect(within(dialog).getByLabelText("Data")).toBeDisabled();
      await expectNoA11yViolations(dialog);
      await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(calendar.editAppointment).toHaveBeenCalled());
      // A soma dos preços já é o valor: nada a gravar por cima.
      expect(calendar.editAppointment.mock.calls[0]?.[1]).toMatchObject({
        finalValue: undefined,
        notifyCustomer: false,
        services: [{ serviceId: "corte" }, { serviceId: "escova" }],
      });
    });

    test("valor final já registrado também recebe o serviço que entrou", async () => {
      const { dialog } = open(done({ finalValue: 45 }));
      const user = await add(dialog, "Escova");
      expect(value(dialog)).toHaveValue("R$\u00a095,00");
      await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(calendar.editAppointment).toHaveBeenCalled());
      expect(calendar.editAppointment.mock.calls[0]?.[1]).toMatchObject({
        finalValue: 95,
      });
    });

    test("serviço sem preço fixo pede para conferir, e o que está na tela é gravado", async () => {
      const { dialog } = open(done());
      const user = await add(dialog, "Avaliação");
      expect(
        within(dialog).getByText(/Avaliação não tem preço fixo/),
      ).toBeVisible();
      await user.clear(value(dialog));
      await user.type(value(dialog), "80");
      await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(calendar.editAppointment).toHaveBeenCalled());
      expect(calendar.editAppointment.mock.calls[0]?.[1]).toMatchObject({
        finalValue: 80,
      });
    });

    test("em cima de outro atendimento avisa, e salva sem exigir observação", async () => {
      calendar.editAppointment
        .mockReset()
        .mockRejectedValueOnce(
          new BffHttpError({
            code: "SLOT_UNAVAILABLE",
            message: "taken",
            requestId: "req-1",
            status: 409,
          }),
        )
        .mockResolvedValue(done());
      const { dialog } = open(done());
      const user = await add(dialog, "Escova");
      await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
      const anyway = await within(dialog).findByRole("button", {
        name: "Encaixar mesmo assim",
      });
      await waitFor(() => expect(anyway).toBeEnabled());
      expect(
        within(dialog).getByLabelText("Observação (opcional)"),
      ).toHaveValue("");
      await user.click(anyway);
      await waitFor(() =>
        expect(calendar.editAppointment).toHaveBeenCalledTimes(2),
      );
      expect(calendar.editAppointment.mock.calls[1]?.[1]).toMatchObject({
        overlapOverride: true,
        overlapOverrideReason: undefined,
      });
    });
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
