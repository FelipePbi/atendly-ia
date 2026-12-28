// @vitest-environment jsdom
/**
 * Cobranças (D-244, pedido de 2026-12-27): quem ficou devendo, os filtros, a
 * baixa, a mensagem em lote e os lembretes no Início e no Novo agendamento.
 */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BffHttpError, type Charge } from "@/data";
import {
  dueLabel,
  dueState,
  fillMessage,
  MESSAGE_TEMPLATE,
} from "@/features/charges/chargeFormat";
import { ChargesScreen } from "@/features/charges/ChargesScreen";
import {
  AppointmentCharge,
  CustomerChargeNotice,
  DueCharges,
} from "@/features/charges/CustomerCharges";
import { forget } from "@/shared/runtime/sessionMemory";

import { expectNoA11yViolations } from "./support/a11y";

const list = vi.fn();
const create = vi.fn();
const update = vi.fn();
const pay = vi.fn();
const cancel = vi.fn();
const message = vi.fn<(id: string, text: string) => Promise<unknown>>();

vi.mock("@/shared/layout/ShellConfig", () => ({ useShellConfig: () => undefined }));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    charges: { cancel, create, list, message, pay, update },
  }),
}));

// Quarta-feira; a semana do app termina no domingo, 03/01.
const TODAY = "2026-12-30";

function charge(id: string, extra: Partial<Charge> = {}): Charge {
  return {
    amount: 80,
    appointmentDate: "2026-12-21",
    appointmentId: `apt-${id}`,
    createdAt: "2026-12-21T12:00:00.000Z",
    customerId: `c-${id}`,
    customerName: `Cliente ${id}`,
    customerPhone: "11999990000",
    dueDate: null,
    id,
    lastRemindedAt: null,
    note: null,
    paidAmount: 0,
    remaining: 80,
    remindCount: 0,
    services: ["Manicure"],
    settledAt: null,
    status: "OPEN",
    ...extra,
  };
}

const ITEMS = [
  charge("ana", { customerName: "Ana Paula", dueDate: "2026-12-27" }),
  charge("bia", {
    amount: 100,
    customerName: "Bia Castro",
    dueDate: TODAY,
    paidAmount: 40,
    remaining: 60,
  }),
  charge("caio", { customerName: "Caio Nunes", dueDate: "2027-01-02" }),
  charge("duda", { customerName: "Duda Lima", customerPhone: null }),
];

const answer = (items: Charge[]) => ({ items, today: TODAY, total: items.length });
const names = () =>
  screen
    .queryAllByRole("listitem")
    .map((item) => item.querySelector("strong")?.textContent);

