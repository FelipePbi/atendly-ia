// @vitest-environment jsdom
/**
 * Revisão de 2026-12-25 da central, do contador e das faixas da casca. Cada
 * teste descreve o que a dona encontrava na tela:
 *
 * - o contador subia e a lista aberta ficava parada; a queda do WhatsApp só
 *   chegava ao contador 45 s depois da faixa;
 * - com mais de 20 avisos, o resto era inalcançável e o contador travava;
 * - sem internet no celular, a faixa dizia "IA indisponível";
 * - com a IA pausada, a faixa prometia que ela voltaria a responder;
 * - falhar ao marcar como lida não dizia nada, e marcar uma apagava o
 *   destaque das outras.
 */

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Notification, SystemStatus } from "@/data";
import { NotificationsScreen } from "@/features/notifications/NotificationsScreen";
import { AppShell } from "@/shared/layout/AppShell";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";

vi.mock("next/navigation", () => ({
  usePathname: () => "/notificacoes",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const statusGet = vi.fn();
const summary = vi.fn();
const list = vi.fn();
const markRead = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    auth: { logout: vi.fn() },
    notifications: {
      getPreferences: () => Promise.resolve({ aiAppointmentCreated: false }),
      list,
      markRead,
      summary,
    },
    status: { get: statusGet },
  }),
  useProductRuntime: () => ({
    session: {
      businessProfile: { businessName: "Studio Marina" },
      tenant: { name: "Studio Marina" },
      user: { email: "dona@studiomarina.com.br", name: "Marina Alves" },
    },
    setUnauthenticated: vi.fn(),
  }),
}));

/** O BFF dublado: as linhas do banco, na ordem e com a página que a API dá. */
let rows: Notification[];

function row(id: string, overrides: Partial<Notification> = {}): Notification {
  return {
    id,
    kind: "AI_APPOINTMENT_CREATED",
    level: "INFO",
    occurredAt: "2026-12-25T12:00:00.000Z",
    payload: {},
    readAt: null,
    resolvedAt: null,
    shape: "EVENT",
    subjectId: null,
    ...overrides,
  };
}

function status(overrides: Partial<SystemStatus["ai"]> = {}, whatsapp: "CONNECTED" | "DISCONNECTED" = "CONNECTED"): SystemStatus {
  return {
    accountDeletion: { dueAt: null, status: "NONE" },
    ai: {
      desiredEnabled: true,
      effectiveEnabled: true,
      reconciled: "NOOP",
      state: "ACTIVE",
      ...overrides,
    },
    degraded: false,
    whatsapp: { checkedAt: "2026-12-25T12:00:00.000Z", phoneNumber: null, status: whatsapp },
  };
}

function renderCentral() {
  return render(
    <ShellConfigProvider>
      <AppShell active="notificacoes" module="settings" title="Notificações">
        <NotificationsScreen />
      </AppShell>
    </ShellConfigProvider>,
  );
}

/** Voltar para a aba: a casca relê o status e, depois dele, o resumo. */
async function comeBack() {
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();
  });
}

const menuItem = () =>
  within(
    screen.getByRole("complementary", { name: "Navegação da aplicação" }),
  ).getByRole("link", { name: /^Notificações/ });

const notifications = () => screen.queryAllByRole("listitem", { name: /: / });

