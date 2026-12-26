// @vitest-environment jsdom
/**
 * Conversas: os defeitos da revisão de 2026-12-25, pelo que a profissional
 * encontra na tela. Cada teste diz o que acontecia.
 */
import { readFileSync } from "node:fs";

import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  BffHttpError,
  type Conversation,
  type ConversationQuery,
  type Message,
} from "@/data";
import { ConversationRow } from "@/features/conversations/ConversationRow";
import { conversationState } from "@/features/conversations/conversationState";
import { ConversationThread } from "@/features/conversations/ConversationThread";
import { messagePreview } from "@/features/conversations/format";
import {
  messagePageSize,
  withLatest,
} from "@/features/conversations/messagePages";
import { ProductConversationsScreen } from "@/features/conversations/ProductConversationsScreen";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";
import { SystemStatusProvider } from "@/shared/runtime/systemStatus";

const api = {
  get: vi.fn(),
  list: vi.fn(),
  listEvents: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
};
const statusGet = vi.fn();
const customersGet = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/conversas",
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    calendar: { listAppointments: async () => [] },
    conversations: api,
    customers: { get: customersGet },
    notifications: { summary: async () => null },
    status: { get: statusGet },
  }),
  useProductRuntime: () => ({
    session: {
      businessProfile: {
        businessName: "Studio Marina",
        timezone: "America/Sao_Paulo",
      },
      tenant: { name: "Studio Marina" },
    },
  }),
}));

const NOW = "2026-12-25T15:00:00.000Z";

function conversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    category: "COMMERCIAL",
    customerId: null,
    customerName: "Daniela Fontes",
    externalContactId: "5511981004071",
    handling: "AI",
    handoffReason: null,
    humanHandoff: false,
    id: "conv-1",
    lastMessage: null,
    session: {
      expiresAt: "2026-12-26T15:00:00.000Z",
      humanHandlingSince: null,
      id: "s1",
      lastContactMessageAt: NOW,
      startedAt: NOW,
    },
    status: "ACTIVE",
    unreadCount: 0,
    updatedAt: NOW,
    ...overrides,
  };
}

function message(overrides: Partial<Message> = {}): Message {
  return {
    body: "Oi! Tem horário?",
    createdAt: "2026-12-25T14:00:00.000Z",
    direction: "INBOUND",
    id: "m1",
    source: "CUSTOMER",
    ...overrides,
  };
}

function status(ai: string, whatsapp: string) {
  return {
    accountDeletion: { dueAt: null, status: "NONE" },
    ai: {
      desiredEnabled: ai === "ACTIVE",
      effectiveEnabled: ai === "ACTIVE",
      reconciled: "NOOP",
      state: ai,
    },
    degraded: false,
    whatsapp: { checkedAt: NOW, phoneNumber: null, status: whatsapp },
  };
}

function renderThread(ui = <ConversationThread conversationId="conv-1" />) {
  return render(
    <SystemStatusProvider>
      <ShellConfigProvider>{ui}</ShellConfigProvider>
    </SystemStatusProvider>,
  );
}

const field = () => screen.findByLabelText("Mensagem");
const sendButton = () => screen.getByRole("button", { name: "Enviar mensagem" });

function finePointer(fine: boolean) {
  window.matchMedia = ((query: string) => ({
    addEventListener: () => undefined,
    matches: fine && query.includes("pointer: fine"),
    removeEventListener: () => undefined,
  })) as never;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  for (const mock of [...Object.values(api), statusGet, customersGet])
    mock.mockReset();
  api.get.mockResolvedValue(conversation());
  api.list.mockResolvedValue([]);
  api.listEvents.mockResolvedValue([]);
  api.listMessages.mockResolvedValue([message()]);
  statusGet.mockResolvedValue(status("ACTIVE", "CONNECTED"));
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  Reflect.deleteProperty(window, "matchMedia");
  vi.useRealTimers();
});

