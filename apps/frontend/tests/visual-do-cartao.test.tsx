// @vitest-environment jsdom
/**
 * Visual do cartão e da página da cliente (D-254, 2026-12-30): as escolhas, a
 * leitura garantida em qualquer cor e o estúdio.
 */
import { existsSync, readFileSync } from "node:fs";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  AREA_THEMES,
  BffHttpError,
  CARD_ALIGNS,
  CARD_BACKDROPS,
  CARD_EMBLEMS,
  CARD_FOILS,
  CARD_FRAMES,
  CARD_LETTERINGS,
  CARD_SIZE_MAX,
  CARD_SIZE_MIN,
  cardDesignSchema,
  DEFAULT_APPEARANCE,
  STAMP_MARKS,
  STAMP_SHAPES,
} from "@/data";
import { AREA_COLORS, areaColors } from "@/features/customer-area/areaPalette";
import { untilLabel } from "@/features/customer-area/customerAreaCopy";
import { AppearanceScreen } from "@/features/loyalty/design/AppearanceScreen";
import { cardLayout } from "@/features/loyalty/design/cardLayout";
import { cardColors } from "@/features/loyalty/design/cardPalette";
import {
  CARD_PALETTES,
  CARD_TEMPLATES,
  matchingTemplate,
  surpriseLook,
} from "@/features/loyalty/design/cardTemplates";
import { visibleBox } from "@/features/loyalty/prepareLogo";
import { StampCard, stampColumns } from "@/features/loyalty/StampCard";
import { forget } from "@/shared/runtime/sessionMemory";
import { contrastRatio } from "@/shared/serviceColor";

import { expectNoA11yViolations } from "./support/a11y";

const loyalty = {
  appearance: vi.fn(),
  logo: vi.fn(),
  program: vi.fn(),
  removeArt: vi.fn(),
  removeCover: vi.fn(),
  removeInvitePhoto: vi.fn(),
  saveAppearance: vi.fn(),
  saveArt: vi.fn(),
  saveCover: vi.fn(),
  saveInvitePhoto: vi.fn(),
};
const listFeatures = vi.fn();
let search = "";
const router = { push: vi.fn(), replace: vi.fn() };
const { prepareArt, prepareCover } = vi.hoisted(() => ({
  prepareArt: vi.fn(),
  prepareCover: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/fidelidade/aparencia",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@/shared/layout/ShellConfig", () => ({ useShellConfig: () => undefined }));
vi.mock("@/features/loyalty/prepareLogo", async (original) => ({
  ...(await original<object>()),
  prepareArt,
  prepareCover,
}));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({ features: { list: listFeatures }, loyalty }),
  useProductRuntime: () => ({
    session: {
      businessProfile: { businessName: "Studio Bella" },
      tenant: { name: "Studio" },
    },
  }),
}));
const { refreshFeatures } = await import("@/shared/runtime/features");

/** Cores de quem escolhe qualquer uma, inclusive as que não ajudam. */
const HARD = ["#000000", "#ffffff", "#808080", "#ffe600", "#00ff66", "#ff00aa", "#c4657f", "#7f7f00", "#3355ff"];
const COVER = "data:image/jpeg;base64,Y2FwYQ==";
const ART = "data:image/png;base64,YXJ0ZQ==";

