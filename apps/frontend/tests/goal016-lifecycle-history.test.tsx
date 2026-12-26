// @vitest-environment jsdom
/**
 * Goal016 (WU-08): ciclo de vida e histórico por evento.
 *
 * O que precisa ficar provado: concluir, marcar falta com nota, confirmar
 * presença e registrar valor final são eixos distintos — nenhum é inferido
 * dos outros —, a conclusão automática (`completionOrigin: "AUTO"`) aparece
 * como automática e nunca como ação da profissional, o histórico é
 * cronológico com desempate por `sequence` quando `occurredAt` empata, e cada
 * evento mostra tipo, origem, ator e motivo, com a origem `AI` lida como IA.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  type Appointment,
  type AppointmentEvent,
  type AppointmentLifecycle,
  type CalendarState,
} from "@/data";
import { AppointmentDetail } from "@/features/agenda/AppointmentDetail";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";

import { expectNoA11yViolations } from "./support/a11y";

const completeAppointment = vi.fn();
const confirmAppointmentPresence = vi.fn();
const getAppointment = vi.fn();
const getCalendar = vi.fn();
const listAppointmentEvents = vi.fn();
const listAppointmentNotifications = vi.fn();
const markAppointmentNoShow = vi.fn();
const setAppointmentFinalValue = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    calendar: {
      completeAppointment,
      confirmAppointmentPresence,
      getAppointment,
      getCalendar,
      listAppointmentEvents,
      listAppointmentNotifications,
      markAppointmentNoShow,
      setAppointmentFinalValue,
    },
  }),
  useProductRuntime: () => ({
    session: {
      tenant: { id: "t1", name: "Studio Teste" },
      user: { email: "dono@teste.com", id: "user-dono", name: "Dono do negócio" },
    },
  }),
}));

function calendarFixture(overrides: Partial<CalendarState> = {}): CalendarState {
  return {
    capabilities: {
      createAppointments: true,
      manageAvailability: true,
      manageCustomers: true,
      manageServices: true,
      migrate: false,
    },
    integration: null,
    source: "AVENLY",
    timezone: "America/Sao_Paulo",
    ...overrides,
  };
}

function appointmentFixture(overrides: Partial<Appointment> = {}): Appointment {
  return {
    bufferAfterMinutes: 0,
    bufferBeforeMinutes: 0,
    comments: null,
    completedAt: null,
    completionOrigin: null,
    customer: { id: "c1", name: "Ana Paula", phone: "+5511999990000" },
    customerId: "c1",
    date: "2026-09-14",
    durationMinutes: 60,
    endTime: "11:00",
    finalValue: null,
    id: "apt-1",
    noShowAt: null,
    noShowNote: null,
    presenceConfirmedAt: null,
    seriesId: null,
    services: [
      {
        durationMinutes: 60,
        name: "Corte feminino",
        price: 90,
        priceType: "FIXED",
        serviceId: "s1",
      },
    ],
    source: "USER",
    startTime: "10:00",
    status: "CONFIRMED",
    title: null,
    totalPrice: 90,
    totalPriceType: "FIXED",
    ...overrides,
  };
}

function lifecycleFixture(
  overrides: Partial<AppointmentLifecycle> = {},
): AppointmentLifecycle {
  return {
    completedAt: null,
    completedBy: null,
    completionOrigin: null,
    finalValue: null,
    finalValueSetAt: null,
    finalValueSetBy: null,
    id: "apt-1",
    noShowAt: null,
    noShowNote: null,
    presenceConfirmedAt: null,
    status: "CONFIRMED",
    ...overrides,
  };
}

function eventFixture(overrides: Partial<AppointmentEvent> = {}): AppointmentEvent {
  return {
    actor: null,
    after: null,
    before: null,
    id: "evt-1",
    occurredAt: "2026-09-14T13:00:00.000Z",
    reason: null,
    sequence: "1",
    source: "USER",
    type: "CREATED",
    ...overrides,
  };
}

beforeEach(() => {
  for (const spy of [
    completeAppointment,
    confirmAppointmentPresence,
    getAppointment,
    getCalendar,
    listAppointmentEvents,
    listAppointmentNotifications,
    markAppointmentNoShow,
    setAppointmentFinalValue,
  ]) {
    spy.mockReset();
  }
  getCalendar.mockResolvedValue(calendarFixture());
  listAppointmentEvents.mockResolvedValue([eventFixture()]);
  listAppointmentNotifications.mockResolvedValue([]);
});

function renderDetail() {
  return render(
    <ShellConfigProvider>
      <AppointmentDetail appointmentId="apt-1" />
    </ShellConfigProvider>,
  );
}

/** No detalhe do quadro A5 o ciclo do atendimento vive no menu "•••" da barra
 * (D-110 (c)): cada ação é um item do menu, e o estado é o selo ao lado do
 * horário. */
async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: "Mais ações do agendamento" }),
  );
}

async function chooseMenuItem(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await openMenu(user);
  await user.click(await screen.findByRole("menuitem", { name }));
}

