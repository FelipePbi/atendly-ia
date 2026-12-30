// @vitest-environment jsdom
/**
 * Indique e ganhe (D-249): recompensa, perguntas do Início, quem veio por quem,
 * perfil, atendimento e a página do convite.
 */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  type Appointment,
  BffHttpError,
  type CustomerReferrals,
  type Referral,
  type ReferralOverview,
} from "@/data";
import { AppointmentLoyaltyBlock } from "@/features/loyalty/AppointmentLoyaltyBlock";
import { CustomerReferralCard } from "@/features/referral/CustomerReferralCard";
import { ReferralInviteScreen } from "@/features/referral/ReferralInviteScreen";
import { ReferralQuestions } from "@/features/referral/ReferralQuestions";
import { ReferralRewardScreen } from "@/features/referral/ReferralRewardScreen";
import { ReferralScreen } from "@/features/referral/ReferralScreen";
import { claimSessionMemory } from "@/shared/runtime/sessionMemory";

import { expectNoA11yViolations } from "./support/a11y";

const loyalty = {
  logo: vi.fn(),
  appointments: vi.fn(),
  changeReferrer: vi.fn(),
  customerReferrals: vi.fn(),
  dismissReferral: vi.fn(),
  noReferrer: vi.fn(),
  program: vi.fn(),
  referralInvite: vi.fn(),
  referralInvitePage: vi.fn(),
  referralProgram: vi.fn(),
  referralQuestions: vi.fn(),
  referrals: vi.fn(),
  registerReferral: vi.fn(),
  resolveReferral: vi.fn(),
  saveReferralProgram: vi.fn(),
  turnOffReferrals: vi.fn(),
};
const listFeatures = vi.fn();
const listCustomers = vi.fn();
const router = { push: vi.fn(), replace: vi.fn() };

vi.mock("next/navigation", () => ({
  usePathname: () => "/fidelidade/indicacoes",
  useRouter: () => router,
}));
vi.mock("@/shared/layout/ShellConfig", () => ({ useShellConfig: () => undefined }));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    customers: { list: listCustomers },
    features: { list: listFeatures },
    loyalty,
    serviceCatalog: {
      list: async () => ({
        items: [
          { active: true, id: "spa", name: "Hidratação", price: 60, priceType: "FIXED" },
        ],
      }),
    },
  }),
  useProductRuntime: () => ({ session: null }),
}));

const discount = {
  amount: 20,
  kind: "DISCOUNT" as const,
  name: "Desconto de R$ 20",
  serviceId: null,
  stamps: null,
};
const program = {
  enabled: true,
  friend: discount,
  referrer: discount,
  rewardValidDays: 90,
};
const referral = (extra: Partial<Referral> = {}): Referral => ({
  cameOn: "2027-01-05",
  claimedName: null,
  friendCustomerId: "c-ana",
  friendName: "Ana Paula",
  id: "ref-1",
  referrerId: "c-maria",
  referrerName: "Maria Silva",
  registeredOn: "2027-01-02",
  revenue: 90,
  source: "LINK",
  status: "COMPLETED",
  ...extra,
});
const noQuestions = { firstVisits: [], pending: [] };
const questions = {
  firstVisits: [
    {
      appointmentId: "apt-1",
      customerId: "c-bia",
      customerName: "Bia Castro",
      visitedOn: "2027-01-05",
    },
  ],
  pending: [
    {
      claimedName: "Maria",
      friendCustomerId: null,
      friendName: "Ana",
      id: "ref-9",
      registeredOn: "2027-01-05",
    },
  ],
};
const overview = (extra: Partial<ReferralOverview> = {}): ReferralOverview => ({
  items: [
    referral(),
    referral({
      cameOn: null,
      friendCustomerId: null,
      friendName: "Duda",
      id: "ref-2",
      revenue: 0,
      status: "CONFIRMED",
    }),
  ],
  program,
  questions: noQuestions,
  ranking: [
    { came: 1, customerId: "c-maria", name: "Maria Silva", revenue: 90, waiting: 1 },
  ],
  totals: { came: 1, revenue: 90, waiting: 1 },
  ...extra,
});
const refused = (upstreamCode: string) =>
  new BffHttpError({
    code: "CONFLICT",
    details: { upstreamCode },
    message: "x",
    requestId: "r",
    status: 409,
  });