beforeEach(() => {
  window.localStorage.clear();
  rows = [];
  statusGet.mockReset().mockImplementation(() => Promise.resolve(status()));
  summary.mockReset().mockImplementation(() =>
    Promise.resolve({
      byLevel: { ATTENTION: 0, CRITICAL: 0, INFO: 0 },
      openConditionsCount: 0,
      unreadCount: rows.filter((item) => item.readAt === null).length,
    }),
  );
  list
    .mockReset()
    .mockImplementation(({ limit, offset }: { limit: number; offset: number }) =>
      Promise.resolve({
        items: rows.slice(offset, offset + limit).map((item) => ({ ...item })),
        limit,
        offset,
        total: rows.length,
      }),
    );
  markRead
    .mockReset()
    .mockImplementation((input: { id?: string; ids?: string[]; all?: true }) => {
      for (const item of rows)
        if (input.all || item.id === input.id || input.ids?.includes(item.id))
          item.readAt ??= "2026-12-25T12:05:00.000Z";
      return Promise.resolve({ updated: 1 });
    });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a lista acompanha o contador", () => {
  test("o aviso que chega com a central aberta aparece, e o que era novo continua destacado", async () => {
    rows = [row("primeiro")];
    renderCentral();
    await screen.findByText("Agendamento criado pela IA");
    await waitFor(() => expect(rows[0]?.readAt).not.toBeNull());

    rows = [
      row("cliente", {
        kind: "CUSTOMER_WAITING_HUMAN",
        level: "ATTENTION",
        occurredAt: "2026-12-25T12:10:00.000Z",
        payload: { contactName: "Rita Souza" },
        shape: "CONDITION",
      }),
      ...rows,
    ];
    await comeBack();

    expect(await screen.findByText("Rita Souza está esperando atendimento humano.")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Marcar como lida" })).toHaveLength(2);
  });

  test("o resumo é pedido depois do status, que é quem grava a queda", async () => {
    let answer: (value: SystemStatus) => void = () => undefined;
    statusGet.mockImplementation(
      () => new Promise<SystemStatus>((resolve) => (answer = resolve)),
    );
    renderCentral();
    await waitFor(() => expect(statusGet).toHaveBeenCalled());
    expect(summary).not.toHaveBeenCalled();

    // O BFF grava "WhatsApp desconectado" enquanto responde o status.
    rows = [
      row("queda", {
        kind: "WHATSAPP_DISCONNECTED",
        level: "CRITICAL",
        shape: "CONDITION",
      }),
    ];
    await act(async () => {
      answer(status({}, "DISCONNECTED"));
      await Promise.resolve();
    });

    expect(await screen.findByRole("listitem", { name: "Crítica: WhatsApp desconectado" })).toBeVisible();
    await waitFor(() => expect(menuItem()).toHaveAccessibleName(/^Notificações ?, 1 notificação não lida$/));
  });
});

describe("mais de 20 avisos", () => {
  beforeEach(() => {
    rows = Array.from({ length: 45 }, (_, index) =>
      row(`aviso-${index}`, {
        occurredAt: new Date(Date.UTC(2026, 11, 25, 12) - index * 36e5).toISOString(),
      }),
    );
  });

  test("'Ver mais antigas' alcança todos e some no fim", async () => {
    const user = userEvent.setup();
    renderCentral();
    await waitFor(() => expect(notifications()).toHaveLength(20));

    await user.click(screen.getByRole("button", { name: "Ver mais antigas" }));
    await waitFor(() => expect(notifications()).toHaveLength(40));
    // Uma releitura da casca não devolve a lista à primeira página.
    await comeBack();
    expect(notifications()).toHaveLength(40);

    await user.click(screen.getByRole("button", { name: "Ver mais antigas" }));
    await waitFor(() => expect(notifications()).toHaveLength(45));
    expect(screen.queryByRole("button", { name: "Ver mais antigas" })).toBeNull();
  });

  test("com a página já lida, 'Marcar lidas' continua e zera o contador", async () => {
    const user = userEvent.setup();
    for (const item of rows.slice(0, 20)) item.readAt = "2026-12-25T12:01:00.000Z";
    renderCentral();
    await waitFor(() => expect(menuItem()).toHaveAccessibleName(/25 notificações não lidas/));

    await user.click(await screen.findByRole("button", { name: "Marcar lidas" }));

    expect(markRead).toHaveBeenLastCalledWith({ all: true });
    await waitFor(() => expect(menuItem()).toHaveAccessibleName("Notificações"));
    expect(screen.queryByRole("button", { name: "Marcar lidas" })).toBeNull();
  });
});

describe("marcar como lida", () => {
  test("tocar no ponto de uma não tira o destaque da outra", async () => {
    const user = userEvent.setup();
    rows = [row("a"), row("b")];
    renderCentral();
    const dots = await screen.findAllByRole("button", { name: "Marcar como lida" });
    expect(dots).toHaveLength(2);

    await user.click(dots[0]);

    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Marcar como lida" })).toHaveLength(1),
    );
  });

  test("a falha é dita, e nada muda de lugar", async () => {
    const user = userEvent.setup();
    rows = [row("a")];
    markRead.mockRejectedValue(new Error("500"));
    renderCentral();
    await user.click(await screen.findByRole("button", { name: "Marcar como lida" }));
    expect(await screen.findByText("Não foi possível marcar como lida. Tente de novo.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Marcar lidas" }));
    expect(await screen.findByText("Não foi possível marcar como lidas. Tente de novo.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Marcar como lida" })).toBeVisible();
  });
});

describe("as faixas dizem o que aconteceu", () => {
  test("sem internet, a faixa fala da conexão e nunca da IA", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    renderCentral();

    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("Sem conexão com a Avenly");
    expect(banner).toHaveTextContent("Confira sua internet");
    expect(screen.queryByText("IA indisponível")).toBeNull();
  });

  test("servidor sem resposta também é conexão, e 'Tentar de novo' relê", async () => {
    const user = userEvent.setup();
    statusGet.mockRejectedValue(new Error("NETWORK_ERROR"));
    renderCentral();
    await screen.findByText("Sem conexão com a Avenly");
    expect(screen.queryByText("IA indisponível")).toBeNull();

    statusGet.mockImplementation(() => Promise.resolve(status()));
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  test("quando é o servidor que diz que a IA não responde, a faixa é a da IA", async () => {
    statusGet.mockImplementation(() =>
      Promise.resolve(status({ effectiveEnabled: null, state: "UNKNOWN" })),
    );
    renderCentral();
    expect(await screen.findByText("IA indisponível")).toBeVisible();
    expect(screen.queryByText("Sem conexão com a Avenly")).toBeNull();
  });

  test("com a IA pausada, a queda do WhatsApp não promete que ela volta a responder", async () => {
    rows = [
      row("queda", { kind: "WHATSAPP_DISCONNECTED", level: "CRITICAL", shape: "CONDITION" }),
    ];
    statusGet.mockImplementation(() =>
      Promise.resolve(
        status({ desiredEnabled: false, effectiveEnabled: false, state: "OFF" }, "DISCONNECTED"),
      ),
    );
    renderCentral();

    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("WhatsApp desconectado");
    expect(banner).not.toHaveTextContent("Atendimento automático parado");
    await screen.findByRole("listitem", { name: "Crítica: WhatsApp desconectado" });
    expect(screen.queryByText(/IA voltar a responder/)).toBeNull();
  });
});