describe("eixos distintos do ciclo de vida", () => {
  test("concluir chama a rota de conclusão e mostra o novo estado", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    completeAppointment.mockResolvedValue(
      lifecycleFixture({ completedAt: "2026-09-14T14:00:00.000Z", completionOrigin: "MANUAL", status: "COMPLETED" }),
    );
    renderDetail();
    const user = userEvent.setup();

    await chooseMenuItem(user, "Concluir atendimento");

    await waitFor(() => expect(completeAppointment).toHaveBeenCalledWith("apt-1"));
    expect(await screen.findByText("Concluído")).toBeVisible();
    // Concluir não registra o valor final, que continua no menu. Confirmar
    // presença é de quem ainda vem: depois de concluído ela não aparece mais
    // (revisão de 2026-12-25).
    await openMenu(user);
    expect(
      screen.queryByRole("menuitem", { name: "Confirmar presença" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Registrar valor final" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("menuitem", { name: "Concluir atendimento" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Valor final")).not.toBeInTheDocument();
  });

  test("conclusão automática aparece como automática, não como ação da profissional", async () => {
    getAppointment.mockResolvedValue(
      appointmentFixture({
        completedAt: "2026-09-14T12:00:00.000Z",
        completionOrigin: "AUTO",
        status: "COMPLETED",
      }),
    );
    renderDetail();

    expect(await screen.findByText("Concluído automaticamente")).toBeVisible();
    expect(screen.queryByText("Concluído")).not.toBeInTheDocument();
  });

  test("marcar falta pede nota opcional e envia só o que foi preenchido", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    markAppointmentNoShow.mockResolvedValue(
      lifecycleFixture({ noShowAt: "2026-09-14T14:00:00.000Z", noShowNote: "Cliente avisou depois", status: "NO_SHOW" }),
    );
    renderDetail();
    const user = userEvent.setup();

    await chooseMenuItem(user, "Não compareceu");
    await user.type(
      screen.getByLabelText("Observação da falta (opcional)"),
      "Cliente avisou depois",
    );
    await user.click(screen.getByRole("button", { name: "Confirmar falta" }));

    await waitFor(() =>
      expect(markAppointmentNoShow).toHaveBeenCalledWith("apt-1", {
        note: "Cliente avisou depois",
      }),
    );
    expect(await screen.findByText("Não compareceu")).toBeVisible();
  });

  test("confirmar presença é uma ação própria, separada da conclusão", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    confirmAppointmentPresence.mockResolvedValue(
      lifecycleFixture({ presenceConfirmedAt: "2026-09-14T09:55:00.000Z" }),
    );
    renderDetail();
    const user = userEvent.setup();

    await chooseMenuItem(user, "Confirmar presença");

    await waitFor(() =>
      expect(confirmAppointmentPresence).toHaveBeenCalledWith("apt-1"),
    );
    // O estado do atendimento continua confirmado: presença não conclui.
    expect(await screen.findByText("Confirmado")).toBeVisible();
    expect(screen.queryByText("Concluído")).not.toBeInTheDocument();
    await openMenu(user);
    expect(
      screen.queryByRole("menuitem", { name: "Confirmar presença" }),
    ).not.toBeInTheDocument();
  });

  test("valor final é separado do acordo comercial e nunca herda o preço previsto", async () => {
    getAppointment.mockResolvedValue(
      appointmentFixture({ status: "COMPLETED", completedAt: "2026-09-14T11:05:00.000Z" }),
    );
    setAppointmentFinalValue.mockResolvedValue(
      lifecycleFixture({
        finalValue: 120,
        finalValueSetAt: "2026-09-14T14:00:00.000Z",
        status: "COMPLETED",
      }),
    );
    renderDetail();
    const user = userEvent.setup();

    await chooseMenuItem(user, "Registrar valor final");
    await user.type(
      screen.getByLabelText("Valor efetivamente cobrado (R$)"),
      "120",
    );
    await user.click(screen.getByRole("button", { name: "Salvar valor final" }));

    await waitFor(() =>
      expect(setAppointmentFinalValue).toHaveBeenCalledWith("apt-1", {
        amount: 120,
      }),
    );
    expect(await screen.findByText("R$ 120,00")).toBeVisible();
    // O preço previsto do acordo (R$ 90) continua exibido à parte, no total.
    expect(screen.getAllByText("1 h · R$ 90").length).toBeGreaterThan(0);
    expect(screen.getByText("Valor final")).toBeVisible();
  });

  // Revisão de 2026-12-25: "1.200" era lido como decimal e gravava R$ 1,20,
  // que entrava assim no faturado; "1.200,50" era recusado.
  test.each([
    ["1.200", 1200, "R$ 1.200,00"],
    ["1.200,50", 1200.5, "R$ 1.200,50"],
    ["1200,5", 1200.5, "R$ 1.200,50"],
    ["1200.50", 1200.5, "R$ 1.200,50"],
    ["R$ 50", 50, "R$ 50,00"],
  ])("valor final digitado como %s", async (typed, amount, shown) => {
    getAppointment.mockResolvedValue(
      appointmentFixture({ status: "COMPLETED", completedAt: "2026-09-14T11:05:00.000Z" }),
    );
    setAppointmentFinalValue.mockResolvedValue(
      lifecycleFixture({ finalValue: amount, status: "COMPLETED" }),
    );
    renderDetail();
    const user = userEvent.setup();
    await chooseMenuItem(user, "Registrar valor final");
    await user.type(
      screen.getByLabelText("Valor efetivamente cobrado (R$)"),
      typed,
    );
    // O valor lido aparece antes de salvar.
    const hint = screen.getByText(`Vai ser registrado: ${shown}`);
    expect(hint).toBeVisible();
    // Reteste de 2026-12-26: fora do `field`, a dica ficava sob o anel de foco.
    expect(hint.closest(".field")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Salvar valor final" }));
    await waitFor(() =>
      expect(setAppointmentFinalValue).toHaveBeenCalledWith("apt-1", { amount }),
    );
  });
});