describe("a mensagem que não saiu", () => {
  // Aparecia "WhatsApp is not connected. (ID …)" ao lado do "enviada ao
  // WhatsApp" da mensagem anterior.
  test("WhatsApp fora: diz o que houve, leva a reconectar e guarda o texto", async () => {
    api.sendMessage
      .mockResolvedValueOnce({
        message: message({ direction: "OUTBOUND", id: "m2", source: "OWNER" }),
        status: 201,
      })
      .mockRejectedValueOnce(
        new BffHttpError({
          code: "WHATSAPP_DISCONNECTED",
          message: "O WhatsApp está desconectado. Reconecte para responder.",
          requestId: "6488d7b9",
          status: 409,
        }),
      );
    renderThread();
    const user = userEvent.setup();
    await user.type(await field(), "Primeira");
    await user.click(sendButton());
    await screen.findByText("Mensagem enviada.");
    await user.type(await field(), "Segunda");
    await user.click(sendButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/^WhatsApp desconectado\./);
    expect(alert).not.toHaveTextContent("6488d7b9");
    expect(
      within(alert).getByRole("link", { name: "Reconectar WhatsApp" }),
    ).toHaveAttribute("href", "/configuracoes/whatsapp");
    expect(await field()).toHaveValue("Segunda");
    expect(screen.queryByText("Mensagem enviada.")).toBeNull();
  });

  // "Invalid request body." não dizia que havia um limite.
  test("texto acima do limite avisa antes de enviar e não corta nada", async () => {
    renderThread();
    const user = userEvent.setup();
    const long = "a".repeat(4_001);
    await user.click(await field());
    await user.paste(long);
    await user.click(sendButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /longa demais: 4\.001 letras, e o limite é 4\.000/,
    );
    expect(await field()).toHaveValue(long);
    expect(api.sendMessage).not.toHaveBeenCalled();
  });
});

describe("escrever e enviar", () => {
  // Trocar de conversa na lista ao lado ou recarregar apagava o texto.
  test("o rascunho volta com a conversa e some depois de enviado", async () => {
    api.sendMessage.mockResolvedValue({
      message: message({ direction: "OUTBOUND", id: "m2", source: "OWNER" }),
      status: 201,
    });
    const user = userEvent.setup();
    const first = renderThread();
    await user.type(await field(), "Rascunho importante");
    first.unmount();
    const other = renderThread(<ConversationThread conversationId="conv-2" />);
    expect(await field()).toHaveValue("");
    other.unmount();

    const again = renderThread();
    expect(await field()).toHaveValue("Rascunho importante");
    await user.click(sendButton());
    await waitFor(async () => expect(await field()).toHaveValue(""));
    again.unmount();
    renderThread();
    expect(await field()).toHaveValue("");
  });

  // Enter só quebrava linha, o texto sumia para cima e parecia enviado; e cada
  // envio tirava o foco do campo.
  test("no computador, Enter envia, Shift+Enter quebra linha e o foco fica", async () => {
    finePointer(true);
    api.sendMessage.mockResolvedValue({
      message: message({ direction: "OUTBOUND", id: "m2", source: "OWNER" }),
      status: 201,
    });
    renderThread();
    const user = userEvent.setup();
    await user.click(await field());
    await user.keyboard("Oi{Shift>}{Enter}{/Shift}tudo bem?{Enter}");

    await waitFor(() =>
      expect(api.sendMessage).toHaveBeenCalledWith("conv-1", "Oi\ntudo bem?"),
    );
    await waitFor(async () => expect(await field()).toHaveValue(""));
    expect(await field()).toHaveFocus();
  });

  // `disabled` no envio tirava o foco no navegador (o jsdom não reproduz), e o
  // teclado do celular fechava a cada mensagem.
  test("durante o envio o campo trava sem ser desabilitado", async () => {
    let finish = (_: unknown) => undefined as unknown;
    api.sendMessage.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderThread();
    const user = userEvent.setup();
    await user.type(await field(), "Oi");
    await user.click(sendButton());
    expect(await field()).toHaveAttribute("readonly");
    expect(await field()).toBeEnabled();
    finish({ message: message({ id: "m2" }), status: 201 });
    await waitFor(async () =>
      expect(await field()).not.toHaveAttribute("readonly"),
    );
  });

  // Pelo botão, o foco ia embora e o teclado do celular fechava a cada
  // mensagem (reteste de 2026-12-26).
  test.each(["toque", "teclado"])(
    "enviar pelo botão (%s) deixa o foco no campo",
    async (how) => {
      api.sendMessage.mockResolvedValue({
        message: message({ direction: "OUTBOUND", id: "m2", source: "OWNER" }),
        status: 201,
      });
      renderThread();
      const user = userEvent.setup();
      await user.type(await field(), "Oi");
      const blurred = vi.fn();
      (await field()).addEventListener("blur", blurred);
      if (how === "toque") {
        await user.click(sendButton());
        // Nem por um instante: o teclado do celular piscaria.
        expect(blurred).not.toHaveBeenCalled();
      } else await user.keyboard("{Tab}{Enter}");
      await waitFor(async () => expect(await field()).toHaveValue(""));
      expect(await field()).toHaveFocus();
    },
  );

  test("no celular, Enter quebra linha", async () => {
    finePointer(false);
    renderThread();
    const user = userEvent.setup();
    await user.type(await field(), "Oi{Enter}tudo bem?");
    expect(await field()).toHaveValue("Oi\ntudo bem?");
    expect(api.sendMessage).not.toHaveBeenCalled();
  });
});