beforeEach(async () => {
  listFeatures.mockResolvedValue({ enabled: ["LOYALTY", "REFERRAL"] });
  await refreshFeatures();
  loyalty.appearance.mockResolvedValue({ ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null });
  loyalty.logo.mockResolvedValue({ logo: null });
  loyalty.saveAppearance.mockImplementation(async (input: object) => ({ ...input, art: null, cover: null, invitePhoto: null }));
  loyalty.saveCover.mockImplementation(async (cover: string) => ({ cover }));
  loyalty.removeCover.mockResolvedValue({ cover: null });
  prepareCover.mockResolvedValue(COVER);
  prepareArt.mockResolvedValue(ART);
  loyalty.saveArt.mockImplementation(async (art: string) => ({ art }));
  loyalty.removeArt.mockResolvedValue({ art: null });
  loyalty.saveInvitePhoto.mockImplementation(async (invitePhoto: string) => ({ invitePhoto }));
  loyalty.program.mockResolvedValue({ openCards: 0, program: null });
  search = "";
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("leitura em qualquer cor", () => {
  const cards = [
    ...CARD_TEMPLATES.map(({ look }) => ({ base: look.base, tint: look.tint })),
    ...CARD_PALETTES,
    ...HARD.map((base, index) => ({ base, tint: HARD[(index + 3) % HARD.length] })),
  ];
  test.each(CARD_FOILS)("cartão com metal %s", (foil) => {
    for (const { base, tint } of cards) {
      const colors = cardColors({ base, foil, tint });
      expect(contrastRatio(colors.ink, base), `tinta em ${base}`).toBeGreaterThanOrEqual(4.5);
      // Linha e título grande: 3 para 1.
      expect(contrastRatio(colors.line, base), `linha em ${base}`).toBeGreaterThanOrEqual(2.99);
      for (const stop of colors.text)
        expect(contrastRatio(stop, base), `título em ${base}`).toBeGreaterThanOrEqual(3);
      // A cursiva tem traço fino: lê como texto pequeno (D-255).
      for (const stop of cardColors({ base, foil, lettering: "script", tint }).text)
        expect(contrastRatio(stop, base), `cursiva em ${base}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // `undefined` é o modelo como a profissional vê; os outros, dia e noite (D-271).
  test.each(
    AREA_THEMES.flatMap((theme) =>
      [undefined, false, true].map((night) => ({ night, theme })),
    ),
  )("página $theme, noite: $night", ({ night, theme }) => {
    for (const color of [...AREA_COLORS.map(({ hex }) => hex), ...HARD]) {
      const area = areaColors({ color, night, theme });
      expect(contrastRatio(area.ink, area.paper), `tinta ${color}`).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(area.soft, area.paper), `apoio ${color}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(area.onAccent, area.accent), `botão ${color}`).toBeGreaterThanOrEqual(4.5);
      // No Vibrante os links usam a tinta; nos outros, o destaque.
      if (theme !== "vivid")
        expect(contrastRatio(area.accent, area.paper), `link ${color}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("os desenhos", () => {
  test("todo modelo é uma escolha válida, com nome próprio", () => {
    for (const { look, name } of CARD_TEMPLATES) {
      const design = { ...DEFAULT_APPEARANCE.card, ...look };
      expect(cardDesignSchema.safeParse(design).success, name).toBe(true);
      expect(matchingTemplate(design)).toBe(name);
    }
    expect(new Set(CARD_TEMPLATES.map(({ name }) => name)).size).toBe(CARD_TEMPLATES.length);
  });

  test("'Surpreenda-me' sempre dá um cartão válido", () => {
    for (let time = 0; time < 200; time += 1)
      expect(
        cardDesignSchema.safeParse({ ...DEFAULT_APPEARANCE.card, ...surpriseLook() }).success,
      ).toBe(true);
  });

  test("cada fundo, moldura e ilustração tem o arquivo que pede", () => {
    const masks = new Set<string>();
    const collect = (values: object) => {
      const { container } = render(
        <StampCard
          businessName="Studio Bella"
          design={{ ...DEFAULT_APPEARANCE.card, ...values }}
          rewardName="Hidratação"
          stamps={2}
          stampsRequired={6}
        />,
      );
      for (const [, file] of container.innerHTML.matchAll(/url\((?:&quot;)?(\/loyalty\/[^)&]+)/gu))
        masks.add(file);
      cleanup();
    };
    for (const backdrop of CARD_BACKDROPS) collect({ backdrop });
    for (const frame of CARD_FRAMES) collect({ frame });
    // "own" é a imagem dela, que não é arquivo nosso.
    for (const emblem of CARD_EMBLEMS) if (emblem !== "own") collect({ emblem });
    expect(masks.size).toBeGreaterThan(25);
    for (const file of [...masks, ...AREA_THEMES.map((theme) => `/loyalty/page-${theme}.webp`)])
      expect(existsSync(`public${file}`), file).toBe(true);
  });

  // Sem a regra ou sem o arquivo, a letra cai na reserva e ninguém percebe.
  test("cada letra baixada tem regra, arquivo e licença", () => {
    const tokens = readFileSync("src/shared/styles/tokens.css", "utf8");
    const sheet = readFileSync("src/shared/styles/avenly-card.css", "utf8");
    for (const [lettering, family, folder] of [
      ["refined", "Cormorant Garamond", "cormorant-garamond"],
      ["script", "Pinyon Script", "pinyon-script"],
    ]) {
      expect(sheet).toContain(`[data-lettering="${lettering}"]`);
      expect(sheet).toContain(`font-family: "${family}"`);
      const face = tokens.slice(tokens.indexOf(`font-family: "${family}"`));
      const file = /url\("(\/fonts\/[^"]+)"\)/u.exec(face)?.[1] ?? "";
      expect(file).toContain(folder);
      expect(readFileSync(`public${file}`).subarray(0, 4).toString()).toBe("wOF2");
      expect(existsSync(`public/fonts/${folder}/OFL.txt`)).toBe(true);
    }
  });

  test("todo formato aceita todo desenho", () => {
    for (const stampShape of STAMP_SHAPES)
      for (const stampMark of STAMP_MARKS) {
        const { container } = render(
          <StampCard
            businessName="Studio Bella"
            design={{ ...DEFAULT_APPEARANCE.card, stampMark, stampShape }}
            rewardName="x"
            stamps={1}
            stampsRequired={3}
          />,
        );
        expect(container.querySelector(".stamp.is-on .stamp-mark")?.childElementCount).toBeGreaterThan(0);
        cleanup();
      }
  });

  test("de 3 a 30 selos, cabem até 10 por linha em até 3 linhas", () => {
    for (let required = 3; required <= 30; required += 1) {
      const columns = stampColumns(required);
      expect(columns).toBeLessThanOrEqual(10);
      expect(Math.ceil(required / columns)).toBeLessThanOrEqual(3);
    }
  });
});

test("quanto falta para o horário, em palavras", () => {
  const now = new Date(2026, 11, 30, 23, 30);
  expect(untilLabel("2026-12-30", now)).toBe("hoje");
  expect(untilLabel("2026-12-31", now)).toBe("amanhã");
  expect(untilLabel("2027-01-15", now)).toBe("em 16 dias");
});

describe("estúdio", () => {
  const card = () => screen.getByRole("img", { name: "4 de 10 selos" });

  test("escolhe um modelo, muda uma parte e salva as duas coisas juntas", async () => {
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("radio", { name: "Vinho" }));
    await userEvent.click(screen.getByRole("tab", { name: "Selos" }));
    await userEvent.click(
      within(screen.getByRole("group", { name: "Formato" })).getByRole("radio", { name: "Coração" }),
    );
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    const vinho = CARD_TEMPLATES.find(({ name }) => name === "Vinho")!.look;
    expect(loyalty.saveAppearance).toHaveBeenCalledExactlyOnceWith({
      card: { ...DEFAULT_APPEARANCE.card, ...vinho, stampShape: "heart" },
      customerLook: true,
      heroPhoto: "business",
      invite: DEFAULT_APPEARANCE.invite,
      page: DEFAULT_APPEARANCE.page,
    });
    // Salvo: não há mais o que salvar.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Salvar visual" })).toBeDisabled(),
    );
    expect(card()).toBeVisible();
  });

  test("troca a letra em Textos", async () => {
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("tab", { name: "Textos" }));
    await userEvent.click(screen.getByRole("radio", { name: "Cursiva" }));
    expect(container.querySelector(".studio-stage .lcard")).toHaveAttribute(
      "data-lettering",
      "script",
    );
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({
      card: { lettering: "script" },
    });
  });

  test("as partes andam pelo teclado", async () => {
    render(<AppearanceScreen />);
    (await screen.findByRole("tab", { name: "Modelos" })).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Cores" })).toHaveFocus();
    expect(screen.getByRole("tabpanel", { name: "Cores" })).toBeVisible();
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Logo" })).toHaveFocus();
  });

  test("cor livre e título vazio", async () => {
    render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("tab", { name: "Cores" }));
    fireEvent.input(screen.getByLabelText("Cor do cartão"), { target: { value: "#ff00aa" } });
    await userEvent.click(screen.getByRole("tab", { name: "Textos" }));
    await userEvent.clear(screen.getByLabelText("Título"));
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Escreva o título");
    expect(loyalty.saveAppearance).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Título"), "Clube Bella");
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({
      card: { base: "#ff00aa", title: "Clube Bella" },
    });
  });

  test("internet que cai não perde o que ela montou", async () => {
    loyalty.saveAppearance.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("radio", { name: "Marfim" }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tente de novo");
    expect(screen.getByRole("radio", { name: "Marfim" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    await waitFor(() => expect(loyalty.saveAppearance).toHaveBeenCalledTimes(2));
  });

  test("página: modelo, cor do cartão e foto de capa, que grava na hora", async () => {
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("button", { name: "Área da cliente" }));
    await userEvent.click(screen.getByRole("radio", { name: "Noturno" }));
    await userEvent.click(screen.getByRole("button", { name: "Usar a cor do cartão" }));
    fireEvent.change(screen.getByLabelText("Arquivo da foto de capa"), {
      target: { files: [new File(["x"], "capa.jpg", { type: "image/jpeg" })] },
    });
    await screen.findByRole("button", { name: "Trocar foto de capa" });
    expect(loyalty.saveCover).toHaveBeenCalledExactlyOnceWith(COVER);
    expect(container.querySelector(".studio-phone .area-photo")).toHaveAttribute("src", COVER);
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({
      page: { color: DEFAULT_APPEARANCE.card.base, theme: "nocturne" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Tirar" }));
    await waitFor(() =>
      expect(container.querySelector(".studio-phone .area-photo")).toHaveAttribute(
        "src",
        "/loyalty/page-nocturne.webp",
      ),
    );
  });

  // D-263: a página pode abrir com a foto de cada cliente.
  test("foto do topo: a da cliente tira a do negócio, e grava a escolha", async () => {
    loyalty.appearance.mockResolvedValue({
      ...DEFAULT_APPEARANCE,
      art: null,
      cover: COVER,
      invitePhoto: null,
    });
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("button", { name: "Área da cliente" }));
    const picture = () => container.querySelector(".studio-phone .area-photo");
    expect(picture()).toHaveAttribute("src", COVER);
    await userEvent.click(screen.getByRole("button", { name: "Da cliente" }));
    expect(picture()).toHaveAttribute("src", "/loyalty/page-atelier.webp");
    expect(screen.queryByLabelText("Arquivo da foto de capa")).toBeNull();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({ heroPhoto: "customer" });
  });

  // Pedido de 2026-12-30 (D-270): há profissional que quer o mesmo visual para
  // todas as clientes.
  test("trava a personalização: explica o que muda e grava a escolha", async () => {
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("button", { name: "Área da cliente" }));
    const option = screen.getByRole("checkbox", {
      name: "Cada cliente pode mudar o visual dela",
    });
    expect(option).toBeChecked();
    expect(option).toHaveAccessibleDescription(/ponto de partida/);
    await userEvent.click(option);
    expect(option).toHaveAccessibleDescription(/Todas as clientes veem este visual/);
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({ customerLook: false });
  });

  test("só com o indique e ganhe, sobra a página e nada fala de cartão", async () => {
    listFeatures.mockResolvedValue({ enabled: ["REFERRAL"] });
    await refreshFeatures();
    render(<AppearanceScreen />);
    expect(await screen.findByRole("radio", { name: "Ateliê" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Cartão" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Usar a cor do cartão" })).toBeNull();
  });

  test("falha na leitura oferece tentar de novo", async () => {
    loyalty.appearance.mockRejectedValueOnce(
      new BffHttpError({ code: "X", message: "x", requestId: "r", status: 500 }),
    );
    render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("tab", { name: "Modelos" })).toBeVisible();
  });
});

/** Cartão sob medida (D-261, 2026-12-30). */
describe("textos, tamanhos e imagem dela", () => {
  const base = DEFAULT_APPEARANCE.card;
  const long = "Alongamento de cílios fio a fio com manutenção e hidratação profunda";
  const numbers = (style: object) =>
    Object.fromEntries(
      Object.entries(style).map(([name, value]) => [name, parseFloat(String(value))]),
    );

  // "Design de sobrancelha" encostava na moldura e nos cantos.
  test("prêmio, título e contador cabem em qualquer moldura, letra, lado e tamanho", () => {
    for (const frame of CARD_FRAMES)
      for (const lettering of CARD_LETTERINGS)
        for (const align of CARD_ALIGNS)
          for (const size of [CARD_SIZE_MIN, 100, CARD_SIZE_MAX])
            for (const rewardName of ["Um mimo", "Design de sobrancelha", "MEGAHAIR", long]) {
              const { reward, style, title } = cardLayout(
                {
                  ...base,
                  frame,
                  lettering,
                  sizes: { ...base.sizes, art: size, count: size, reward: size, title: size },
                  textAlign: align,
                },
                { businessName: "Studio Bella", hasArt: true, logo: "none", rewardName },
              );
              const at = numbers(style);
              const label = [frame, lettering, align, size, rewardName].join(" ");
              expect(reward.join(" "), label).toBe(rewardName);
              expect(title.join(" "), label).toBe(base.title);
              // A estimativa por letra é conferida contra a real no navegador.
              expect(at["--foot-left"], label).toBeGreaterThanOrEqual(7);
              expect(at["--foot-right"], label).toBeGreaterThanOrEqual(7);
              const room = 100 - at["--foot-left"] - at["--foot-right"];
              expect(at["--count-size"] * 9.6 + 12, label).toBeLessThanOrEqual(room + 0.1);
              expect(at["--reward-size"], label).toBeGreaterThan(1.5);
            }
  });

  // D-275 (2026-12-30): recortada, a logo encostava na moldura e no título.
  test("a logo tem espaço próprio em qualquer moldura, tamanho e altura", () => {
    for (const frame of CARD_FRAMES)
      for (const size of [CARD_SIZE_MIN, 100, CARD_SIZE_MAX])
        for (const logoDown of [0, 100])
          for (const logo of ["center", "side"] as const) {
            const { style } = cardLayout(
              { ...base, frame, logoDown, sizes: { ...base.sizes, logo: size } },
              { businessName: "Studio Bella", hasArt: true, logo, rewardName: "Um mimo" },
            );
            const at = numbers(style);
            const label = [frame, size, logoDown, logo].join(" ");
            expect(at["--logo-top"], label).toBeGreaterThanOrEqual(5);
            if (logo === "center") {
              expect(at["--logo-height"], label).toBeLessThanOrEqual(18);
              expect(at["--logo-width"], label).toBeLessThanOrEqual(
                100 - at["--art-left"] - at["--art-right"] + 0.1,
              );
              continue;
            }
            // No canto: não desce nos selos, e o título começa depois dela.
            expect(at["--logo-down"] + at["--logo-height"], label).toBeLessThanOrEqual(17.1);
            expect(at["--head-left"], label).toBeGreaterThan(at["--logo-top"] + at["--logo-width"]);
          }
  });

  test("o cartão mostra só o que ela deixou ligado, e o nome é marca d'água", () => {
    const show = (values: object) => {
      cleanup();
      return render(
        <StampCard
          businessName="Studio Bella"
          design={{ ...base, ...values }}
          rewardName="Hidratação"
          stamps={4}
          stampsRequired={10}
        />,
      ).container;
    };
    const all = show({});
    expect(all).toHaveTextContent("4 de 10 selos");
    expect(all).toHaveTextContent("Hidratação");
    expect(all.querySelector(".lcard-mark")).toHaveTextContent("Studio Bella");
    // Enfeite: quem ouve a tela não escuta o nome no meio do cartão.
    expect(all.querySelector(".lcard-mark")).toHaveAttribute("aria-hidden", "true");
    const none = show({ showCount: false, showName: false, showReward: false });
    expect(none.querySelector(".lcard-foot")).toBeNull();
    expect(none).not.toHaveTextContent("Studio Bella");
    // A contagem continua para quem ouve a tela.
    expect(screen.getByRole("img", { name: "4 de 10 selos" })).toBeVisible();
  });

  test("ela liga e desliga cada texto no estúdio", async () => {
    render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("tab", { name: "Textos" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "O prêmio" }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Nome do negócio, em marca d'água" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({
      card: { showCount: true, showName: false, showReward: false },
    });
  });

  test("tamanho e lado de cada parte, e a volta ao normal", async () => {
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("tab", { name: "Tamanhos" }));
    fireEvent.change(screen.getByRole("slider", { name: "Título" }), {
      target: { value: "150" },
    });
    await userEvent.click(
      within(screen.getByRole("group", { name: "Posição da imagem do topo" })).getByRole(
        "button",
        { name: "À esquerda" },
      ),
    );
    // Sem frase escrita, não há tamanho de frase para mudar.
    expect(screen.queryByRole("slider", { name: "Frase" })).toBeNull();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({
      card: { artAlign: "left", sizes: { ...base.sizes, title: 150 }, textAlign: "center" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao normal" }));
    expect(screen.getByRole("slider", { name: "Título" })).toHaveValue("100");
  });

  test("a logo tem tamanho, altura e lado, e volta ao normal sozinha", async () => {
    loyalty.logo.mockResolvedValue({ logo: "data:image/png;base64,bG9nbw==" });
    forget();
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("tab", { name: "Logo" }));
    const move = async (name: string, value: string) =>
      fireEvent.change(await screen.findByRole("slider", { name }), { target: { value } });
    await move("Tamanho", "140");
    await move("Descer", "40");
    await move("Para os lados", "20");
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({
      card: { logoAcross: 20, logoDown: 40, sizes: { ...base.sizes, logo: 140 } },
    });
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao normal" }));
    expect(screen.getByRole("slider", { name: "Tamanho" })).toHaveValue("100");
    expect(screen.getByRole("slider", { name: "Descer" })).toHaveValue("0");
    // No canto, o lado já é o lugar escolhido.
    await userEvent.click(screen.getByRole("radio", { name: /À esquerda/ }));
    expect(screen.queryByRole("slider", { name: "Para os lados" })).toBeNull();
  });

  test("a imagem dela entra no lugar da ilustração e resiste a trocar de modelo", async () => {
    const { container } = render(<AppearanceScreen />);
    const stage = () => container.querySelector(".studio-stage .lcard-own img");
    await userEvent.click(await screen.findByRole("tab", { name: "Ilustração" }));
    expect(screen.queryByRole("radio", { name: "Sua imagem" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Arquivo da imagem"), {
      target: { files: [new File(["x"], "logo.png", { type: "image/png" })] },
    });
    expect(await screen.findByRole("radio", { name: "Sua imagem" })).toBeChecked();
    expect(loyalty.saveArt).toHaveBeenCalledExactlyOnceWith(ART);
    expect(stage()).toHaveAttribute("src", ART);
    await userEvent.click(screen.getByRole("checkbox", { name: "Pintar com o metal do cartão" }));
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("tab", { name: "Modelos" }));
    await userEvent.click(screen.getByRole("radio", { name: "Vinho" }));
    expect(stage()).toHaveAttribute("src", ART);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance.mock.calls[0][0]).toMatchObject({
      card: { artTint: true, base: "#4a0d20", emblem: "own" },
    });
  });

  test("tirar a imagem devolve uma ilustração", async () => {
    loyalty.appearance.mockResolvedValue({
      ...DEFAULT_APPEARANCE,
      art: ART,
      card: { ...base, emblem: "own" },
      cover: null,
      invitePhoto: null,
    });
    const { container } = render(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole("tab", { name: "Ilustração" }));
    await userEvent.click(screen.getByRole("button", { name: "Tirar" }));
    await waitFor(() =>
      expect(container.querySelector(".studio-stage .lcard-emblem")).toBeInTheDocument(),
    );
    expect(screen.getByRole("radio", { name: "Peônia" })).toBeChecked();
  });

  // A logo no centro cobria a ilustração, e escolher outra parecia não funcionar.
  test("escolher uma ilustração tira a logo do centro", async () => {
    loyalty.logo.mockResolvedValue({ logo: COVER });
    const { container } = render(<AppearanceScreen />);
    await waitFor(() =>
      expect(container.querySelector(".studio-stage .lcard-logo")).toBeInTheDocument(),
    );
    await userEvent.click(screen.getByRole("tab", { name: "Ilustração" }));
    await userEvent.click(screen.getByRole("radio", { name: "Coroa" }));
    expect(container.querySelector(".studio-stage .lcard-logo")).toBeNull();
    expect(container.querySelector(".studio-stage .lcard-emblem")).toBeInTheDocument();
  });

  test("o endereço da Fidelidade abre direto na área da cliente", async () => {
    search = "parte=pagina";
    render(<AppearanceScreen />);
    expect(
      await screen.findByRole("button", { name: "Área da cliente" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("a prévia usa o prêmio e a meta de verdade", async () => {
    loyalty.program.mockResolvedValue({
      openCards: 0,
      program: { reward: { name: "Design de sobrancelha" }, stampsRequired: 8 },
    });
    const { container } = render(<AppearanceScreen />);
    await screen.findByRole("img", { name: "4 de 8 selos" });
    expect(container.querySelector(".studio-stage .lcard-reward")).toHaveTextContent(
      "Design de sobrancelha",
    );
  });

  test("a sobra transparente em volta da imagem sai", () => {
    // 4 por 3, com só dois pontos visíveis no meio.
    const pixels = new Uint8ClampedArray(4 * 3 * 4);
    for (const at of [5, 6]) pixels[at * 4 + 3] = 255;
    expect(visibleBox(pixels, 4)).toEqual({ height: 1, left: 1, top: 1, width: 2 });
    expect(visibleBox(new Uint8ClampedArray(16), 2)).toBeNull();
  });
});

/** O convite que a amiga recebe (D-262, 2026-12-30). */
describe("convite", () => {
  const open = async () => {
    search = "parte=convite";
    const view = render(<AppearanceScreen />);
    await screen.findByRole("region", { name: "Prévia do presente" });
    return view;
  };

  test("ela põe outra foto, esconde o nome e salva sem mexer no resto", async () => {
    const { container } = await open();
    expect(container.querySelector(".studio-phone .area-brand")).toHaveTextContent("Studio Bella");
    // Sem logo nem capa, essas opções não aparecem para dar em nada.
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Arquivo da foto do presente"), {
      target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] },
    });
    expect(await screen.findByRole("radio", { name: "Outra foto" })).toBeChecked();
    expect(container.querySelector(".studio-phone .area-photo")).toHaveAttribute("src", COVER);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Mostrar o nome do negócio no topo" }),
    );
    expect(container.querySelector(".studio-phone .area-brand")).toBeNull();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Salvar visual" }));
    expect(loyalty.saveAppearance).toHaveBeenCalledExactlyOnceWith({
      card: DEFAULT_APPEARANCE.card,
      customerLook: true,
      heroPhoto: "business",
      invite: { picture: "own", showName: false },
      page: DEFAULT_APPEARANCE.page,
    });
  });

  test("a logo aparece inteira, e não cortada como foto", async () => {
    loyalty.logo.mockResolvedValue({ logo: COVER });
    const { container } = await open();
    await userEvent.click(await screen.findByRole("radio", { name: "Logo" }));
    expect(container.querySelector(".studio-phone .area-window")).toHaveClass("is-whole");
  });

  test("sem o indique e ganhe, não há convite para personalizar", async () => {
    listFeatures.mockResolvedValue({ enabled: ["LOYALTY"] });
    await refreshFeatures();
    search = "parte=convite";
    render(<AppearanceScreen />);
    await screen.findByRole("tab", { name: "Modelos" });
    expect(screen.queryByRole("button", { name: "Presente" })).toBeNull();
  });
});

// 30/12/2026: no iPhone, uma ponta do fundo aparecia fora da curva em cada
// quina. O Safari corta o que se mexe pelo retângulo do cartão, então o fundo e
// o brilho ficam dentro de um recorte parado, que corta pela curva.
describe("quinas do cartão no iPhone", () => {
  const css = readFileSync("src/shared/styles/avenly-card.css", "utf8").replace(/\r/g, "");
  const card = (backdrop: (typeof CARD_BACKDROPS)[number]) =>
    render(
      <StampCard
        animated
        businessName="Studio Bella"
        design={{ ...DEFAULT_APPEARANCE.card, backdrop }}
        rewardName="Design"
        stamps={2}
        stampsRequired={10}
      />,
    ).container;

  test("todo fundo que se mexe fica dentro do recorte", () => {
    for (const backdrop of CARD_BACKDROPS) {
      const container = card(backdrop);
      const moving = container.querySelectorAll(".lcard-texture, .lcard-backdrop");
      for (const layer of moving)
        expect(layer.parentElement, backdrop).toHaveClass("lcard-ground");
      expect(container.querySelector(".lcard > .lcard-gleam")).not.toBeNull();
      cleanup();
    }
  });

  test("o recorte segue a curva e não se mexe", () => {
    const rule = /\.lcard-ground,\n\.lcard-gleam \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("\n  clip-path: inset(0 round var(--card-radius));");
    expect(rule).not.toMatch(/transform|animation/);
    expect(css).not.toMatch(/\.lcard::after/);
  });
});
