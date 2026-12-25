// @vitest-environment jsdom
/**
 * Bloqueios da Agenda, revisão de 2026-12-25. Cada caso é um defeito visto na
 * tela com a conta de teste: a hora tocada na Semana virava hoje às 09:00, a
 * recusa vinha em inglês e sem dizer de quem era o horário, e remover apagava
 * no primeiro toque (na série, também o que vinha antes da data escolhida).
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import BlockTimePage from "@/app/(platform)/agenda/bloquear/page";
import { type Appointment, BffHttpError, type TimeBlock } from "@/data";
import { AvailabilityExceptions } from "@/features/agenda/AvailabilityExceptions";
import { BlockForm } from "@/features/agenda/BlockForm";
import { BlockSeriesForm } from "@/features/agenda/BlockSeriesForm";
import { OccurrenceActions } from "@/features/agenda/OccurrenceActions";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";
import { forget } from "@/shared/runtime/sessionMemory";

import { expectNoA11yViolations } from "./support/a11y";

vi.mock("next/navigation", () => ({
  usePathname: () => "/agenda/bloquear",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const calendar = {
  createBlockSeries: vi.fn(),
  createExtraAvailability: vi.fn(),
  createTimeBlock: vi.fn(),
  createUnavailability: vi.fn(),
  getCalendar: vi.fn(),
  listAppointments: vi.fn(),
  listAvailabilityExceptions: vi.fn(),
  listTimeBlocks: vi.fn(),
  moveBlockOccurrence: vi.fn(),
  removeBlockOccurrence: vi.fn(),
  removeBlockSeries: vi.fn(),
};

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({ calendar }),
}));

const TZ = "America/Sao_Paulo";

/** Como chega do BFF: o código de origem fica dentro do embrulho. */
function refusal(code: string, status = 409, details: unknown = {}) {
  return new BffHttpError({
    code: "UPSTREAM_ERROR",
    details: { upstreamCode: code, upstreamDetails: details },
    message: "Os dados mudaram enquanto você estava aqui.",
    requestId: "req-1",
    status,
  });
}

function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    bufferAfterMinutes: 0,
    bufferBeforeMinutes: 0,
    comments: null,
    customer: { id: "c1", name: "Larissa Mendes", phone: null },
    customerId: "c1",
    date: "2027-01-13",
    durationMinutes: 90,
    endTime: "18:00",
    id: "apt-1",
    services: [
      {
        durationMinutes: 90,
        name: "Pé e mão",
        price: 80,
        priceType: "FIXED",
        serviceId: "s1",
      },
    ],
    source: "AI",
    startTime: "16:30",
    status: "CONFIRMED",
    title: null,
    totalPrice: 80,
    totalPriceType: "FIXED",
    ...overrides,
  } as Appointment;
}

function block(overrides: Partial<TimeBlock> = {}): TimeBlock {
  return {
    endAt: "2027-01-28T21:30:00.000Z",
    id: "block-28",
    kind: "BLOCK",
    reason: null,
    seriesId: "series-1",
    startAt: "2027-01-28T21:00:00.000Z",
    title: "Almoço",
    ...overrides,
  };
}

function withShell(node: React.ReactNode) {
  return render(<ShellConfigProvider>{node}</ShellConfigProvider>);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T12:00:00-03:00"));
  for (const mock of Object.values(calendar)) mock.mockReset();
  calendar.getCalendar.mockResolvedValue({
    capabilities: {
      createAppointments: true,
      manageAvailability: true,
      manageCustomers: true,
      manageServices: true,
      migrate: false,
    },
    integration: null,
    source: "AVENLY",
    timezone: TZ,
  });
  calendar.listAppointments.mockResolvedValue([]);
  calendar.listTimeBlocks.mockResolvedValue([]);
  calendar.listAvailabilityExceptions.mockResolvedValue([]);
  forget();
});

afterEach(() => vi.useRealTimers());