describe("quem está atendendo", () => {
  // Com a IA desligada, a cliente escrevia, ninguém respondia, e a tela dizia
  // "IA atendendo".
  test.each([
    ["IA desligada", "OFF", "CONNECTED"],
    ["WhatsApp desconectado", "ACTIVE", "DISCONNECTED"],
  ])("%s: o chat não diz que a IA atende", async (_, ai, whatsapp) => {
    statusGet.mockResolvedValue(status(ai, whatsapp));
    renderThread();
    expect(await screen.findByText("IA pausada")).toBeVisible();
    expect(screen.queryByText("IA atendendo")).toBeNull();
    expect(screen.queryByText(/a IA pausa aqui/)).toBeNull();
  });

  test("status ainda carregando não muda o que a conversa diz", () => {
    expect(conversationState(conversation())).toBe("ai-handling");
    expect(conversationState(conversation(), false)).toBe("ai-paused");
  });

  // A linha dizia "IA ativa" ou "Você atendendo" de uma conversa encerrada.
  test("conversa resolvida aparece como Resolvida na lista", () => {
    render(
      <ConversationRow
        conversation={conversation({ handling: "HUMAN", status: "CLOSED" })}
      />,
    );
    expect(screen.getByText("Resolvida")).toBeVisible();
    expect(screen.queryByText("Você atendendo")).toBeNull();
  });

  // A janela prometia que a IA reavaliaria a conversa, e a mensagem pendente
  // ficava sem resposta.
  test("devolver para a IA avisa que a última mensagem fica sem resposta", async () => {
    api.get.mockResolvedValue(
      conversation({ handling: "HUMAN", status: "HUMAN_HANDOFF" }),
    );
    renderThread();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Retomar IA" }));
    expect(
      await screen.findByText(/última mensagem ainda está sem resposta/),
    ).toBeVisible();
  });
});

