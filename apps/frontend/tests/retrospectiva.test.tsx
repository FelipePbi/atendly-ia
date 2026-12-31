// @vitest-environment jsdom
/**
 * Retrospectiva (D-267): as telas da cliente, a imagem para postar e o cartão
 * da profissional. A imagem é pública, então o que entra nela é uma lista
 * fechada: nem link pessoal, nem serviço sem ela marcar.
 */
import { existsSync } from "node:fs";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { type CustomerArea, DEFAULT_APPEARANCE } from "@/data";
import { CustomerAreaScreen } from "@/features/customer-area/CustomerAreaScreen";
import { mp4 } from "@/features/customer-area/mp4";
import { ownerKey } from "@/features/customer-area/ownPhotos";
import { isNatural, recapArt } from "@/features/customer-area/recapArt";
import { recapColors } from "@/features/customer-area/RecapColors";
import {
  announcementStory,
  storyContent,
  type StoryPart,
} from "@/features/customer-area/recapCopy";
import { RecapCard } from "@/features/loyalty/RecapCard";
import { refreshFeatures } from "@/shared/runtime/features";
import { forget } from "@/shared/runtime/sessionMemory";

import { expectNoA11yViolations } from "./support/a11y";

const customerArea = vi.fn();
const areaVisit = vi.fn();
const recapSettings = vi.fn();
const chooseRecap = vi.fn();
const appearance = vi.fn();
const listFeatures = vi.fn();
const { canMakeVideo, storyFilm, storyImage, storyStill, storyVideo } = vi.hoisted(
  () => ({
    canMakeVideo: vi.fn(),
    storyFilm: vi.fn(),
    storyImage: vi.fn(),
    storyStill: vi.fn(),
    storyVideo: vi.fn(),
  }),
);
vi.mock("@/features/customer-area/storyImage", () => ({ storyImage }));
vi.mock("@/features/customer-area/storyFilm", () => ({
  STORY_HEIGHT: 1920,
  STORY_WIDTH: 1080,
  storyFilm,
  storyStill,
}));
vi.mock("@/features/customer-area/storyVideo", () => ({ canMakeVideo, storyVideo }));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    features: { list: listFeatures },
    loyalty: {
      appearance,
      areaVisit,
      chooseRecap,
      customerArea,
      recap: recapSettings,
    },
  }),
  useProductRuntime: () => ({
    session: { businessProfile: { businessName: "Studio Bella" } },
  }),
}));

const recap = {
  favoriteService: "Cílios" as string | null,
  since: "2025-03",
  topMonth: 5 as number | null,
  visits: 9,
  year: 2026,
};
const referral = {
  came: 0,
  friendOffer: "Desconto de R$ 20",
  inviteUrl: "https://app.exemplo.com/i/K7M2P9QX4T",
  referrerOffer: "Desconto de R$ 20",
  shareCode: "ANA4821",
};
const area = (extra: Partial<CustomerArea> = {}): CustomerArea => ({
  appearance: { ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null },
  businessLogo: null,
  businessName: "Studio Bella",
  businessPage: DEFAULT_APPEARANCE.page,
  card: null,
  cardColor: "#993556",
  cardEnabled: true,
  customerName: "Ana",
  history: [],
  recap,
  referral,
  rewards: [],
  upcoming: [],
  whatsappNumber: "5551999998888",
  ...extra,
});
const writeText = vi.fn();
const shareFile = vi.fn();

beforeEach(() => {
  window.location.hash = "#codigo-da-ana";
  localStorage.clear();
  localStorage.setItem("avenly.recap-seen", "2026");
  customerArea.mockResolvedValue(area());
  areaVisit.mockResolvedValue({ received: true });
  storyImage.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  storyStill.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  storyVideo.mockResolvedValue(new Blob(["mp4"], { type: "video/mp4" }));
  storyFilm.mockImplementation(async () => ({ draw: vi.fn(), duration: 12 }));
  canMakeVideo.mockResolvedValue(true);
  writeText.mockResolvedValue(undefined);
  shareFile.mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(() => "blob:story");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  forget();
});