beforeEach(() => {
  forget("charges:open");
  forget("charges:paid");
  for (const mock of [cancel, create, list, message, pay, update]) mock.mockReset();
  list.mockImplementation(async (query: { status?: string }) =>
    answer(query.status === "paid" ? [] : ITEMS),
  );
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("textos", () => {
  test.each([
    [null, "none", "Sem prazo"],
    ["2026-12-27", "overdue", "Atrasada há 3 dias"],
    ["2026-12-29", "overdue", "Venceu ontem"],
    [TODAY, "today", "Vence hoje"],
    ["2026-12-31", "week", "Vence amanhã"],
    ["2027-01-03", "week", "Vence dom, 03/01"],
    ["2027-01-04", "later", "Vence seg, 04/01"],
  ] as const)("prazo %s é %s: %s", (date, state, label) => {
    expect(dueState(date, TODAY)).toBe(state);
    expect(dueLabel(date, TODAY)).toBe(label);
  });

  test("a mensagem usa o que falta, e não sobra campo nem vírgula sem nome", () => {
    expect(fillMessage(MESSAGE_TEMPLATE, ITEMS[1])).toBe(
      "Oi, Bia! Tudo bem? Passando pra lembrar do valor de R$ 60,00 do dia 21/12 (Manicure). Quando puder acertar, me avisa por aqui.",
    );
    const bare = charge("x", {
      appointmentDate: null,
      customerName: null,
      services: [],
    });
    expect(fillMessage(MESSAGE_TEMPLATE, bare)).toBe(
      "Oi! Tudo bem? Passando pra lembrar do valor de R$ 80,00 que ficou em aberto. Quando puder acertar, me avisa por aqui.",
    );
  });
});

describe("a tela", () => {
  test("soma o que falta, separa o atraso e filtra por prazo e por nome", async () => {
    const user = userEvent.setup();
    const { container } = render(<ChargesScreen />);
    const total = await screen.findByRole("region", { name: "Total em aberto" });
    expect(total).toHaveTextContent("R$ 300,00");
    expect(total).toHaveTextContent("4 clientes");
    expect(total).toHaveTextContent("R$ 80,00 em atraso");
    await expectNoA11yViolations(container);

    const view = (name: RegExp) =>
      user.click(
        within(screen.getByRole("group", { name: "Mostrar" })).getByRole("button", {
          name,
        }),
      );
    await view(/^Atrasadas/);
    expect(names()).toEqual(["Ana Paula"]);
    await view(/^Hoje/);
    expect(names()).toEqual(["Bia Castro"]);
    // "Esta semana" conta hoje.
    await view(/^Esta semana/);
    expect(names()).toEqual(["Bia Castro", "Caio Nunes"]);
    await view(/^Todas/);
    await user.type(screen.getByRole("searchbox"), "duda");
    expect(names()).toEqual(["Duda Lima"]);
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(names()).toHaveLength(4);
  });

  test("vinda do perfil, mostra só aquela cliente", async () => {
    window.history.replaceState(null, "", "/cobrancas?cliente=c-caio");
    render(<ChargesScreen />);
    await waitFor(() => expect(names()).toEqual(["Caio Nunes"]));
  });

  test("Recebi já vem com o que falta; uma parte continua devendo", async () => {
    const user = userEvent.setup();
    pay.mockResolvedValue(
      charge("bia", {
        amount: 100,
        customerName: "Bia Castro",
        paidAmount: 60,
        remaining: 40,
      }),
    );
    render(<ChargesScreen />);
    await user.click(
      await screen.findByRole("button", { name: "Recebi de Bia Castro" }),
    );
    const dialog = screen.getByRole("dialog");
    const amount = within(dialog).getByRole("textbox");
    expect(amount).toHaveDisplayValue(/^R\$\s60,00$/u);
    await user.clear(amount);
    await user.type(amount, "90");
    expect(within(dialog).getByRole("button", { name: "Confirmar" })).toBeDisabled();
    await user.clear(amount);
    await user.type(amount, "20");
    expect(dialog).toHaveTextContent("Continua devendo R$ 40,00");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    expect(pay).toHaveBeenCalledWith("bia", 20);
    expect(await screen.findByText("Anotado. Falta R$ 40,00.")).toBeVisible();
  });

  test("a mensagem em lote troca os dados de cada uma e diz o que não saiu", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    message.mockImplementation(async (id: string) => ({
      charge: ITEMS.find((item) => item.id === id),
      conversationId: "conv",
      outcome: id === "ana" ? "SENT" : "HELD",
    }));
    try {
      render(<ChargesScreen />);
      for (const name of ["Ana Paula", "Bia Castro", "Duda Lima"])
        await user.click(
          await screen.findByRole("checkbox", { name: `Selecionar ${name}` }),
        );
      expect(screen.getByRole("region", { name: "Selecionadas" })).toHaveTextContent(
        "R$ 220,00",
      );
      await user.click(screen.getByRole("button", { name: "Enviar lembrete" }));
      const dialog = screen.getByRole("dialog");
      expect(dialog).toHaveTextContent("1 cliente está sem telefone");
      expect(dialog).toHaveTextContent("Oi, Ana! Tudo bem?");
      await user.click(within(dialog).getByRole("button", { name: "Enviar para 2" }));
      await vi.advanceTimersByTimeAsync(3_000);
      expect(await within(dialog).findByText("1 de 2 enviadas.")).toBeVisible();
      expect(dialog).toHaveTextContent("Não enviada: modo sandbox ligado");
      expect(message.mock.calls.map((call) => [call[0], String(call[1]).slice(0, 8)])).toEqual([
        ["ana", "Oi, Ana!"],
        ["bia", "Oi, Bia!"],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("WhatsApp fora para o envio inteiro e mantém o texto", async () => {
    const user = userEvent.setup();
    message.mockRejectedValue(
      new BffHttpError({
        code: "UPSTREAM_ERROR",
        details: { upstreamCode: "CHANNEL_NOT_CONNECTED" },
        message: "x",
        requestId: "r",
        status: 409,
      }),
    );
    render(<ChargesScreen />);
    await user.click(await screen.findByText("Ana Paula"));
    await user.click(screen.getByRole("button", { name: "Enviar lembrete" }));
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O WhatsApp está desconectado",
    );
    expect(screen.getByRole("textbox", { name: /Mensagem/ })).toBeVisible();
  });

  test("cancelar pede confirmação e tira da lista", async () => {
    const user = userEvent.setup();
    cancel.mockResolvedValue({ ...ITEMS[0], status: "CANCELLED" });
    render(<ChargesScreen />);
    await user.click(await screen.findByText("Ana Paula"));
    await user.click(screen.getByRole("button", { name: "Cancelar cobrança" }));
    expect(cancel).not.toHaveBeenCalled();
    list.mockResolvedValue(answer(ITEMS.slice(1)));
    await user.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    expect(await screen.findByText("Cobrança cancelada.")).toBeVisible();
    expect(names()).not.toContain("Ana Paula");
  });

  test("sem dívida, explica como anotar; falha oferece tentar de novo", async () => {
    list.mockResolvedValue(answer([]));
    const first = render(<ChargesScreen />);
    expect(await screen.findByText("Ninguém está devendo")).toBeVisible();
    first.unmount();
    forget("charges:open");
    list.mockRejectedValue(new Error("fora"));
    render(<ChargesScreen />);
    expect(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    ).toBeVisible();
  });
});

describe("nos outros lugares", () => {
  test("no atendimento, marca o que ficou devendo com valor e prazo", async () => {
    const user = userEvent.setup();
    list.mockResolvedValueOnce(answer([]));
    create.mockResolvedValue(ITEMS[0]);
    render(
      <AppointmentCharge appointmentId="apt-1" customerName="Ana Paula" total={110} />,
    );
    await user.click(
      await screen.findByRole("button", { name: "Marcar que ficou devendo" }),
    );
    const amount = screen.getByRole("textbox", { name: /Quanto falta pagar/ });
    expect(amount).toHaveDisplayValue(/^R\$\s110,00$/u);
    await user.clear(amount);
    await user.type(amount, "45,50");
    list.mockResolvedValue(answer([charge("1", { amount: 45.5, remaining: 45.5 })]));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect(create).toHaveBeenCalledWith({
      amount: 45.5,
      appointmentId: "apt-1",
      dueDate: null,
      note: null,
    });
    expect(await screen.findByText("Falta R$ 45,50")).toBeVisible();
  });

  test("ao escolher a cliente, avisa; receber ali não envia o agendamento", async () => {
    const user = userEvent.setup();
    const book = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    list.mockResolvedValue(answer([ITEMS[0]]));
    pay.mockResolvedValue({ ...ITEMS[0], remaining: 0, status: "PAID" });
    render(
      <form onSubmit={book}>
        <CustomerChargeNotice customerId="c-ana" name="Ana" />
      </form>,
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Ana tem R$ 80,00 em aberto",
    );
    await user.click(screen.getByRole("button", { name: "Recebi" }));
    list.mockResolvedValue(answer([]));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(pay).toHaveBeenCalledWith("ana", 80);
    expect(book).not.toHaveBeenCalled();
  });

  test("o Início mostra só o que vence hoje ou já passou", async () => {
    render(<DueCharges />);
    const block = await screen.findByRole("region", {
      name: /^Para cobrar hoje · R\$\s140,00$/u,
    });
    expect(block).toHaveTextContent("Ana Paula");
    expect(block).toHaveTextContent("Bia Castro");
    expect(block).not.toHaveTextContent("Caio Nunes");
  });

  test("falha na leitura não aparece no meio de outra tarefa", async () => {
    list.mockRejectedValue(new Error("fora"));
    const { container } = render(<CustomerChargeNotice customerId="c" name="Ana" />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