describe("Bloquear horário", () => {
  test("a hora tocada na Semana chega pela página, mesmo com a janela ainda na URL da Agenda", async () => {
    window.history.pushState({}, "", "/agenda?dia=2027-01-05");
    const page = BlockTimePage({
      searchParams: Promise.resolve({ date: "2027-01-05", time: "13:00" }),
    });
    withShell(
      await (page.type as (props: unknown) => Promise<React.ReactElement>)(
        page.props,
      ),
    );

    expect(await screen.findByLabelText("Data")).toHaveValue("05/01/2027");
    expect(screen.getByLabelText("Início")).toHaveValue("13:00");
    expect(screen.getByLabelText("Fim")).toHaveValue("14:00");
    // Fechar volta ao dia de onde a pessoa veio.
    expect(
      screen.getByRole("link", { name: "Fechar bloqueio" }),
    ).toHaveAttribute("href", "/agenda?dia=2027-01-05");
  });

  test("sobre um atendimento, diz de quem é, o que é e a que horas", async () => {
    calendar.createTimeBlock.mockRejectedValue(
      refusal("TIME_BLOCK_APPOINTMENT_CONFLICT"),
    );
    calendar.listAppointments.mockResolvedValue([
      appointment(),
      appointment({
        customer: { id: "c2", name: "Outra Hora", phone: null },
        endTime: "11:00",
        id: "apt-2",
        startTime: "10:00",
      }),
    ]);
    const user = userEvent.setup();
    const { container } = withShell(
      <BlockForm start={{ date: "2027-01-13", time: "17:00" }} />,
    );
    await user.click(
      await screen.findByRole("button", { name: "Confirmar bloqueio" }),
    );

    const conflict = await screen.findByRole("alert");
    expect(conflict).toHaveTextContent("Já tem atendimento neste horário");
    expect(conflict).toHaveTextContent("16:30–18:00");
    expect(conflict).toHaveTextContent("Larissa Mendes · Pé e mão");
    expect(conflict).toHaveTextContent("Escolha outro horário");
    expect(conflict).not.toHaveTextContent("Outra Hora");
    await expectNoA11yViolations(container);
  });

  test("criado, volta para o dia bloqueado e não para hoje", async () => {
    calendar.createTimeBlock.mockResolvedValue(
      block({
        endAt: "2027-01-13T20:00:00.000Z",
        seriesId: null,
        startAt: "2027-01-13T19:00:00.000Z",
      }),
    );
    const user = userEvent.setup();
    withShell(<BlockForm start={{ date: "2027-01-13", time: "16:00" }} />);
    await user.click(
      await screen.findByRole("button", { name: "Confirmar bloqueio" }),
    );

    expect(
      await screen.findByRole("link", { name: "Voltar à agenda" }),
    ).toHaveAttribute("href", "/agenda?dia=2027-01-13");
  });

  test("data que já passou é recusada no campo, sem enviar", async () => {
    const user = userEvent.setup();
    withShell(<BlockForm start={{ date: "2020-01-10", time: "15:00" }} />);
    await user.click(
      await screen.findByRole("button", { name: "Confirmar bloqueio" }),
    );

    expect(
      await screen.findByText("Escolha hoje ou uma data à frente."),
    ).toBeVisible();
    expect(calendar.createTimeBlock).not.toHaveBeenCalled();
  });

  test("dia que já está fechado é dito em português, e não grava outro", async () => {
    calendar.createUnavailability.mockRejectedValue(
      refusal("AVAILABILITY_EXCEPTION_DUPLICATE", 409, { available: false }),
    );
    const user = userEvent.setup();
    withShell(<BlockForm start={{ date: "2027-02-10", type: "CLOSED" }} />);
    await user.click(
      await screen.findByRole("button", { name: "Confirmar fechamento" }),
    );

    expect(await screen.findByText("Este dia já está fechado.")).toBeVisible();
  });
});

