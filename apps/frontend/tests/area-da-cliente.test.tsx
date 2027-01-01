// @vitest-environment jsdom
/**
 * Área da cliente (D-247): a página que ela abre pelo link pessoal. Só mostra;
 * o que mexe na agenda abre o WhatsApp com a mensagem pronta.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  AREA_THEMES,
  BffHttpError,
  type CustomerArea,
  DEFAULT_APPEARANCE,
} from "@/data";
import { rememberedLook } from "@/features/customer-area/areaLook";
import { areaColors } from "@/features/customer-area/areaPalette";
import { brandLines } from "@/features/customer-area/BrandName";
import { CustomerAreaScreen } from "@/features/customer-area/CustomerAreaScreen";
import { sceneProgress } from "@/features/customer-area/useAreaMotion";

import { expectNoA11yViolations } from "./support/a11y";

const customerArea = vi.fn();
const areaVisit = vi.fn();
const customerAreaPhoto = vi.fn();
const chooseCustomerAreaLook = vi.fn();
const chooseCustomerAreaPhoto = vi.fn();
const { prepareCover } = vi.hoisted(() => ({ prepareCover: vi.fn() }));
vi.mock("@/features/loyalty/prepareLogo", async (original) => ({
  ...(await original<object>()),
  prepareCover,
}));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({ loyalty: { areaVisit, chooseCustomerAreaLook, chooseCustomerAreaPhoto, customerArea, customerAreaPhoto } }),
}));

const area = (extra: Partial<CustomerArea> = {}): CustomerArea => ({
  appearance: { ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null },
  businessLogo: null,
  businessName: "Studio Bella",
  businessPage: DEFAULT_APPEARANCE.page,
  card: {
    expiresOn: "2027-12-20",
    expiringSoon: false,
    rewardName: "Hidratação",
    stamps: 5,
    stampsRequired: 10,
    visitsLeft: 3,
  },
  cardColor: "#993556",
  cardEnabled: true,
  customerName: "Ana",
  history: [
    { date: "2026-12-18", person: "Léo", services: ["Corte"], time: "15:00" },
    { date: "2026-11-27", person: null, services: ["Atendimento"], time: "15:00" },
  ],
  recap: null,
  referral: null,
  rewards: [
    { expiresOn: "2027-03-30", name: "Hidratação", reservedFor: null },
  ],
  upcoming: [
    { date: "2027-01-15", person: null, services: ["Manutenção"], time: "17:30" },
  ],
  whatsappNumber: "5551999998888",
  ...extra,
});

const failure = (status: number) =>
  new BffHttpError({ code: "X", message: "x", requestId: "r", status });

/** O texto que vai para a conversa, a partir do link do botão. */
function messageOf(link: HTMLElement): string {
  const url = new URL(link.getAttribute("href") ?? "");
  expect(url.origin + url.pathname).toBe("https://wa.me/5551999998888");
  return url.searchParams.get("text") ?? "";
}

