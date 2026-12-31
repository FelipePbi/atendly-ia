// @vitest-environment jsdom
/**
 * Logo do negócio (D-252, 2026-12-30): envio, troca e retirada pela
 * profissional, e o que aparece no cartão, na área da cliente e no convite.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BffHttpError, type CustomerArea, DEFAULT_APPEARANCE } from "@/data";
import { CustomerAreaScreen } from "@/features/customer-area/CustomerAreaScreen";
import { LoyaltySetupScreen } from "@/features/loyalty/LoyaltySetupScreen";
import { logoBackground, LogoError, staysCutOut } from "@/features/loyalty/prepareLogo";
import { StampCard } from "@/features/loyalty/StampCard";
import { ReferralInviteScreen } from "@/features/referral/ReferralInviteScreen";
import { ReferralRewardScreen } from "@/features/referral/ReferralRewardScreen";

import { expectNoA11yViolations } from "./support/a11y";

const OLD = "data:image/jpeg;base64,b2xk";
const NEW = "data:image/jpeg;base64,bm92YQ==";

const loyalty = {
  appearance: vi.fn(),
  customerArea: vi.fn(),
  logo: vi.fn(),
  program: vi.fn(),
  referralInvitePage: vi.fn(),
  referralProgram: vi.fn(),
  removeLogo: vi.fn(),
  saveLogo: vi.fn(),
};
const listFeatures = vi.fn();
const router = { push: vi.fn(), replace: vi.fn() };
const { prepareLogo } = vi.hoisted(() => ({ prepareLogo: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/fidelidade",
  useRouter: () => router,
}));
vi.mock("@/shared/layout/ShellConfig", () => ({ useShellConfig: () => undefined }));
// O canvas não existe aqui: o preparo de verdade é conferido no navegador.
vi.mock("@/features/loyalty/prepareLogo", async (original) => ({
  ...(await original<object>()),
  prepareLogo,
}));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    features: { list: listFeatures },
    loyalty,
    serviceCatalog: { list: async () => ({ items: [] }) },
  }),
  useProductRuntime: () => ({
    session: {
      businessProfile: { businessName: "Studio Bella" },
      tenant: { name: "Studio" },
    },
  }),
}));
const { refreshFeatures } = await import("@/shared/runtime/features");

const program = {
  activatedAt: "2026-12-30T12:00:00.000Z",
  cardColor: "#993556",
  eligibleServiceIds: [],
  expiryNoticeDays: 30,
  id: "program-1",
  onTimeBonus: 1,
  reminderLine: true,
  reward: { amount: 20, kind: "DISCOUNT", name: "Desconto de R$ 20", serviceId: null },
  rewardValidDays: 90,
  stampsRequired: 10,
};
const image = (container: HTMLElement) =>
  container
    .querySelector(".loyalty-setup-preview .stamp-card img, .customer-area .stamp-card img")
    ?.getAttribute("src") ?? null;
/** Sem logo, a ilustração escolhida ocupa o lugar. */
const drawing = (container: HTMLElement) =>
  container.querySelector(".loyalty-setup-preview .lcard-emblem");
const pick = (name = "logo.png", type = "image/png") =>
  fireEvent.change(screen.getByLabelText("Arquivo da logo"), {
    target: { files: [new File(["x"], name, { type })] },
  });

async function openAppearance() {
  const view = render(<LoyaltySetupScreen />);
  await userEvent.click(await screen.findByRole("button", { name: "3. Aparência" }));
  await userEvent.click(screen.getByRole("tab", { name: "Logo" }));
  return view;
}