describe("Repetir em dias fixos", () => {
  test("começa com a data, o horário, o título e o tipo já preenchidos", async () => {
    const user = userEvent.setup();
    const { unmount } = withShell(
      <BlockForm
        start={{ date: "2027-01-12", time: "12:00", type: "PERSONAL" }}
      />,
    );
    // A tela leva o foco ao título do formulário ao abrir; só depois dá para digitar.
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Quando?" })).toHaveFocus(),
    );
    await user.type(screen.getByLabelText("Título (opcional)"), "Yoga");
    const link = screen.getByRole("link", { name: "Repetir em dias fixos" });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    unmount();

    withShell(<BlockSeriesForm />);
    expect(await screen.findByLabelText("Início")).toHaveValue("12:00");
    expect(screen.getByLabelText("Fim")).toHaveValue("13:00");
    expect(screen.getByLabelText("Título (opcional)")).toHaveValue("Yoga");
    expect(screen.getByLabelText("Início da série")).toHaveValue("12/01/2027");
    expect(
      screen.getByRole("radio", { name: "Compromisso pessoal" }),
    ).toBeChecked();
    // 12/01/2027 é terça.
    expect(screen.getByRole("checkbox", { name: "Ter" })).toBeChecked();
  });

  test.each([
    ["BLOCK_SERIES_EMPTY", {}, /Nenhum dos dias escolhidos cai entre/],
    ["BLOCK_SERIES_TOO_LONG", { cap: 104 }, /no máximo 104 datas/],
  ])("%s é explicada em português", async (code, details, text) => {
    calendar.createBlockSeries.mockRejectedValue(refusal(code, 400, details));
    const user = userEvent.setup();
    withShell(<BlockSeriesForm />);
    await user.click(await screen.findByRole("checkbox", { name: "Seg" }));
    await user.click(screen.getByRole("button", { name: "Criar série" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(text);
  });

  test("o término que já vem na tela fica depois do início", async () => {
    withShell(<BlockSeriesForm />);
    expect(await screen.findByLabelText("Início da série")).toHaveValue(
      "25/12/2026",
    );
    expect(screen.getByLabelText("Data final da série")).toHaveValue(
      "25/03/2027",
    );
  });

  test("o conflito diz qual cliente e a que horas, com o plural certo", async () => {
    calendar.createBlockSeries.mockRejectedValue(
      refusal("BLOCK_SERIES_APPOINTMENT_CONFLICT", 409, {
        conflicts: [{ appointmentId: "apt-1", date: "2027-01-13" }],
      }),
    );
    calendar.listAppointments.mockResolvedValue([appointment()]);
    const user = userEvent.setup();
    withShell(<BlockSeriesForm />);
    await user.click(await screen.findByRole("checkbox", { name: "Qua" }));
    await user.click(screen.getByRole("button", { name: "Criar série" }));

    expect(
      await screen.findByText("1 data já tem atendimento marcado"),
    ).toBeVisible();
    expect(
      await screen.findByText("16:30–18:00 · Larissa Mendes · Pé e mão"),
    ).toBeVisible();
  });
});

describe("Ações de um bloqueio que já existe", () => {
  test("remover a série daqui em diante diz quantas datas saem e envia a data escolhida", async () => {
    calendar.listTimeBlocks.mockResolvedValue([
      block(),
      block({ id: "block-29" }),
      block({ id: "outro", seriesId: "series-2" }),
    ]);
    calendar.removeBlockSeries.mockResolvedValue({ deleted: true });
    const user = userEvent.setup();
    const { container } = render(
      <OccurrenceActions block={block()} timezone={TZ} />,
    );
    await user.click(
      screen.getByRole("button", { name: "Remover a série a partir daqui" }),
    );

    const question = await screen.findByRole("region", {
      name: "Remover “Almoço”?",
    });
    const confirm = await within(question).findByRole("button", {
      name: "Remover 2 datas",
    });
    expect(question).toHaveTextContent(
      "Saem 2 datas, de 28 de janeiro de 2027 em diante. O que vem antes continua na agenda.",
    );
    expect(within(question).getByRole("heading")).toHaveFocus();
    expect(calendar.listTimeBlocks.mock.calls[0]?.[0]).toMatchObject({
      startDate: "2027-01-28",
    });
    await expectNoA11yViolations(container);

    expect(calendar.removeBlockSeries).not.toHaveBeenCalled();
    await user.click(confirm);
    await waitFor(() =>
      expect(calendar.removeBlockSeries).toHaveBeenCalledWith(
        "series-1",
        "2027-01-28",
      ),
    );
  });

  test("voltar da pergunta não remove nada", async () => {
    const user = userEvent.setup();
    render(
      <OccurrenceActions block={block({ seriesId: null })} timezone={TZ} />,
    );
    await user.click(
      screen.getByRole("button", { name: "Remover esta ocorrência" }),
    );
    expect(
      screen.getByText(/Quinta, 28 de janeiro, das 18:00 às 18:30/),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Voltar" }));

    expect(calendar.removeBlockOccurrence).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Mover esta ocorrência" }),
    ).toBeVisible();
  });

  test("mover para cima de um atendimento diz de quem é", async () => {
    calendar.moveBlockOccurrence.mockRejectedValue(
      refusal("TIME_BLOCK_APPOINTMENT_CONFLICT"),
    );
    calendar.listAppointments.mockResolvedValue([
      appointment({ date: "2027-01-28", endTime: "19:00", startTime: "17:30" }),
    ]);
    const user = userEvent.setup();
    render(<OccurrenceActions block={block()} timezone={TZ} />);
    await user.click(
      screen.getByRole("button", { name: "Mover esta ocorrência" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar novo horário" }),
    );

    const conflict = await screen.findByRole("alert");
    expect(conflict).toHaveTextContent("17:30–19:00");
    expect(conflict).toHaveTextContent("Larissa Mendes");
  });
});

describe("Horário extra", () => {
  test("lista também o dia fechado para daqui a mais de 90 dias", async () => {
    calendar.listAvailabilityExceptions.mockResolvedValue([
      {
        available: false,
        date: "2027-04-15",
        decidedBy: null,
        decidedReason: null,
        endTime: null,
        id: "exc-1",
        reason: "Viagem",
        startTime: null,
      },
    ]);
    withShell(<AvailabilityExceptions />);

    expect(await screen.findByText("15 de abril de 2027")).toBeVisible();
    const [range] = calendar.listAvailabilityExceptions.mock.calls[0] as [
      { endDate: string; startDate: string },
    ];
    expect(range.startDate).toBe("2026-12-25");
    expect(range.endDate >= "2027-12-25").toBe(true);
  });

  test("repetir um horário já liberado é explicado, e data passada não é enviada", async () => {
    calendar.createExtraAvailability.mockRejectedValue(
      refusal("AVAILABILITY_EXCEPTION_DUPLICATE", 409, { available: true }),
    );
    const user = userEvent.setup();
    withShell(<AvailabilityExceptions />);
    const submit = await screen.findByRole("button", {
      name: "Liberar horário extra",
    });
    await user.click(submit);
    expect(
      await screen.findByText(
        "Este horário extra já está liberado nesta data.",
      ),
    ).toBeVisible();

    const date = screen.getByLabelText("Data");
    await user.clear(date);
    await user.type(date, "01022020");
    await user.click(submit);
    expect(
      await screen.findByText("Escolha hoje ou uma data à frente."),
    ).toBeVisible();
    expect(calendar.createExtraAvailability).toHaveBeenCalledTimes(1);
  });
});