/** Busca e escolhe a Maria no seletor aberto. */
async function pickMaria() {
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText("Cliente"), "mar");
  await userEvent.click(
    await within(dialog).findByRole("button", { name: /Maria Silva/u }),
  );
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Anotar indicação" }),
  );
}

let identity = 0;
beforeEach(() => {
  identity += 1;
  claimSessionMemory(`user-${identity}`);
  for (const mock of [...Object.values(loyalty), ...Object.values(router)]) {
    mock.mockReset();
  }
  loyalty.logo.mockResolvedValue({ logo: null });
  listFeatures.mockResolvedValue({ enabled: ["REFERRAL"] });
  listCustomers.mockReset().mockResolvedValue({
    items: [{ id: "c-maria", name: "Maria Silva", phone: "5511987650001" }],
  });
  loyalty.program.mockResolvedValue({ openCards: 0, program: null });
  loyalty.referralProgram.mockResolvedValue({ program: null });
  loyalty.referralQuestions.mockResolvedValue(noQuestions);
  loyalty.referrals.mockResolvedValue(overview());
  loyalty.registerReferral.mockResolvedValue(referral());
  loyalty.resolveReferral.mockResolvedValue(referral());
  loyalty.dismissReferral.mockResolvedValue({ dismissed: true });
  loyalty.noReferrer.mockResolvedValue({ dismissed: true });
});
afterEach(cleanup);