describe("histórico cronológico com desempate por sequence", () => {
  test("occurredAt empatado é desempatado por sequence, não pela ordem de chegada", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    listAppointmentEvents.mockResolvedValue([
      eventFixture({
        actor: null,
        id: "evt-2",
        occurredAt: "2026-09-14T13:00:00.000Z",
        sequence: "20",
        type: "PRESENCE_CONFIRMED",
      }),
      eventFixture({
        actor: "cus-ana",
        id: "evt-1",
        occurredAt: "2026-09-14T13:00:00.000Z",
        sequence: "9",
        type: "CREATED",
      }),
    ]);
    renderDetail();

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    // sequence "9" vem antes de "20" mesmo com occurredAt igual — se o
    // desempate fosse por string, "20" venceria "9" na ordem errada.
    expect(within(items[0]).getByText(/Criado/)).toBeVisible();
    expect(within(items[1]).getByText(/Presença confirmada/)).toBeVisible();
  });

  test("a reserva de 5 minutos não vira linha, e o valor final diz de quanto para quanto (revisão de 2026-12-25)", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    listAppointmentEvents.mockResolvedValue([
      eventFixture({ id: "evt-1", sequence: "1", type: "CREATED" }),
      eventFixture({ id: "evt-2", sequence: "2", type: "HOLD_CONSUMED" }),
      eventFixture({
        after: { finalValue: 80 },
        before: { finalValue: null },
        id: "evt-3",
        sequence: "3",
        type: "FINAL_VALUE_SET",
      }),
      eventFixture({
        after: { finalValue: 95.5 },
        before: { finalValue: 80 },
        id: "evt-4",
        sequence: "4",
        type: "FINAL_VALUE_SET",
      }),
    ]);
    renderDetail();

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(screen.queryByText(/Reserva consumida/)).not.toBeInTheDocument();
    expect(items[1]).toHaveTextContent(/R\$\s80,00/);
    expect(items[2]).toHaveTextContent(/R\$\s80,00 → R\$\s95,50/);
  });

  test("cada evento mostra tipo, origem e motivo, com origem AI lida como IA; ator sem correspondência na sessão não aparece (Goal069 AG-07)", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    listAppointmentEvents.mockResolvedValue([
      eventFixture({
        actor: "cus-ana",
        id: "evt-ai",
        occurredAt: "2026-09-14T13:00:00.000Z",
        reason: "Cliente pediu pelo WhatsApp",
        sequence: "1",
        source: "AI",
        type: "RESCHEDULED",
      }),
    ]);
    renderDetail();

    const item = await screen.findByRole("listitem");
    expect(within(item).getByText(/Remarcado/)).toBeVisible();
    expect(within(item).getByText("IA")).toBeVisible();
    // "cus-ana" não é o user.id da sessão: nenhum identificador interno vaza.
    expect(within(item).queryByText(/cus-ana/)).not.toBeInTheDocument();
    expect(
      within(item).getByText("Motivo: Cliente pediu pelo WhatsApp"),
    ).toBeVisible();
  });

  test("ator igual ao user.id da sessão mostra o nome da pessoa (Goal069 AG-07)", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    listAppointmentEvents.mockResolvedValue([
      eventFixture({
        actor: "user-dono",
        id: "evt-user",
        occurredAt: "2026-09-14T13:00:00.000Z",
        sequence: "1",
        source: "USER",
        type: "CREATED",
      }),
    ]);
    renderDetail();

    const item = await screen.findByRole("listitem");
    expect(within(item).getByText("Dono do negócio")).toBeVisible();
  });

  test("histórico vazio não trava a tela", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    listAppointmentEvents.mockResolvedValue([]);
    renderDetail();

    expect(
      await screen.findByText("Nenhum evento registrado ainda."),
    ).toBeVisible();
  });
});

describe("acessibilidade", () => {
  test("o detalhe com ciclo de vida e histórico passa no axe", async () => {
    getAppointment.mockResolvedValue(appointmentFixture());
    const { container } = renderDetail();
    await screen.findByRole("button", { name: "Mais ações do agendamento" });
    await screen.findByRole("listitem");
    await expectNoA11yViolations(container);
  });
});