describe("conversa longa", () => {
  const many = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) =>
      message({
        body: `Mensagem ${from + index}`,
        createdAt: new Date(
          Date.parse("2026-12-01T00:00:00.000Z") + (from + index) * 60_000,
        ).toISOString(),
        id: `m${from + index}`,
      }),
    );

  // A tela mostrava as 500 mais antigas e parava ali, sem aviso.
  test("abre nas mais novas e Ver anteriores traz o resto", async () => {
    api.listMessages.mockImplementation(
      async (_id: string, _signal: unknown, page: { before?: string }) =>
        page.before ? many(1, 23) : many(24, 223),
    );
    renderThread();
    const user = userEvent.setup();
    expect(await screen.findByText("Mensagem 223")).toBeVisible();
    expect(screen.queryByText("Mensagem 23")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver anteriores" }));

    expect(await screen.findByText("Mensagem 1")).toBeVisible();
    expect(api.listMessages).toHaveBeenLastCalledWith("conv-1", undefined, {
      before: "m24",
      limit: messagePageSize,
    });
    expect(screen.queryByRole("button", { name: "Ver anteriores" })).toBeNull();
  });

  test("a atualização não perde o que foi carregado nem esconde um buraco", () => {
    const loaded = { hasOlder: false, items: many(1, 223) };
    const next = withLatest(loaded, many(26, 225));
    expect(next.items.map((item) => item.id)).toEqual(
      many(1, 225).map((item) => item.id),
    );
    expect(next.hasOlder).toBe(false);
    // Sem mensagem em comum: recomeça e volta a oferecer as anteriores.
    const jumped = withLatest(loaded, many(400, 599));
    expect(jumped.items[0]?.id).toBe("m400");
    expect(jumped.hasOlder).toBe(true);
  });
});