describe("recompensa", () => {
  test("já vem pronta: liga com um toque, R$ 20 para as duas", async () => {
    const { container } = render(<ReferralRewardScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Ligar indique e ganhe" }),
    );
    expect(loyalty.saveReferralProgram).toHaveBeenCalledWith({
      friend: { amount: 20, kind: "DISCOUNT" },
      referrer: { amount: 20, kind: "DISCOUNT" },
      rewardValidDays: 90,
    });
    expect(router.push).toHaveBeenCalledWith("/fidelidade/indicacoes");
    await expectNoA11yViolations(container);
  });

  // A tela pedia a regra do cartão, que responde 404 a quem só tem a indicação,
  // e nunca abria (achado e validado em 2026-12-30).
  test("só com a indicação ligada, abre sem pedir a regra do cartão", async () => {
    loyalty.program.mockRejectedValue(new Error("404"));
    render(<ReferralRewardScreen />);
    expect(
      await screen.findByRole("button", { name: "Ligar indique e ganhe" }),
    ).toBeVisible();
    expect(loyalty.program).not.toHaveBeenCalled();
  });

  test("lados diferentes, e a validade começa na do cartão", async () => {
    listFeatures.mockResolvedValue({ enabled: ["LOYALTY", "REFERRAL"] });
    loyalty.program.mockResolvedValue({
      openCards: 0,
      program: { rewardValidDays: 60 },
    });
    render(<ReferralRewardScreen />);
    await userEvent.click(
      await screen.findByRole("checkbox", { name: /mesma coisa/u }),
    );
    const friend = screen.getAllByRole("group", { name: "A amiga ganha" }).at(-1)!;
    await userEvent.click(within(friend).getByRole("button", { name: "Outro mimo" }));
    await userEvent.click(screen.getByRole("button", { name: "Ligar indique e ganhe" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Complete o que cada uma");
    await userEvent.type(screen.getByLabelText(/O que ela ganha/u), "Um kit");
    const referrer = screen
      .getAllByRole("group", { name: "Quem indicou ganha" })
      .at(-1)!;
    await userEvent.click(
      within(referrer).getByRole("button", { name: "Um serviço seu" }),
    );
    await userEvent.selectOptions(screen.getByLabelText("Serviço"), "spa");
    await userEvent.click(screen.getByRole("button", { name: "Ligar indique e ganhe" }));
    expect(loyalty.saveReferralProgram).toHaveBeenCalledWith({
      friend: { kind: "TEXT", text: "Um kit" },
      referrer: { kind: "SERVICE", serviceId: "spa" },
      rewardValidDays: 60,
    });
  });

  // Salvar com alteração deixava a tela parada: a guarda de "sair sem salvar"
  // desfazia a navegação (navegador, 2026-12-29).
  test("salvar o que mudou sai da tela sem a entrada repetida do histórico", async () => {
    const held: unknown[] = [];
    router.push.mockImplementation(() =>
      held.push(
        (window.history.state as Record<string, unknown> | null)?.avenlyLeaveGuard,
      ),
    );
    render(<ReferralRewardScreen />);
    await userEvent.selectOptions(await screen.findByLabelText("Vale por"), "30");
    await userEvent.click(screen.getByRole("button", { name: "Ligar indique e ganhe" }));
    await waitFor(() => expect(held).toEqual([undefined]));
  });

  test("selo sem cartão ligado explica o que falta", async () => {
    render(<ReferralRewardScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Selos no cartão" }),
    );
    expect(screen.getByText(/ligue o cartão fidelidade antes/u)).toBeVisible();
    loyalty.saveReferralProgram.mockRejectedValue(refused("LOYALTY_NOT_ENABLED"));
    await userEvent.click(screen.getByRole("button", { name: "Ligar indique e ganhe" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Para dar selos, ligue o cartão",
    );
  });
});

describe("perguntas do Início", () => {
  test("qual Maria: escolhe a cliente e a pergunta some", async () => {
    loyalty.referralQuestions
      .mockResolvedValueOnce(questions)
      .mockResolvedValue(noQuestions);
    const { container } = render(<ReferralQuestions />);
    expect(
      await screen.findByText("Ana disse que foi indicada por Maria. Quem é?"),
    ).toBeVisible();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Escolher: Ana" }));
    await pickMaria();
    expect(loyalty.resolveReferral).toHaveBeenCalledWith("ref-9", {
      referrerId: "c-maria",
    });
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  test("com o código, anota sem buscar; código errado explica", async () => {
    loyalty.referralQuestions.mockResolvedValue(questions);
    loyalty.registerReferral.mockRejectedValueOnce(refused("REFERRAL_CODE_NOT_FOUND"));
    render(<ReferralQuestions />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Anotar quem: Bia Castro" }),
    );
    const field = screen.getByLabelText(/Código de quem indicou/u);
    await userEvent.type(field, "maria 4821");
    const save = screen.getByRole("button", { name: "Anotar indicação" });
    await userEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não encontrei esse código");
    await userEvent.click(save);
    expect(loyalty.registerReferral).toHaveBeenLastCalledWith({
      friendCustomerId: "c-bia",
      referrerCode: "maria 4821",
    });
    expect(listCustomers).not.toHaveBeenCalled();
  });

  test("primeira visita: 'Ninguém' responde sem abrir nada", async () => {
    loyalty.referralQuestions
      .mockResolvedValueOnce(questions)
      .mockResolvedValue(noQuestions);
    render(<ReferralQuestions />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Ninguém: Bia Castro" }),
    );
    expect(loyalty.noReferrer).toHaveBeenCalledWith("c-bia");
  });

  test("regra que impede aparece na folha, em português", async () => {
    loyalty.referralQuestions.mockResolvedValue(questions);
    loyalty.registerReferral.mockRejectedValue(refused("REFERRAL_SELF"));
    render(<ReferralQuestions />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Anotar quem: Bia Castro" }),
    );
    await pickMaria();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Quem indica precisa ser outra pessoa",
    );
  });

  test("conta sem a função não lê nem mostra nada", async () => {
    listFeatures.mockResolvedValue({ enabled: [] });
    const { container } = render(<ReferralQuestions />);
    await waitFor(() => expect(listFeatures).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    expect(loyalty.referralQuestions).not.toHaveBeenCalled();
  });
});

describe("tela de indicações", () => {
  test("quem mais indicou, quem veio por quem e quanto deixaram", async () => {
    const { container } = render(<ReferralScreen />);
    const ranking = await screen.findByRole("region", { name: "Quem mais indicou" });
    expect(ranking).toHaveTextContent("Maria Silva1 amiga veio · 1 a caminho");
    const list = screen.getByRole("region", { name: "Quem veio por quem" });
    expect(list).toHaveTextContent("Ana PaulaIndicada por Maria SilvaVeio em 05/01");
    // Quem só abriu o convite ainda não tem perfil para abrir.
    expect(within(list).queryByRole("link", { name: /Duda/u })).toBeNull();
    expect(screen.getByText(/Indique uma amiga e vocês duas ganham/u)).toBeVisible();
    await expectNoA11yViolations(container);
  });

  test("sem nada montado, explica e leva à recompensa", async () => {
    loyalty.referrals.mockResolvedValue(
      overview({ items: [], program: null, ranking: [] }),
    );
    render(<ReferralScreen />);
    expect(
      await screen.findByRole("link", { name: "Escolher a recompensa" }),
    ).toHaveAttribute("href", "/fidelidade/indicacoes/recompensa");
  });
});

describe("perfil e atendimento", () => {
  const referrals = (extra: Partial<CustomerReferrals> = {}): CustomerReferrals => ({
    canInvite: true,
    canNote: false,
    enabled: true,
    referred: [referral()],
    referredBy: null,
    ...extra,
  });

  test("mostra quem ela indicou e copia o convite", async () => {
    loyalty.customerReferrals.mockResolvedValue(referrals());
    loyalty.referralInvite.mockResolvedValue({
      shareCode: "MARIA4821",
      url: "https://app.exemplo.com/i/K7M2P9QX4T",
    });
    const { container } = render(<CustomerReferralCard customerId="c-maria" />);
    expect(await screen.findByRole("link", { name: "Ana Paula" })).toBeVisible();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole("button", { name: "Presente para amigas" }));
    expect(await screen.findByLabelText("Link")).toHaveValue(
      "https://app.exemplo.com/i/K7M2P9QX4T",
    );
    expect(screen.getByText("MARIA4821")).toBeVisible();
  });

  // Marcou a Maria errada: só a profissional troca (D-250).
  test("troca quem indicou, e avisa o que acontece com o prêmio", async () => {
    loyalty.customerReferrals.mockResolvedValue(
      referrals({ referred: [], referredBy: referral({ referrerName: "Maria B" }) }),
    );
    loyalty.changeReferrer.mockResolvedValue(referral());
    render(<CustomerReferralCard customerId="c-ana" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Trocar quem indicou" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Hoje está em nome de Maria B");
    expect(dialog).toHaveTextContent("o que já usou fica com ela");
    await userEvent.type(within(dialog).getByLabelText("Cliente"), "mar");
    await userEvent.click(
      await within(dialog).findByRole("button", { name: /Maria Silva/u }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar troca" }));
    expect(loyalty.changeReferrer).toHaveBeenCalledWith("ref-1", {
      referrerId: "c-maria",
    });
  });

  test("desfazer pede confirmação", async () => {
    loyalty.customerReferrals.mockResolvedValue(
      referrals({ referred: [], referredBy: referral() }),
    );
    render(<CustomerReferralCard customerId="c-ana" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Desfazer indicação" }),
    );
    expect(loyalty.dismissReferral).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Desfazer" }),
    );
    expect(loyalty.dismissReferral).toHaveBeenCalledWith("ref-1");
  });

  test("no atendimento, anota quem indicou a cliente nova", async () => {
    loyalty.appointments.mockResolvedValue([
      {
        appointmentId: "apt-1",
        attached: null,
        available: [],
        canNoteReferral: true,
        completesCard: false,
        referredBy: null,
      },
    ]);
    render(
      <AppointmentLoyaltyBlock
        appointment={
          {
            customer: { id: "c-bia", name: "Bia Castro" },
            id: "apt-1",
            services: [],
          } as unknown as Appointment
        }
        onChanged={() => undefined}
      />,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Anotar quem indicou" }),
    );
    await pickMaria();
    expect(loyalty.registerReferral).toHaveBeenCalledWith({
      friendCustomerId: "c-bia",
      referrerId: "c-maria",
    });
  });
});

describe("página do convite", () => {
  beforeEach(() => {
    window.location.hash = "#K7M2P9QX4T";
  });

  const invite = {
    businessLogo: null,
    businessName: "Studio Bella",
    offer: "Desconto de R$ 20",
    page: { color: "#1c5a50", theme: "garden" },
    picture: null as { fit: "contain" | "cover"; image: string } | null,
    shareCode: "MARIA4821",
    showName: true,
    whatsappNumber: "5551999998888",
  };
  const message = () =>
    new URL(
      screen
        .getByRole("link", { name: "Marcar pelo WhatsApp" })
        .getAttribute("href") ?? "",
    ).searchParams.get("text");

  // Quem convidou vê MARIA4821, e a amiga mandava K7M2P9QX4T: parecia que a
  // indicação tinha ido para outra pessoa (relato de 2026-12-30, D-262).
  test("a mensagem leva o mesmo código que quem convidou vê", async () => {
    loyalty.referralInvitePage.mockResolvedValue(invite);
    const { container } = render(<ReferralInviteScreen code="K7M2P9QX4T" />);
    expect(await screen.findByText("Desconto de R$ 20")).toBeVisible();
    expect(loyalty.referralInvitePage.mock.calls[0][0]).toBe("K7M2P9QX4T");
    expect(message()).toBe(
      "Oi, Studio Bella! Ganhei um presente e quero marcar um horário. Presente: MARIA4821",
    );
    await expectNoA11yViolations(container);
  });

  test("mostra a imagem que ela escolheu, e o nome só se ela quiser", async () => {
    loyalty.referralInvitePage.mockResolvedValue({
      ...invite,
      businessLogo: "data:image/jpeg;base64,bG9nbw==",
      picture: { fit: "cover", image: "data:image/jpeg;base64,Zm90bw==" },
      showName: false,
    });
    const { container } = render(<ReferralInviteScreen code="K7M2P9QX4T" />);
    await screen.findByText("Desconto de R$ 20");
    // Uma imagem só: a logo pequena que ficava embaixo saiu.
    expect(
      [...container.querySelectorAll("img")].map((image) => image.getAttribute("src")),
    ).toEqual(["data:image/jpeg;base64,Zm90bw=="]);
    expect(container).not.toHaveTextContent("Studio Bella");
  });

  test("convite antigo, com o código depois do #, continua abrindo", async () => {
    loyalty.referralInvitePage.mockResolvedValue({ ...invite, shareCode: null });
    render(<ReferralInviteScreen />);
    await screen.findByText("Desconto de R$ 20");
    // A IA lê exatamente este fim de mensagem (`inviteCodeIn`).
    expect(message()).toMatch(/Presente: K7M2P9QX4T$/u);
  });

  test("convite que não vale diz o que fazer", async () => {
    loyalty.referralInvitePage.mockRejectedValue(
      new BffHttpError({ code: "X", message: "x", requestId: "r", status: 404 }),
    );
    render(<ReferralInviteScreen />);
    expect(
      await screen.findByRole("heading", { name: "Este presente não vale mais" }),
    ).toBeVisible();
  });
});
