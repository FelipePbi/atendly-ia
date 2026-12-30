// @vitest-environment jsdom
/**
 * Área da cliente (D-247): a página que ela abre pelo link pessoal. Só mostra;
 * o que mexe na agenda abre o WhatsApp com a mensagem pronta.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BffHttpError, type CustomerArea, DEFAULT_APPEARANCE } from "@/data";
import { CustomerAreaScreen } from "@/features/customer-area/CustomerAreaScreen";
import { sceneProgress } from "@/features/customer-area/useAreaMotion";

import { expectNoA11yViolations } from "./support/a11y";

const customerArea = vi.fn();
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({ loyalty: { customerArea } }),
}));

const area = (extra: Partial<CustomerArea> = {}): CustomerArea => ({
  appearance: { ...DEFAULT_APPEARANCE, cover: null },
  businessLogo: null,
  businessName: "Studio Bella",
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
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("indique uma amiga (D-249)", () => {
  const referral = {
    came: 2,
    friendOffer: "Desconto de R$ 20",
    inviteUrl: "https://app.exemplo.com/i#K7M2P9QX4T",
    referrerOffer: "Desconto de R$ 20",
    shareCode: "ANA4821",
  };

  test("mostra a oferta e quantas vieram, e o convite não leva o link dela", async () => {
    customerArea.mockResolvedValue(area({ referral }));
    const { container } = render(<CustomerAreaScreen />);
    expect(
      await screen.findByText(/2 amigas já vieram pelo seu convite/u),
    ).toBeVisible();
    const href = screen
      .getByRole("link", { name: "Convidar pelo WhatsApp" })
      .getAttribute("href");
    const message = new URL(href ?? "").searchParams.get("text");
    expect(message).toContain("https://app.exemplo.com/i#K7M2P9QX4T");
    expect(message).not.toContain("codigo-da-ana");
    // Boca a boca: o código aparece na tela e vai junto na mensagem.
    expect(screen.getByText("ANA4821")).toBeVisible();
    expect(message).toContain("diga o código ANA4821");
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
    expect(screen.queryAllByRole("button")).toEqual([]);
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
    expect(observers).toHaveLength(0);
  });

  test("com suporte, toda cena recebe os três números, até o zero", async () => {
    withObserver();
    const { container } = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    expect(root(container).dataset.motion).toBe("on");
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