beforeEach(() => {
  window.location.hash = "#codigo-da-ana";
  customerArea.mockResolvedValue(area());
  areaVisit.mockResolvedValue({ received: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("indique uma amiga (D-249)", () => {
  const referral = {
    came: 2,
    friendOffer: "Desconto de R$ 20",
    inviteUrl: "https://app.exemplo.com/i/K7M2P9QX4T",
    referrerOffer: "Desconto de R$ 20",
    shareCode: "ANA4821",
  };

  test("mostra a oferta e quantas vieram, e o convite não leva o link dela", async () => {
    customerArea.mockResolvedValue(area({ referral }));
    const { container } = render(<CustomerAreaScreen />);
    expect(
      await screen.findByText(/2 amigas já vieram pelo seu presente/u),
    ).toBeVisible();
    const href = screen
      .getByRole("link", { name: "Enviar presente pelo WhatsApp" })
      .getAttribute("href");
    const message = new URL(href ?? "").searchParams.get("text");
    // Só o que faz abrir o link: com oferta e código, parecia propaganda
    // (pedido de 2026-12-30). O link pessoal dela nunca vai junto.
    expect(message).toBe(
      "Tenho um presente pra você 🎁\nhttps://app.exemplo.com/i/K7M2P9QX4T",
    );
    // Boca a boca: o código fica na tela dela.
    expect(screen.getByText("ANA4821")).toBeVisible();
    await expectNoA11yViolations(container);
  });

  // Conta só com a indicação ligada não pode prometer selo.
  test("sem cartão, a página não fala de cartão", async () => {
    customerArea.mockResolvedValue(
      area({ card: null, cardEnabled: false, referral, rewards: [] }),
    );
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Indique uma amiga" });
    expect(screen.queryByText(/cartão/iu)).toBeNull();
    expect(
      messageOf(screen.getByRole("link", { name: "Não quero mais participar" })),
    ).toContain("participar da fidelidade");
  });
});

/** Pedido de 2026-12-30 (D-261): o nome aparece uma vez, no topo, e em destaque. */
describe("nome do negócio", () => {
  test("está só no topo; o resto da página não o repete", async () => {
    customerArea.mockResolvedValue(
      area({
        referral: {
          came: 0,
          friendOffer: "Um mimo",
          inviteUrl: "https://app.exemplo.com/i/X",
          referrerOffer: "Um mimo",
          shareCode: "ANA4821",
        },
      }),
    );
    for (const theme of AREA_THEMES) {
      customerArea.mockResolvedValueOnce({
        ...area(),
        appearance: {
          ...DEFAULT_APPEARANCE,
          art: null,
          card: { ...DEFAULT_APPEARANCE.card, showName: false },
          cover: null,
          page: { color: "#c07a86", theme },
        },
      });
      const { container } = render(<CustomerAreaScreen />);
      await screen.findByRole("heading", { name: "Oi, Ana" });
      expect(container.querySelector(".area-brand")).toHaveTextContent("Studio Bella");
      expect(container.textContent?.match(/Studio Bella/gu), theme).toHaveLength(1);
      cleanup();
    }
  });

  test("sem horário marcado, não fala de botões que não estão ali", async () => {
    customerArea.mockResolvedValue(area({ upcoming: [] }));
    render(<CustomerAreaScreen />);
    await screen.findByText("Você não tem horário marcado.");
    expect(screen.queryByText(/Os botões abrem o WhatsApp/u)).toBeNull();
  });

  test("nome comprido quebra em linhas parelhas; curto fica numa só", () => {
    expect(brandLines("Bella").lines).toEqual(["Bella"]);
    expect(brandLines("Camili Krauser Beauty").lines).toHaveLength(1);
    const { lines, width } = brandLines(
      "Espaço de Beleza e Estética Avançada Maria das Graças Unhas",
    );
    expect(lines).toHaveLength(3);
    expect(lines.join(" ")).toBe(
      "Espaço de Beleza e Estética Avançada Maria das Graças Unhas",
    );
    expect(width).toBeLessThan(13);
  });
});

describe("área da cliente", () => {
  test("abre pelo código depois do # e mostra cartão, prêmio, horários e visitas", async () => {
    const { container } = render(<CustomerAreaScreen />);
    expect(await screen.findByRole("heading", { name: "Oi, Ana" })).toBeVisible();
    expect(customerArea.mock.calls[0][0]).toBe("codigo-da-ana");
    expect(screen.getByRole("img", { name: "5 de 10 selos" })).toBeVisible();
    expect(screen.getByText(/Faltam 3 visitas/u)).toHaveTextContent(
      "Os selos valem até 20/12/2027.",
    );
    expect(
      screen.getByText("Prêmio liberado, vale até 30/03/2027"),
    ).toBeVisible();
    expect(screen.getByText("sexta, 15/01, às 17h30")).toBeVisible();
    expect(screen.getByText("Corte · Léo")).toBeVisible();
    await expectNoA11yViolations(container);
  });

  test("os botões só abrem a conversa, com a mensagem pronta", async () => {
    render(<CustomerAreaScreen />);
    const message = async (name: string) =>
      messageOf(await screen.findByRole("link", { name }));
    expect(await message("Remarcar sexta, 15/01")).toBe(
      "Oi, Studio Bella! Preciso remarcar meu horário de sexta, 15/01, às 17h30 (Manutenção).",
    );
    expect(await message("Cancelar sexta, 15/01")).toContain(
      "Preciso cancelar meu horário de sexta",
    );
    expect(await message("Marcar horário")).toBe(
      "Oi, Studio Bella! Quero marcar um horário.",
    );
    expect(await message("Marcar Corte de novo")).toBe(
      "Oi, Studio Bella! Quero marcar Corte de novo para Léo.",
    );
    // O serviço que a página esconde não aparece na mensagem.
    expect(await message("Marcar Atendimento de novo")).toBe(
      "Oi, Studio Bella! Quero marcar um horário.",
    );
    expect(await message("Não quero mais participar")).toContain(
      "Não quero mais participar do cartão fidelidade.",
    );
    // O único botão é o que muda o visual dela, e não a agenda (D-265).
    expect(screen.getAllByRole("button")).toEqual([
      screen.getByRole("button", { name: "Personalizar esta página" }),
    ]);
  });

  test("sem número do negócio, mostra tudo e nenhum botão de conversa", async () => {
    customerArea.mockResolvedValue(area({ whatsappNumber: null }));
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    expect(screen.getAllByRole("link")).toEqual([
      screen.getByRole("link", { name: "Privacidade" }),
    ]);
  });

  test("avisa quando os selos estão perto de vencer", async () => {
    const { card } = area();
    customerArea.mockResolvedValue(
      area({ card: { ...card!, expiresOn: "2027-01-20", expiringSoon: true } }),
    );
    render(<CustomerAreaScreen />);
    expect(
      await screen.findByText(/Seus selos vencem em 20\/01\/2027/u),
    ).toBeVisible();
  });

  test("sem horário, cartão nem visita, cada parte diz o que há", async () => {
    customerArea.mockResolvedValue(
      area({ card: null, history: [], rewards: [], upcoming: [] }),
    );
    render(<CustomerAreaScreen />);
    expect(
      await screen.findByText("Seu próximo cartão começa na próxima visita."),
    ).toBeVisible();
    expect(screen.getByText("Você não tem horário marcado.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Últimas visitas" })).toBeNull();
  });

  test("link sem código ou que não vale mais pede o link novo", async () => {
    window.location.hash = "";
    const { unmount } = render(<CustomerAreaScreen />);
    expect(
      screen.getByRole("heading", { name: "Este link não abre mais" }),
    ).toBeVisible();
    expect(customerArea).not.toHaveBeenCalled();
    unmount();
    window.location.hash = "#trocado";
    customerArea.mockRejectedValue(failure(404));
    render(<CustomerAreaScreen />);
    expect(
      await screen.findByRole("heading", { name: "Este link não abre mais" }),
    ).toBeVisible();
  });

  // Internet ruim não é link inválido: ela tenta de novo na mesma página.
  test("falha de rede oferece tentar de novo", async () => {
    customerArea.mockRejectedValueOnce(failure(0));
    render(<CustomerAreaScreen />);
    const alert = await screen.findByRole("alert");
    await userEvent.click(
      within(alert).getByRole("button", { name: "Tentar de novo" }),
    );
    expect(await screen.findByRole("heading", { name: "Oi, Ana" })).toBeVisible();
  });
});

/**
 * Página viva (D-256, 2026-12-30): o movimento só pode esconder o que ele mesmo
 * sabe mostrar. Uma falha aqui deixaria a cliente diante de uma tela vazia.
 */
describe("movimento ao rolar", () => {
  const observers: Array<{
    callback: IntersectionObserverCallback;
    nodes: Element[];
  }> = [];
  const withObserver = (reduced = false) => {
    observers.length = 0;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        private readonly entry: (typeof observers)[number];
        constructor(callback: IntersectionObserverCallback) {
          this.entry = { callback, nodes: [] };
          observers.push(this.entry);
        }
        disconnect() {}
        observe(node: Element) {
          this.entry.nodes.push(node);
        }
        unobserve() {}
      },
    );
    vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  };
  afterEach(() => vi.unstubAllGlobals());
  const root = (container: HTMLElement) =>
    container.querySelector<HTMLElement>(".customer-area")!;

  test("sem suporte, ou com menos movimento pedido, tudo nasce visível e parado", async () => {
    const plain = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    expect(root(plain.container).dataset.motion).toBeUndefined();
    cleanup();
    withObserver(true);
    const calm = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    expect(root(calm.container).dataset.motion).toBeUndefined();
    // Só o que conta até onde ela rolou (D-260), que não mexe em nada.
    expect(observers).toHaveLength(1);
  });

  test("com suporte, toda cena recebe os três números, até o zero", async () => {
    withObserver();
    const { container } = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    // O efeito liga o movimento depois da pintura: ler na hora falhava às vezes
    // (CI de 2027-01-01).
    await waitFor(() => expect(root(container).dataset.motion).toBe("on"));
    const scenes = [...container.querySelectorAll<HTMLElement>("[data-scroll]")];
    expect(scenes.length).toBeGreaterThan(5);
    // Sem o zero escrito, o cartão chegava já carimbado.
    for (const scene of scenes)
      for (const name of ["--in", "--p", "--out"])
        expect(scene.style.getPropertyValue(name)).toMatch(/^[01](\.\d+)?$/u);
    // Fora da tela, para de girar.
    const [, nearby] = observers;
    nearby.callback(
      [{ isIntersecting: false, target: scenes[0] } as unknown as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(scenes[0]).toHaveAttribute("data-far");
  });

  test("a cena presa anda do começo ao fim, e o resto entra uma vez", () => {
    const view = { height: 800, top: 0 };
    const pin = (top: number) =>
      sceneProgress("pin", { bottom: top + 1600, height: 1600, top }, view).p;
    expect([pin(400), pin(0), pin(-400), pin(-800), pin(-2000)]).toEqual([0, 0, 0.5, 1, 1]);
    const row = (top: number) =>
      sceneProgress("in", { bottom: top + 100, height: 100, top }, view).p;
    expect([row(800), row(304), row(-900)]).toEqual([0, 1, 1]);
    // O cartão mais baixo que a tela gruda no meio dela, e a cena acaba junto com
    // ele: antes sobrava um vão até a próxima parte (2026-12-30).
    const card = (top: number) =>
      sceneProgress(
        "pin",
        { bottom: top + 1000, height: 1000, top },
        view,
        { height: 400, top: 200 },
      ).p;
    expect([card(300), card(200), card(-100), card(-400)]).toEqual([0, 0, 0.5, 1]);
    // Na prévia o celular é menor e não começa no alto: a conta é a mesma.
    expect(
      sceneProgress("pin", { bottom: 900, height: 800, top: 100 }, { height: 400, top: 300 }).p,
    ).toBe(0.5);
  });

  test("os títulos em palavras se leem inteiros, e a despedida tem o nome", async () => {
    render(<CustomerAreaScreen />);
    for (const name of ["Cartão fidelidade", "Próximos horários", "Últimas visitas"])
      expect(await screen.findByRole("heading", { name })).toBeVisible();
    expect(document.querySelector(".area-farewell")).toHaveTextContent("Até sexta, Ana.");
    cleanup();
    customerArea.mockResolvedValue(area({ customerName: null, upcoming: [] }));
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Sua área" });
    expect(document.querySelector(".area-farewell")).toHaveTextContent("Até a próxima.");
  });
});

/** Acessos (D-260, 2026-12-30): o que a página conta à profissional. */
describe("acessos à página", () => {
  let show: (...parts: string[]) => void;
  let visibility: DocumentVisibilityState;
  const look = (state: DocumentVisibilityState) => {
    visibility = state;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
  };
  const sent = () =>
    areaVisit.mock.calls.map(
      ([input]) => input as { actions: string[]; parts: string[]; token: string },
    );

  beforeEach(() => {
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility,
    );
    const watchers: Array<{
      callback: IntersectionObserverCallback;
      nodes: Set<Element>;
    }> = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        private readonly entry: (typeof watchers)[number];
        constructor(callback: IntersectionObserverCallback) {
          this.entry = { callback, nodes: new Set() };
          watchers.push(this.entry);
        }
        disconnect() {
          this.entry.nodes.clear();
        }
        observe(node: Element) {
          this.entry.nodes.add(node);
        }
        unobserve(node: Element) {
          this.entry.nodes.delete(node);
        }
      },
    );
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    show = (...parts) => {
      for (const { callback, nodes } of watchers) {
        const entries = [...nodes]
          .filter((node) => parts.includes((node as HTMLElement).dataset.part ?? ""))
          .map((target) => ({ isIntersecting: true, target }));
        if (entries.length > 0)
          callback(entries as never, {} as IntersectionObserver);
      }
    };
    // Sem isto o jsdom tenta navegar de verdade.
    document.addEventListener("click", stay);
  });
  const stay = (event: Event) => event.preventDefault();
  afterEach(() => {
    document.removeEventListener("click", stay);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const opened = async () => {
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    await waitFor(() => expect(areaVisit).toHaveBeenCalledTimes(1));
  };

  test("avisa ao abrir, junta o que passou na rolagem e manda tudo de novo", async () => {
    await opened();
    expect(sent()[0]).toEqual({ actions: [], parts: [], token: "codigo-da-ana" });
    vi.useFakeTimers();
    show("CARD");
    show("UPCOMING", "HISTORY", "END");
    expect(areaVisit).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_600);
    expect(sent()).toHaveLength(2);
    expect(new Set(sent()[1].parts)).toEqual(
      new Set(["CARD", "UPCOMING", "HISTORY", "END"]),
    );
  });

  test("cada botão é contado no toque, antes de ela ir para a conversa", async () => {
    customerArea.mockResolvedValue(
      area({
        referral: {
          came: 0,
          friendOffer: "Um mimo",
          inviteUrl: "https://app.exemplo.com/i#X",
          referrerOffer: "Um mimo",
          shareCode: "ANA4821",
        },
      }),
    );
    await opened();
    const touch = async (role: "button" | "link", name: RegExp) => {
      fireEvent.click(screen.getByRole(role, { name }));
      await waitFor(() => expect(areaVisit.mock.calls.length).toBeGreaterThan(1));
      const { actions } = sent().at(-1)!;
      return actions.at(-1);
    };
    expect(await touch("link", /^Remarcar/u)).toBe("CHANGE");
    expect(await touch("link", /^Cancelar/u)).toBe("CANCEL");
    expect(await touch("link", /^Marcar Corte de novo/u)).toBe("BOOK");
    expect(await touch("link", /^Enviar presente/u)).toBe("INVITE");
    expect(await touch("button", /^Copiar código/u)).toBe("COPY_CODE");
    expect(await touch("link", /^Não quero mais/u)).toBe("LEAVE");
    const before = areaVisit.mock.calls.length;
    fireEvent.click(screen.getByRole("link", { name: "Privacidade" }));
    await act(async () => undefined);
    expect(areaVisit).toHaveBeenCalledTimes(before);
  });

  test("sair no meio manda o que faltava; voltar logo é o mesmo acesso, e depois de meia hora, outro", async () => {
    await opened();
    vi.useFakeTimers();
    show("CARD");
    look("hidden");
    await vi.advanceTimersByTimeAsync(0);
    expect(sent().at(-1)?.parts).toEqual(["CARD"]);
    look("visible");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(areaVisit).toHaveBeenCalledTimes(2);
    look("hidden");
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    look("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(sent().at(-1)?.parts).toEqual([]);
    show("CARD");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sent().at(-1)?.parts).toEqual(["CARD"]);
  });

  test("aba que ela ainda não viu não é acesso", async () => {
    visibility = "hidden";
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    look("hidden");
    await act(async () => undefined);
    expect(areaVisit).not.toHaveBeenCalled();
    look("visible");
    await waitFor(() => expect(areaVisit).toHaveBeenCalledTimes(1));
  });

  test("falha no aviso não aparece para ela e vai junto no próximo", async () => {
    areaVisit.mockRejectedValue(failure(0));
    await opened();
    fireEvent.click(screen.getByRole("link", { name: "Marcar horário" }));
    await waitFor(() => expect(areaVisit).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).toBeNull();
    areaVisit.mockResolvedValue({ received: true });
    await act(async () => undefined);
    look("hidden");
    await waitFor(() => expect(sent().at(-1)?.actions).toEqual(["BOOK"]));
    expect(areaVisit).toHaveBeenCalledTimes(3);
  });

  test("link que não abre não conta acesso", async () => {
    customerArea.mockRejectedValue(failure(404));
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Este link não abre mais" });
    expect(areaVisit).not.toHaveBeenCalled();
  });
});

/** A foto dela no topo (D-263, 2026-12-30). */
describe("foto da cliente", () => {
  const MINE = "data:image/jpeg;base64,bWluaGE=";
  const WHATS = "data:image/jpeg;base64,d2hhdHM=";
  const cover = () => document.querySelector(".area-photo")?.getAttribute("src");
  beforeEach(() => {
    customerArea.mockResolvedValue(
      area({
        appearance: {
          ...DEFAULT_APPEARANCE,
          art: null,
          // Existe, mas não aparece no lugar da foto dela.
          cover: "data:image/jpeg;base64,Y2FwYQ==",
          heroPhoto: "customer",
          invitePhoto: null,
        },
      }),
    );
  });

  const openSettings = async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Personalizar esta página" }),
    );
    return within(screen.getByRole("dialog", { name: "Deixe com a sua cara" }));
  };

  test("mostra a do WhatsApp; ela troca e esconde pelo painel", async () => {
    customerAreaPhoto.mockResolvedValue({ photo: WHATS, source: "WHATSAPP" });
    render(<CustomerAreaScreen />);
    await waitFor(() => expect(cover()).toBe(WHATS));
    const panel = await openSettings();
    // Já é a do WhatsApp: não oferece o que já está.
    expect(panel.queryByRole("button", { name: "Usar a do WhatsApp" })).toBeNull();
    prepareCover.mockResolvedValue(MINE);
    chooseCustomerAreaPhoto.mockResolvedValue({ photo: MINE, source: "OWN" });
    fireEvent.change(panel.getByLabelText("Arquivo da sua foto"), {
      target: { files: [new File(["x"], "eu.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => expect(cover()).toBe(MINE));
    expect(chooseCustomerAreaPhoto).toHaveBeenCalledWith({
      choice: { kind: "OWN", photo: MINE },
      token: "codigo-da-ana",
    });
    chooseCustomerAreaPhoto.mockResolvedValue({ photo: null, source: "HIDDEN" });
    await userEvent.click(panel.getByRole("button", { name: "Não mostrar foto" }));
    await waitFor(() => expect(cover()).toBe("/loyalty/page-atelier.webp"));
    expect(panel.getByRole("button", { name: "Usar a do WhatsApp" })).toBeVisible();
  });

  test("sem resposta, fica a imagem do modelo e a página abre", async () => {
    customerAreaPhoto.mockRejectedValue(failure(0));
    render(<CustomerAreaScreen />);
    expect(await screen.findByRole("heading", { name: "Oi, Ana" })).toBeVisible();
    expect(cover()).toBe("/loyalty/page-atelier.webp");
    expect((await openSettings()).queryByRole("group", { name: "Sua foto" })).toBeNull();
  });

  test("falha ao trocar avisa e mantém a que estava", async () => {
    customerAreaPhoto.mockResolvedValue({ photo: WHATS, source: "WHATSAPP" });
    chooseCustomerAreaPhoto.mockRejectedValue(failure(500));
    render(<CustomerAreaScreen />);
    await waitFor(() => expect(cover()).toBe(WHATS));
    const panel = await openSettings();
    await userEvent.click(panel.getByRole("button", { name: "Não mostrar foto" }));
    expect(await panel.findByRole("alert")).toHaveTextContent("Tente de novo");
    expect(cover()).toBe(WHATS);
  });

  test("com a foto do negócio, nada é pedido nem oferecido", async () => {
    customerArea.mockResolvedValue(area());
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    expect(customerAreaPhoto).not.toHaveBeenCalled();
    expect((await openSettings()).queryByRole("group", { name: "Sua foto" })).toBeNull();
  });
});

/** Abertura e bordas do navegador (D-264, 2026-12-30). */
describe("abertura", () => {
  const themed = (theme: "nocturne" | "vivid", color = "#c07a86") =>
    area({
      appearance: {
        ...DEFAULT_APPEARANCE,
        art: null,
        cover: null,
        invitePhoto: null,
        page: { color, theme },
      },
    });
  let meta: HTMLMetaElement;
  beforeEach(() => {
    localStorage.clear();
    meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#f7f4ef";
    document.head.append(meta);
  });
  afterEach(() => {
    meta.remove();
    vi.unstubAllGlobals();
  });

  test("o loading fica o bastante para ser visto, e some depois da entrada", async () => {
    const { container } = render(<CustomerAreaScreen />);
    expect(screen.getByRole("status")).toHaveTextContent("Abrindo sua área...");
    await act(async () => undefined);
    // Os dados já vieram: a página espera a abertura, sem piscar.
    expect(screen.queryByRole("heading")).toBeNull();
    expect(await screen.findByRole("heading", { name: "Oi, Ana" })).toBeInTheDocument();
    expect(container.querySelector(".area-open")).toHaveAttribute("data-phase", "opening");
    await waitFor(() => expect(container.querySelector(".area-open")).toBeNull(), {
      timeout: 4_000,
    });
  });

  test("com menos movimento pedido, abre direto", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container } = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" }, { timeout: 500 });
    expect(container.querySelector(".area-open")).toBeNull();
  });

  // No iPhone a borda ficava branca em volta de uma página escura.
  test("as bordas do navegador ganham a cor da página, e voltam ao sair", async () => {
    customerArea.mockResolvedValue(themed("nocturne"));
    const { unmount } = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    const { paper } = areaColors({ color: "#c07a86", theme: "nocturne" });
    await waitFor(() => expect(meta.content).toBe(paper));
    // O Safari novo lê o fundo, e não a marca.
    expect(document.body.style.backgroundColor).not.toBe("");
    expect(document.documentElement.style.backgroundColor).toBe(
      document.body.style.backgroundColor,
    );
    unmount();
    expect(meta.content).toBe("#f7f4ef");
    expect(document.body.style.backgroundColor).toBe("");
  });

  test("no Vibrante a borda é a cor forte do topo", async () => {
    customerArea.mockResolvedValue(themed("vivid", "#2f5fae"));
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    // O título entra na tela um instante antes de a borda ser pintada: conferir
    // sem esperar falhou ao acaso no CI (2026-12-30).
    const { accent } = areaColors({ color: "#2f5fae", theme: "vivid" });
    await waitFor(() => expect(meta.content).toBe(accent));
  });

  // No iPhone a faixa da barra de baixo ficava branca numa página escura: o
  // Safari usa a cor do que está preso no rodapé (2026-12-30).
  test("a faixa de baixo do navegador tem a cor da página desde a entrada", async () => {
    customerArea.mockResolvedValue(themed("nocturne"));
    const { container } = render(<CustomerAreaScreen />);
    const edge = () => container.querySelector<HTMLElement>(".area-edge");
    expect(edge()).toBeNull();
    await screen.findByRole("heading", { name: "Oi, Ana" });
    const { paper } = areaColors({ color: "#c07a86", theme: "nocturne" });
    expect(edge()).toHaveStyle({ backgroundColor: paper });
  });

  test("na segunda visita o loading já nasce na cor dela, sem guardar quem é", async () => {
    customerArea.mockResolvedValue(themed("nocturne"));
    const first = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    await waitFor(() =>
      expect(Object.values({ ...localStorage })).toEqual([
        JSON.stringify({ color: "#c07a86", theme: "nocturne" }),
      ]),
    );
    first.unmount();
    customerArea.mockReturnValue(new Promise(() => undefined));
    const { container } = render(<CustomerAreaScreen />);
    expect(
      container.querySelector<HTMLElement>(".area-open")!.style.getPropertyValue("--area-paper"),
    ).toBe(areaColors({ color: "#c07a86", theme: "nocturne" }).paper);
    localStorage.setItem("avenly.area-look", '{"color":"url(x)","theme":"nocturne"}');
    expect(rememberedLook()).toBeNull();
  });

  test("link que não abre não fica preso no loading", async () => {
    customerArea.mockRejectedValue(failure(404));
    const { container } = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Este link não abre mais" });
    expect(container.querySelector(".area-open")).toBeNull();
  });
});

/** O visual que ela escolhe (D-265, 2026-12-30). */
describe("personalizar a página", () => {
  const theme = () =>
    document.querySelector(".area-enter [data-theme-area]")?.getAttribute("data-theme-area");
  const open = async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Personalizar esta página" }),
    );
    return within(screen.getByRole("dialog", { name: "Deixe com a sua cara" }));
  };

  test("explica, mostra na hora e salva só quando ela pede", async () => {
    chooseCustomerAreaLook.mockResolvedValue({ page: { color: "#c2506e", theme: "garden" } });
    render(<CustomerAreaScreen />);
    const panel = await open();
    expect(panel.getByText(/toda vez que você abrir, e o presente/u)).toBeVisible();
    await expectNoA11yViolations(screen.getByRole("dialog"));
    expect(panel.getByRole("button", { name: "Salvar" })).toBeDisabled();
    await userEvent.click(panel.getByRole("radio", { name: "Jardim" }));
    await userEvent.click(panel.getByRole("radio", { name: "Rosa" }));
    expect(theme()).toBe("garden");
    expect(chooseCustomerAreaLook).not.toHaveBeenCalled();
    await userEvent.click(panel.getByRole("button", { name: "Salvar" }));
    expect(chooseCustomerAreaLook).toHaveBeenCalledExactlyOnceWith({
      look: { color: "#c2506e", theme: "garden" },
      token: "codigo-da-ana",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(theme()).toBe("garden");
  });

  // A profissional quer o mesmo visual para todas (D-270, 2026-12-30).
  test("travado pela profissional: some o botão, e sobra só a foto se ela puder trocar", async () => {
    const locked = (heroPhoto: "business" | "customer") =>
      area({
        appearance: {
          ...DEFAULT_APPEARANCE,
          art: null,
          cover: null,
          customerLook: false,
          heroPhoto,
          invitePhoto: null,
        },
      });
    customerArea.mockResolvedValue(locked("business"));
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    expect(screen.queryByRole("button", { name: "Personalizar esta página" })).toBeNull();
    cleanup();
    customerArea.mockResolvedValue(locked("customer"));
    customerAreaPhoto.mockResolvedValue({ photo: null, source: "HIDDEN" });
    render(<CustomerAreaScreen />);
    const panel = await open();
    expect(panel.queryByRole("radio")).toBeNull();
    expect(panel.queryByRole("button", { name: "Salvar" })).toBeNull();
    expect(panel.getAllByText(/foto/iu)[0]).toBeVisible();
  });

  // Travada, ela ainda escolhe claro ou escuro (D-271, 2026-12-30).
  describe("dia e noite", () => {
    const at = (hour: number, theme: "atelier" | "nocturne" = "atelier") => {
      vi.setSystemTime(new Date(2027, 0, 5, hour));
      customerArea.mockResolvedValue(
        area({
          appearance: {
            ...DEFAULT_APPEARANCE,
            art: null,
            cover: null,
            customerLook: false,
            invitePhoto: null,
            page: { color: "#1c5a50", theme },
          },
        }),
      );
      return render(<CustomerAreaScreen />);
    };
    const sky = () => document.querySelector("[data-sky]")?.getAttribute("data-sky");
    const button = (version: "clara" | "escura") =>
      screen.findByRole("button", { name: `Mudar para a versão ${version}` });
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      localStorage.clear();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    test("sem escolha, segue o relógio do aparelho", async () => {
      for (const [hour, expected] of [
        [5, "night"],
        [6, "day"],
        [17, "day"],
        [18, "night"],
      ] as const) {
        at(hour);
        await button(expected === "day" ? "escura" : "clara");
        expect(sky()).toBe(expected);
        cleanup();
      }
    });

    test("o toque vale até ela trocar, e voltar ao que o relógio diz devolve o automático", async () => {
      const { container } = at(10);
      await userEvent.click(await button("escura"));
      expect(sky()).toBe("night");
      const { paper } = areaColors({ color: "#1c5a50", night: true, theme: "atelier" });
      await waitFor(() =>
        expect(container.querySelector(".area-edge")).toHaveStyle({ backgroundColor: paper }),
      );
      await expectNoA11yViolations(container);
      cleanup();
      at(11);
      await userEvent.click(await button("clara"));
      expect(sky()).toBe("day");
      cleanup();
      at(20);
      await button("clara");
      expect(sky()).toBe("night");
    });

    test("o Noturno que a profissional escolheu continua escuro de dia", async () => {
      at(12, "nocturne");
      await userEvent.click(await button("clara"));
      expect(sky()).toBe("day");
    });

    test("liberada para personalizar, não há sol nem lua", async () => {
      customerArea.mockResolvedValue(area());
      render(<CustomerAreaScreen />);
      await screen.findByRole("button", { name: "Personalizar esta página" });
      expect(screen.queryByRole("button", { name: /^Mudar para a versão/u })).toBeNull();
      expect(sky()).toBeUndefined();
    });
  });

  test("fechar sem salvar desfaz o que ela experimentou", async () => {
    render(<CustomerAreaScreen />);
    const panel = await open();
    await userEvent.click(panel.getByRole("radio", { name: "Noturno" }));
    expect(theme()).toBe("nocturne");
    await userEvent.keyboard("{Escape}");
    expect(theme()).toBe("atelier");
    expect(chooseCustomerAreaLook).not.toHaveBeenCalled();
  });

  // Gravar uma cópia do visual da profissional congelaria a página dela.
  test("voltar ao original volta a acompanhar a profissional", async () => {
    customerArea.mockResolvedValue(
      area({
        appearance: {
          ...DEFAULT_APPEARANCE,
          art: null,
          cover: null,
          invitePhoto: null,
          page: { color: "#c2506e", theme: "garden" },
        },
      }),
    );
    chooseCustomerAreaLook.mockResolvedValue({ page: DEFAULT_APPEARANCE.page });
    render(<CustomerAreaScreen />);
    const panel = await open();
    await userEvent.click(panel.getByRole("button", { name: "Voltar ao visual original" }));
    await userEvent.click(panel.getByRole("button", { name: "Salvar" }));
    expect(chooseCustomerAreaLook.mock.calls[0][0]).toMatchObject({ look: null });
    await waitFor(() => expect(theme()).toBe("atelier"));
  });

  test("falha ao salvar avisa e não perde a escolha", async () => {
    chooseCustomerAreaLook.mockRejectedValue(failure(0));
    render(<CustomerAreaScreen />);
    const panel = await open();
    await userEvent.click(panel.getByRole("radio", { name: "Vibrante" }));
    await userEvent.click(panel.getByRole("button", { name: "Salvar" }));
    expect(await panel.findByRole("alert")).toHaveTextContent("Tente de novo");
    expect(panel.getByRole("radio", { name: "Vibrante" })).toBeChecked();
  });
});