describe("a lista", () => {
  const waitingPhoto = conversation({
    category: "UNCLASSIFIED",
    customerName: "Número da foto",
    handoffReason: "image_received",
    humanHandoff: true,
    id: "conv-photo",
    status: "HUMAN_HANDOFF",
  });

  function renderInbox() {
    return render(
      <SystemStatusProvider>
        <ShellConfigProvider>
          <ProductConversationsScreen />
        </ShellConfigProvider>
      </SystemStatusProvider>,
    );
  }

  // Parava em 50 conversas sem dizer nada.
  test("com mais de 50 conversas, Mostrar mais pede a próxima leva", async () => {
    const all = Array.from({ length: 70 }, (_, index) =>
      conversation({ customerName: `Cliente ${index + 1}`, id: `c${index}` }),
    );
    api.list.mockImplementation(async (query: ConversationQuery) =>
      query.category === "COMMERCIAL" ? all.slice(0, query.limit) : [],
    );
    renderInbox();
    const user = userEvent.setup();
    expect(await screen.findByText("Cliente 50")).toBeVisible();
    expect(screen.queryByText("Cliente 51")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Mostrar mais" }));

    expect(await screen.findByText("Cliente 70")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mostrar mais" })).toBeNull();
  });

  // Um número novo que mandava foto esperava em "Não classificadas" sem
  // contador nem destaque.
  test("quem espera em Não classificadas é contado e fica no topo", async () => {
    const other = conversation({
      category: "UNCLASSIFIED",
      customerName: "Número novo",
      id: "conv-new",
    });
    api.list.mockImplementation(async (query: ConversationQuery) =>
      query.category === "UNCLASSIFIED" ? [other, waitingPhoto] : [],
    );
    renderInbox();
    const user = userEvent.setup();
    const tab = await screen.findByRole("tab", { name: /Não classificadas/ });
    await waitFor(() =>
      expect(tab).toHaveAccessibleDescription("1 aguardando você"),
    );

    await user.click(tab);
    const group = await screen.findByRole("heading", {
      name: "Aguardando você",
    });
    expect(group).toBeVisible();
    const names = screen
      .getAllByRole("link")
      .map((link) => link.querySelector(".conversation-row-name")?.textContent)
      .filter(Boolean);
    expect(names).toEqual(["Número da foto", "Número novo"]);
  });

  // A linha de quem acabara de mandar um áudio dizia "Sem mensagens".
  test.each([
    ["AUDIO", "Áudio"],
    ["IMAGE", "Foto"],
    ["VIDEO", "Vídeo"],
    ["DOCUMENT", "Documento"],
    ["STICKER", "Figurinha"],
  ] as const)("prévia de %s sem legenda", (kind, text) => {
    expect(messagePreview(message({ body: "", kind }))).toBe(text);
  });
});

describe("o balão", () => {
  test("endereço vira link seguro, sem levar a pontuação", async () => {
    api.listMessages.mockResolvedValue([
      message({ body: "Olha: https://exemplo.com/a?x=1. Gostou?" }),
    ]);
    renderThread();
    const link = await screen.findByRole("link", {
      name: "https://exemplo.com/a?x=1",
    });
    expect(link).toHaveAttribute("href", "https://exemplo.com/a?x=1");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  // O balão usava o fuso do aparelho; a lista, o do negócio.
  test("a hora é a do negócio, em qualquer aparelho", async () => {
    vi.stubEnv("TZ", "America/Manaus");
    renderThread();
    // 14:00Z = 11:00 em São Paulo e 10:00 em Manaus.
    expect(await screen.findByText("11:00")).toBeVisible();
    vi.unstubAllEnvs();
  });
});

// Cliente nova, com horário só no futuro, aparecia como "cliente desde jan
// 2027".
test("a folha não diz cliente desde uma data que ainda não chegou", async () => {
  api.get.mockResolvedValue(conversation({ customerId: "cust-1" }));
  customersGet.mockResolvedValue({
    appointmentStats: { firstAppointmentDate: "2027-01-01" },
    id: "cust-1",
    lastAppointment: null,
    name: "Paula",
    nextAppointment: null,
    phone: "5511972185846",
  });
  renderThread();
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole("button", { name: /Abrir contexto/ }),
  );
  const sheet = await screen.findByRole("dialog");
  expect(await within(sheet).findByText("Ver perfil")).toBeVisible();
  expect(within(sheet).queryByText(/cliente desde/)).toBeNull();
});

describe("voltar para onde a pessoa estava", () => {
  // Aberta pelo perfil da cliente, a conversa voltava para a lista.
  test.each([
    ["?voltar=%2Fclientes%2Fdetalhes%3Fid%3Dc1", "Voltar", "/clientes/detalhes?id=c1"],
    ["?voltar=%2F%2Foutro.site", "Voltar para conversas", "/conversas"],
    ["", "Voltar para conversas", "/conversas"],
  ])("%s", async (search, name, href) => {
    window.history.replaceState(null, "", `/conversas/conv-1${search}`);
    renderThread();
    expect(await screen.findByRole("link", { name })).toHaveAttribute(
      "href",
      href,
    );
  });
});

describe("estilo", () => {
  const css = readFileSync("src/shared/styles/avenly-conversations.css", "utf8");
  const rule = (selector: string) =>
    new RegExp(`\\n${selector.replace(/[.]/gu, "\\.")}\\s*\\{([^}]*)\\}`, "u").exec(
      css,
    )?.[1] ?? "";

  test("a mensagem mantém as linhas que a pessoa escreveu", () => {
    expect(rule(".message-text")).toMatch(/white-space:\s*pre-wrap/u);
  });

  // A correção de rolagem do navegador soltava o chat do fim, e a resposta da
  // cliente chegava escondida.
  test("quem segura a rolagem do chat é a tela, não o navegador", () => {
    expect(rule(".message-timeline")).toMatch(/overflow-anchor:\s*none/u);
  });

  // Com contador em Comercial e em Não classificadas, "Pessoal" saía da tela em
  // 360 px (reteste de 2026-12-26). Medido no navegador: cabe com 20 px de folga.
  test("contador nas duas abas aperta a linha para Pessoal caber", () => {
    expect(css).toMatch(
      /\.conversation-tabs:has\([^)]*\+ \.conversation-tab > \.conversation-tab-count\) \{\s*gap: 12px/u,
    );
  });

  test("no toque o campo tem 16 px, senão o iPhone amplia a página", () => {
    expect(css).toMatch(
      /@media \(pointer: coarse\) \{\s*\.composer-input \{\s*font-size: 16px/u,
    );
  });
});