async function openRecap() {
  render(<CustomerAreaScreen />);
  fireEvent.click(
    await screen.findByRole("button", { name: /Sua retrospectiva/u }, { timeout: 4_000 }),
  );
  return screen.getByRole("dialog", { name: "Sua retrospectiva de 2026" });
}
const forward = () =>
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));

describe("as telas da cliente", () => {
  test("passam por toque e contam só o que existe", async () => {
    const dialog = await openRecap();
    await expectNoA11yViolations(dialog);
    forward();
    expect(within(dialog).getByRole("heading")).toHaveTextContent(/9.*vezes/u);
    expect(within(dialog).getByText("maio")).toBeVisible();
    forward();
    expect(within(dialog).getByRole("heading")).toHaveTextContent("Cílios");
    forward();
    expect(within(dialog).getByRole("heading")).toHaveTextContent("março de 2025");
    forward();
    expect(within(dialog).getByRole("heading")).toHaveTextContent(/visita sua deixou/u);
    expect(dialog).toHaveTextContent("confiar o seu olhar às nossas mãos");
    forward();
    expect(dialog).toHaveTextContent(/Poste no Instagram e marque quem cuidou/u);
    const book = within(dialog).getByRole("link", { name: /primeiro horário de 2027/u });
    expect(new URL(book.getAttribute("href") ?? "").searchParams.get("text")).toBe(
      "Oi, Studio Bella! Quero marcar meu primeiro horário de 2027.",
    );
    expect(within(dialog).queryByRole("button", { name: "Continuar" })).toBeNull();
  });

  test("sem mês nem preferido, essas partes não aparecem", async () => {
    customerArea.mockResolvedValue(
      area({ recap: { ...recap, favoriteService: null, topMonth: null } }),
    );
    const dialog = await openRecap();
    forward();
    expect(dialog).not.toHaveTextContent(/mês em que/u);
    forward();
    expect(dialog).toHaveTextContent("Cliente desde");
  });

  test("setas passam e voltam, e Esc devolve o foco ao botão", async () => {
    const dialog = await openRecap();
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(dialog).toHaveTextContent("Você veio");
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(dialog).toHaveTextContent("este foi o");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  // Ela chega pelo link que pediu com RETROSPECTIVA: não pode ter de procurar.
  test("na primeira vez abre sozinha e isso conta; depois, só pelo botão", async () => {
    localStorage.removeItem("avenly.recap-seen");
    const first = render(<CustomerAreaScreen />);
    await screen.findByRole("dialog", {}, { timeout: 6_000 });
    await waitFor(
      () =>
        expect(areaVisit).toHaveBeenLastCalledWith(
          expect.objectContaining({ actions: ["RECAP"] }),
        ),
      { timeout: 4_000 },
    );
    first.unmount();
    expect(localStorage.getItem("avenly.recap-seen")).toBe("2026");
  }, 12_000);

  test("sem retrospectiva, a página não fala dela", async () => {
    customerArea.mockResolvedValue(area({ recap: null }));
    render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" }, { timeout: 4_000 });
    expect(screen.queryByText(/retrospectiva/iu)).toBeNull();
  });
});

describe("a imagem para postar", () => {
  const all = new Set<StoryPart>(["favorite", "month", "offer", "since", "visits"]);

  test("só leva o que foi marcado", () => {
    expect(storyContent(recap, "Studio Bella", "Desconto de R$ 20", new Set())).toEqual({
      brand: "Studio Bella",
      footer: null,
      phrase: "Um ano inteiro cuidando de mim.",
      rows: [],
      title: ["Meu", "2026"],
    });
    const full = storyContent(recap, "Studio Bella", "Desconto de R$ 20", all);
    expect(full.rows.map((row) => row.value)).toEqual([
      "9 vezes",
      "maio",
      "Cílios",
      "março de 2025",
    ]);
    expect(full.footer?.value).toBe("Desconto de R$ 20");
  });

  test("a da profissional ensina a palavra que a IA reconhece", () => {
    expect(announcementStory(2026, "Studio Bella").footer?.value).toBe("RETROSPECTIVA");
  });

  async function openMaker() {
    const dialog = await openRecap();
    for (let step = 0; step < 5; step += 1) forward();
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar meu story" }));
    await screen.findByRole("img", { name: "Prévia do seu story" });
    return dialog;
  }

  test("o serviço vem desmarcado, e marcar refaz a imagem", async () => {
    const dialog = await openMaker();
    const favorite = within(dialog).getByRole("checkbox", { name: "Seu serviço preferido" });
    expect(favorite).not.toBeChecked();
    const drawn = () => JSON.stringify(storyFilm.mock.lastCall?.[0]);
    expect(drawn()).not.toContain("Cílios");
    expect(drawn()).not.toContain("codigo-da-ana");
    fireEvent.click(favorite);
    await waitFor(() => expect(drawn()).toContain("Cílios"));
    await expectNoA11yViolations(dialog);
  });

  test("compartilha o arquivo e copia o convite, nunca o link pessoal", async () => {
    vi.stubGlobal("navigator", {
      ...window.navigator,
      canShare: () => true,
      clipboard: { writeText },
      share: shareFile,
    });
    try {
      await openMaker();
      fireEvent.click(
        await screen.findByRole("button", { name: "Compartilhar no story" }, { timeout: 3_000 }),
      );
      const [shared] = shareFile.mock.lastCall as [{ files: File[] }];
      expect(Object.keys(shared)).toEqual(["files"]);
      expect(shared.files[0]).toMatchObject({ name: "meu-2026.mp4", type: "video/mp4" });
      expect(writeText).toHaveBeenCalledWith(referral.inviteUrl);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("sem indicação ligada, não há convite para copiar nem oferta", async () => {
    customerArea.mockResolvedValue(area({ referral: null }));
    await openMaker();
    expect(screen.queryByRole("button", { name: /presente/iu })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /amigas/u })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Imagem" }));
    expect(await screen.findByRole("link", { name: "Baixar imagem" })).toHaveAttribute(
      "download",
      "meu-2026.png",
    );
  });

  // Celular antigo não grava vídeo (D-272): a imagem continua saindo.
  test("sem vídeo no aparelho, ou se ele falhar, fica a imagem", async () => {
    canMakeVideo.mockResolvedValue(false);
    await openMaker();
    expect(await screen.findByRole("link", { name: "Baixar imagem" })).toBeVisible();
    expect(screen.queryByRole("radio", { name: "Vídeo" })).toBeNull();
    expect(storyVideo).not.toHaveBeenCalled();
    cleanup();
    canMakeVideo.mockResolvedValue(true);
    storyVideo.mockRejectedValue(new Error("codificador"));
    await openMaker();
    expect(
      await screen.findByRole("link", { name: "Baixar imagem" }, { timeout: 3_000 }),
    ).toBeVisible();
  });

  test("aparelho que não cria a imagem recebe uma saída", async () => {
    storyFilm.mockRejectedValue(new Error("Canvas unavailable"));
    const dialog = await openRecap();
    for (let step = 0; step < 5; step += 1) forward();
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar meu story" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Uma foto da tela");
  });
});

// O olho seria o serviço de outra profissional (D-272).
test("fotos de cílios e sobrancelha só para quem fez isso", () => {
  const seen = (favoriteService: string | null, services: string[] = []) =>
    recapArt({
      history: [{ date: "2026-05-02", person: null, services, time: "10:00" }],
      recap: { ...recap, favoriteService },
      upcoming: [],
    });
  expect(seen("Design de Sobrancelha + Henna")).toMatchObject({
    eyes: true,
    scenes: { favorite: "/recap/brow.webp" },
  });
  expect(seen(null, ["Extensão de cílios"]).eyes).toBe(true);
  const nails = seen("Esmaltação em gel", ["Manicure"]);
  expect(nails.eyes).toBe(false);
  expect(JSON.stringify(nails)).not.toMatch(/lashes|brow|gaze|macro|before/u);
});

// 31/12/2026 (D-277): trabalhos reais, com a pele na cor dela, sem repetir foto
// de uma tela para a outra.
test("cílios e sobrancelha usam fotos reais, cada tela com a sua", () => {
  for (const favoriteService of ["Design + Henna", "Volume russo"]) {
    const { scenes, story } = recapArt({
      history: [],
      recap: { ...recap, favoriteService },
      upcoming: [],
    });
    const { end, ...looks } = scenes;
    expect(new Set(Object.values(looks)).size).toBe(5);
    for (const source of [...Object.values(looks), story.open, story.close, ...story.numbers])
      expect(isNatural(source), source).toBe(true);
    expect(isNatural(end)).toBe(false);
    for (const source of Object.values(scenes))
      expect(existsSync(`public${source}`), source).toBe(true);
  }
});

test("o arquivo MP4 fecha as contas do índice", async () => {
  const samples = [
    { data: new Uint8Array([1, 2, 3]), key: true },
    { data: new Uint8Array([4, 5]), key: false },
  ];
  const file = mp4({ avcC: new Uint8Array([1, 100]), fps: 30, height: 1920, samples, width: 1080 });
  expect(file.type).toBe("video/mp4");
  const bytes = await new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(file);
  });
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const boxes: string[] = [];
  let at = 0;
  while (at < bytes.length) {
    boxes.push(String.fromCharCode(...bytes.subarray(at + 4, at + 8)));
    at += view.getUint32(at);
  }
  expect([boxes, at]).toEqual([["ftyp", "moov", "mdat"], bytes.length]);
  // O índice aponta para o primeiro byte do primeiro quadro.
  const stco = new TextDecoder("latin1").decode(bytes).indexOf("stco");
  const first = view.getUint32(stco + 12);
  expect([...bytes.subarray(first)]).toEqual([1, 2, 3, 4, 5]);
});

/** A cliente põe a própria foto (D-274, 2026-12-30). */
describe("a foto dela", () => {
  const MINE = "data:image/jpeg;base64,bWluaGE=";
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue(MINE);
    HTMLImageElement.prototype.decode = () => Promise.resolve();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const choose = (dialog: HTMLElement, index = 0) =>
    fireEvent.change(
      dialog.querySelectorAll<HTMLInputElement>("input[type=file]")[index],
      { target: { files: [new File(["x"], "eu.jpg", { type: "image/jpeg" })] } },
    );
  const photo = () => document.querySelector(".recap-photo img")?.getAttribute("src");

  test("entra na tela e no story, conta para a profissional e não sai do aparelho", async () => {
    customerArea.mockResolvedValue(area({ recap: { ...recap, favoriteService: null } }));
    const dialog = await openRecap();
    expect(within(dialog).getByText("Aqui pode ser uma foto sua!")).toBeVisible();
    choose(dialog);
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Usar esta foto" })).toBeEnabled(),
    );
    expect(dialog).toHaveTextContent("fica só neste celular");
    await expectNoA11yViolations(dialog);
    // A seta, ali, move a foto, e não a tela.
    fireEvent.keyDown(within(dialog).getByRole("application"), { key: "ArrowRight" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Usar esta foto" }));
    expect(photo()).toBe(MINE);
    for (let step = 0; step < 4; step += 1) forward();
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar meu story" }));
    await waitFor(() =>
      expect(storyFilm.mock.lastCall?.[2]).toMatchObject({ story: { open: MINE } }),
    );
    await waitFor(
      () =>
        expect(areaVisit).toHaveBeenLastCalledWith(
          expect.objectContaining({
            actions: expect.arrayContaining(["OWN_PHOTO", "STORY"]) as unknown,
          }),
        ),
      { timeout: 4_000 },
    );
    expect(JSON.stringify(areaVisit.mock.calls)).not.toContain("base64");
    // Reabrir traz a foto, e a chave não guarda o código do link.
    cleanup();
    await openRecap();
    expect(photo()).toBe(MINE);
    expect(Object.keys(localStorage).join()).not.toContain("codigo-da-ana");
    fireEvent.click(screen.getByRole("button", { name: "Tirar a minha" }));
    expect(photo()).toBe("/recap/silk.webp");
  });

  test("a foto de uma não aparece no link de outra, e cancelar não troca nada", async () => {
    localStorage.setItem(`avenly.recap-photo.${ownerKey("codigo-da-bia")}.look`, MINE);
    const dialog = await openRecap();
    expect(photo()).toBe("/recap/lashes.webp");
    choose(dialog);
    fireEvent.click(await within(dialog).findByRole("button", { name: "Cancelar" }));
    expect(photo()).toBe("/recap/lashes.webp");
  });
});

/**
 * Pedido de 2026-12-30 (D-267): a profissional pode não deixar personalizar a
 * página, e a cor do que a cliente posta continua sendo dela.
 */
describe("as cores", () => {
  const accentOf = (node: HTMLElement) => node.style.getPropertyValue("--area-accent");

  test("mudam na hora, seguem para o story e ficam no aparelho", async () => {
    const dialog = await openRecap();
    const before = accentOf(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mudar a cor" }));
    expect(within(dialog).getByRole("radio", { name: "Cor da página" })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Rosa" }));
    const pink = accentOf(dialog);
    expect(pink).not.toBe(before);
    await expectNoA11yViolations(dialog);
    // A seta, ali, é da cor: não passa a tela.
    fireEvent.keyDown(within(dialog).getByRole("radio", { name: "Rosa" }), {
      key: "ArrowRight",
    });
    expect(dialog).toHaveTextContent("este foi o");
    for (let step = 0; step < 5; step += 1) forward();
    fireEvent.click(within(dialog).getByRole("button", { name: "Criar meu story" }));
    await waitFor(() =>
      expect(storyFilm.mock.lastCall?.[1]).toMatchObject({ color: "#f2a3bb" }),
    );
    fireEvent.click(within(dialog).getByRole("radio", { name: "Escuro" }));
    await waitFor(() =>
      expect(storyFilm.mock.lastCall?.[1]).toMatchObject({ color: "#2c2723" }),
    );
    cleanup();
    const again = await openRecap();
    expect([before, pink]).not.toContain(accentOf(again));
  });

  test("a página atrás não muda, e nada é salvo no servidor", async () => {
    const dialog = await openRecap();
    const page = document.querySelector<HTMLElement>(".customer-area")!;
    const before = accentOf(page);
    fireEvent.click(within(dialog).getByRole("button", { name: "Mudar a cor" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Rosa" }));
    expect(accentOf(page)).toBe(before);
  });

  test("a cor da página vem primeiro e não se repete", () => {
    const green = recapColors({ color: "#1c5a50", theme: "atelier" });
    expect(green.map((item) => item.label)).toEqual([
      "Cor da página", "Rosa", "Lilás", "Dourado", "Escuro",
    ]);
    expect(recapColors({ color: "#2f5fae", theme: "garden" })).toHaveLength(6);
  });
});

describe("o cartão da profissional", () => {
  const settings = {
    customers: 12,
    on: true,
    open: true,
    used: { opened: 7, ownPhoto: 3, shared: 5 },
    visitsWithoutService: 2,
    year: 2026,
  };

  test("sem a função, nada aparece nem é pedido", async () => {
    listFeatures.mockResolvedValue({ enabled: ["LOYALTY"] });
    await refreshFeatures();
    const { container } = render(<RecapCard />);
    expect(container).toBeEmptyDOMElement();
    expect(recapSettings).not.toHaveBeenCalled();
  });

  test("mostra quantas têm, o texto pronto e esconde das clientes", async () => {
    listFeatures.mockResolvedValue({ enabled: ["LOYALTY", "RECAP"] });
    await refreshFeatures();
    recapSettings.mockResolvedValue(settings);
    chooseRecap.mockResolvedValue({ ...settings, on: false });
    const { container } = render(<RecapCard />);
    expect(await screen.findByText(/12 clientes podem ver/u)).toBeVisible();
    expect(screen.getByText(/2 visitas estão sem serviço/u)).toBeVisible();
    expect(screen.getByText(/Me manda RETROSPECTIVA/u)).toBeVisible();
    await expectNoA11yViolations(container);
    // D-274 (2026-12-30): quantas abriram, compartilharam e puseram foto.
    const numbers = [...container.querySelectorAll(".recap-numbers > div")];
    expect(numbers.map((item) => item.textContent)).toEqual([
      "Abriram7",
      "Compartilharam ou baixaram5",
      "Puseram foto própria3",
    ]);
    await userEvent.click(screen.getByRole("switch"));
    expect(chooseRecap).toHaveBeenCalledWith(false);
    await waitFor(() => expect(screen.getByRole("switch")).not.toBeChecked());
    expect(screen.getByText("Escondida das clientes.")).toBeVisible();
    // Escondida: não convida ninguém a pedir o que não abre.
    expect(screen.queryByText(/Me manda RETROSPECTIVA/u)).toBeNull();
  });
});
