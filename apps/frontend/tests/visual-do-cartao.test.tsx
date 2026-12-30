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
  CARD_BACKDROPS,
  CARD_EMBLEMS,
  CARD_FOILS,
  CARD_FRAMES,
  cardDesignSchema,
  DEFAULT_APPEARANCE,
  STAMP_MARKS,
  STAMP_SHAPES,
} from "@/data";
import { AREA_COLORS, areaColors } from "@/features/customer-area/areaPalette";
import { untilLabel } from "@/features/customer-area/customerAreaCopy";
import { AppearanceScreen } from "@/features/loyalty/design/AppearanceScreen";
import { cardColors } from "@/features/loyalty/design/cardPalette";
import {
  CARD_PALETTES,
  CARD_TEMPLATES,
  matchingTemplate,
  surpriseLook,
} from "@/features/loyalty/design/cardTemplates";
import { StampCard, stampColumns } from "@/features/loyalty/StampCard";
import { contrastRatio } from "@/shared/serviceColor";

import { expectNoA11yViolations } from "./support/a11y";

const loyalty = {
  appearance: vi.fn(),
  logo: vi.fn(),
  removeCover: vi.fn(),
  saveAppearance: vi.fn(),
  saveCover: vi.fn(),
};
const listFeatures = vi.fn();
const router = { push: vi.fn(), replace: vi.fn() };
const { prepareCover } = vi.hoisted(() => ({ prepareCover: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/fidelidade/aparencia",
  useRouter: () => router,
}));
vi.mock("@/shared/layout/ShellConfig", () => ({ useShellConfig: () => undefined }));
vi.mock("@/features/loyalty/prepareLogo", async (original) => ({
  ...(await original<object>()),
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

beforeEach(async () => {
  listFeatures.mockResolvedValue({ enabled: ["LOYALTY", "REFERRAL"] });
  await refreshFeatures();
  loyalty.appearance.mockResolvedValue({ ...DEFAULT_APPEARANCE, cover: null });
  loyalty.logo.mockResolvedValue({ logo: null });
  loyalty.saveAppearance.mockImplementation(async (input: object) => ({ ...input, cover: null }));
  loyalty.saveCover.mockImplementation(async (cover: string) => ({ cover }));
  loyalty.removeCover.mockResolvedValue({ cover: null });
  prepareCover.mockResolvedValue(COVER);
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

  test.each(AREA_THEMES)("página %s", (theme) => {
    for (const color of [...AREA_COLORS.map(({ hex }) => hex), ...HARD]) {
      const area = areaColors({ color, theme });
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
    for (const emblem of CARD_EMBLEMS) collect({ emblem });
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
    await userEvent.click(await screen.findByRole("button", { name: "Página da cliente" }));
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