beforeEach(async () => {
  window.location.hash = "#codigo";
  listFeatures.mockResolvedValue({ enabled: ["LOYALTY", "REFERRAL"] });
  await refreshFeatures();
  loyalty.logo.mockResolvedValue({ logo: null });
  loyalty.appearance.mockResolvedValue({ ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null });
  loyalty.program.mockResolvedValue({ openCards: 0, program });
  loyalty.referralProgram.mockResolvedValue({ program: null });
  loyalty.saveLogo.mockImplementation(async (logo: string) => ({ logo }));
  loyalty.removeLogo.mockResolvedValue({ logo: null });
  prepareLogo.mockResolvedValue(NEW);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("a profissional", () => {
  test("escolhe a imagem e o cartão muda na hora, sem precisar salvar", async () => {
    const { container } = await openAppearance();
    expect(image(container)).toBeNull();
    expect(drawing(container)).toBeInTheDocument();
    pick();
    await screen.findByRole("button", { name: "Trocar logo" });
    expect(loyalty.saveLogo).toHaveBeenCalledExactlyOnceWith(NEW);
    expect(image(container)).toBe(NEW);
    expect(drawing(container)).toBeNull();
    await expectNoA11yViolations(container);
  });

  test("troca e tira; a ilustração volta ao cartão", async () => {
    loyalty.logo.mockResolvedValue({ logo: OLD });
    const { container } = await openAppearance();
    await waitFor(() => expect(image(container)).toBe(OLD));
    pick();
    await waitFor(() => expect(image(container)).toBe(NEW));
    await userEvent.click(screen.getByRole("button", { name: "Tirar" }));
    await waitFor(() => expect(drawing(container)).toBeInTheDocument());
    expect(loyalty.removeLogo).toHaveBeenCalledOnce();
  });

  test("imagem que não serve explica por quê, e a que estava fica", async () => {
    loyalty.logo.mockResolvedValue({ logo: OLD });
    prepareLogo.mockRejectedValueOnce(new LogoError("Esta imagem é pequena demais."));
    const { container } = await openAppearance();
    await waitFor(() => expect(image(container)).toBe(OLD));
    pick();
    expect(await screen.findByRole("alert")).toHaveTextContent("pequena demais");
    expect(loyalty.saveLogo).not.toHaveBeenCalled();
    expect(image(container)).toBe(OLD);
    // O mesmo arquivo de novo, agora aceito, tira o erro da tela.
    pick();
    await waitFor(() => expect(image(container)).toBe(NEW));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("internet que cai no envio não mostra logo que não foi salva", async () => {
    loyalty.saveLogo.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { container } = await openAppearance();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Escolher imagem" })).toBeEnabled(),
    );
    pick();
    expect(await screen.findByRole("alert")).toHaveTextContent("Tente de novo");
    expect(image(container)).toBeNull();
  });

  test("sem conseguir ler a logo, a montagem segue e dá para tentar de novo", async () => {
    loyalty.logo.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { container } = await openAppearance();
    loyalty.logo.mockResolvedValue({ logo: OLD });
    await userEvent.click(
      await screen.findByRole("button", { name: "Carregar a logo de novo" }),
    );
    await waitFor(() => expect(image(container)).toBe(OLD));
  });

  // A tela pedia a regra do cartão, que responde 404 a quem só tem a
  // indicação, e nunca abria (achado em 2026-12-30).
  test("só com o indique e ganhe, a recompensa abre e também tem a logo", async () => {
    listFeatures.mockResolvedValue({ enabled: ["REFERRAL"] });
    await refreshFeatures();
    loyalty.program.mockRejectedValue(
      new BffHttpError({ code: "NOT_FOUND", message: "x", requestId: "r", status: 404 }),
    );
    render(<ReferralRewardScreen />);
    expect(
      await screen.findByRole("button", { name: "Ligar indique e ganhe" }),
    ).toBeVisible();
    expect(screen.getByRole("group", { name: "Logo" })).toBeVisible();
    expect(loyalty.program).not.toHaveBeenCalled();
  });
});

describe("a cliente", () => {
  const area: CustomerArea = {
    appearance: { ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null },
    businessLogo: OLD,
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
    history: [],
    recap: null,
    referral: null,
    rewards: [],
    upcoming: [],
    whatsappNumber: null,
  };

  test("vê a logo no topo e no cartão, e no convite só se for a imagem dele", async () => {
    loyalty.customerArea.mockResolvedValue(area);
    const { container } = render(<CustomerAreaScreen />);
    await screen.findByRole("heading", { name: "Oi, Ana" });
    expect(container.querySelector("header .business-logo")).toHaveAttribute("src", OLD);
    expect(image(container)).toBe(OLD);
    await expectNoA11yViolations(container);
    cleanup();

    loyalty.referralInvitePage.mockResolvedValue({
      businessLogo: OLD,
      businessName: "Studio Bella",
      offer: "Desconto de R$ 20",
      page: DEFAULT_APPEARANCE.page,
      picture: { fit: "contain", image: OLD },
      shareCode: null,
      showName: true,
      whatsappNumber: null,
    });
    const invite = render(<ReferralInviteScreen />).container;
    await screen.findByRole("heading", { name: "Você ganhou um presente" });
    expect(invite.querySelector(".is-whole .area-photo")).toHaveAttribute("src", OLD);
    expect(invite.querySelector(".business-logo")).toBeNull();
  });

  test("imagem que não abre some, sem ícone quebrado", () => {
    const { container } = render(
      <StampCard
        businessName="Studio Bella"
        design={DEFAULT_APPEARANCE.card}
        logo={OLD}
        rewardName="Hidratação"
        stamps={1}
        stampsRequired={10}
      />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".lcard-title")).toBeInTheDocument();
  });
});

describe("fundo da logo recortada", () => {
  const pixels = (...groups: Array<[number, number, number, number]>) =>
    groups.flat();
  const HOLE = [0, 0, 0, 0] as [number, number, number, number];
  test.each([
    ["branca recortada", pixels([255, 255, 255, 255], HOLE), "#1f1f1f"],
    ["preta recortada", pixels([0, 0, 0, 255], HOLE), "#ffffff"],
    ["foto clara sem recorte", pixels([250, 250, 250, 255], [255, 255, 255, 255]), "#ffffff"],
    ["imagem vazia", pixels(HOLE, HOLE), "#ffffff"],
  ])("%s", (_label, data, background) => {
    expect(logoBackground(data)).toBe(background);
  });

  // D-273 (2026-12-30): a logo dourada em PNG ganhava uma caixa branca no cartão.
  test("recortada continua sem fundo; a muito clara e a inteira, não", () => {
    const gold: [number, number, number, number] = [176, 128, 40, 255];
    expect(staysCutOut(pixels(gold, HOLE))).toBe(true);
    expect(staysCutOut(pixels(gold, gold))).toBe(false);
    expect(staysCutOut(pixels([250, 250, 250, 255], HOLE))).toBe(false);
  });
});
