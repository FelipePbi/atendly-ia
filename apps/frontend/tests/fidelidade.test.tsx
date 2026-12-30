// @vitest-environment jsdom
/**
 * Fidelidade (D-247): a tela de abertura, a montagem do cartão, o perfil, o
 * atendimento, as etiquetas e a trava da conta em teste.
 */
import { readFileSync } from "node:fs";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  type Appointment,
  BffHttpError,
  type CustomerLoyalty,
  DEFAULT_APPEARANCE,
  type LoyaltyCard,
  type LoyaltyOverview,
  type LoyaltyReward,
} from "@/data";
import { AppointmentLoyaltyBlock } from "@/features/loyalty/AppointmentLoyaltyBlock";
import {
  openedLabel,
  reachLabel,
  touchedLabel,
} from "@/features/loyalty/areaVisitCopy";
import { CustomerLoyaltyCard } from "@/features/loyalty/CustomerLoyaltyCard";
import {
  appointmentTag,
  costLines,
  hoursLabel,
} from "@/features/loyalty/loyaltyCopy";
import { LoyaltyHubScreen } from "@/features/loyalty/LoyaltyHubScreen";
import { LoyaltySetupScreen } from "@/features/loyalty/LoyaltySetupScreen";
import {
  BOTTOM_NAV_DESTINATIONS,
  SIDEBAR_DESTINATIONS,
  withLoyalty,
} from "@/shared/layout/navigation";
import { claimSessionMemory } from "@/shared/runtime/sessionMemory";

import { expectNoA11yViolations } from "./support/a11y";

const loyalty = {
  appearance: vi.fn(),
  saveAppearance: vi.fn(),
  logo: vi.fn(),
  adjust: vi.fn(),
  appointments: vi.fn(),
  areaLink: vi.fn(),
  areaVisits: vi.fn(),
  customerAreaVisits: vi.fn(),
  cancelStamp: vi.fn(),
  customer: vi.fn(),
  measurement: vi.fn(),
  overview: vi.fn(),
  program: vi.fn(),
  saveProgram: vi.fn(),
  setParticipation: vi.fn(),
  turnOff: vi.fn(),
  undoReward: vi.fn(),
  useReward: vi.fn(),
};
const listFeatures = vi.fn();
const listServices = vi.fn();
const getAppointment = vi.fn();
const router = { push: vi.fn(), replace: vi.fn() };

vi.mock("next/navigation", () => ({
  usePathname: () => "/fidelidade",
  useRouter: () => router,
}));
vi.mock("@/shared/layout/ShellConfig", () => ({ useShellConfig: () => undefined }));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    calendar: { getAppointment },
    features: { list: listFeatures },
    loyalty,
    serviceCatalog: { list: listServices },
  }),
  useProductRuntime: () => ({
    session: {
      businessProfile: { businessName: "Studio Bella" },
      tenant: { name: "Studio" },
    },
  }),
}));

function card(id: string, extra: Partial<LoyaltyCard> = {}): LoyaltyCard {
  return {
    completesOn: null,
    customerId: `c-${id}`,
    customerName: `Cliente ${id}`,
    expiresOn: "2027-12-20",
    expiringSoon: false,
    id,
    nextVisitDate: null,
    rewardName: "Hidratação",
    stamps: 4,
    stampsRequired: 10,
    visitsLeft: 3,
    ...extra,
  };
}

function reward(extra: Partial<LoyaltyReward> = {}): LoyaltyReward {
  return {
    amount: null,
    appointmentDate: null,
    appointmentId: null,
    customerId: "c-ana",
    customerName: "Ana Paula",
    expiresOn: "2027-03-30",
    id: "reward-1",
    issuedAt: "2026-12-30T12:00:00.000Z",
    kind: "SERVICE",
    name: "Hidratação",
    origin: "CARD",
    serviceId: "spa",
    state: "AVAILABLE",
    ...extra,
  };
}

const program = {
  activatedAt: "2026-12-30T12:00:00.000Z",
  cardColor: DEFAULT_APPEARANCE.card.base,
  eligibleServiceIds: [],
  expiryNoticeDays: 30,
  id: "program-1",
  onTimeBonus: 1,
  reminderLine: true,
  reward: {
    amount: null,
    kind: "SERVICE" as const,
    name: "Hidratação",
    serviceId: "spa",
  },
  rewardValidDays: 90,
  stampsRequired: 10,
};

const overview = (extra: Partial<LoyaltyOverview> = {}): LoyaltyOverview => ({
  cards: [
    card("bia", {
      completesOn: "2027-01-15",
      customerName: "Bia Castro",
      stamps: 9,
      visitsLeft: 1,
    }),
    card("caio", { customerName: "Caio Nunes" }),
  ],
  forecast: { minutes: 240, month: "2027-01", rewards: 5, value: 300 },
  openCards: 2,
  program,
  rewards: [reward()],
  today: "2027-01-02",
  ...extra,
});

const service = (id: string, name: string, price: number) => ({
  active: true,
  durationMinutes: 60,
  id,
  name,
  price,
  priceType: "FIXED",
});
const SERVICES = [
  service("lash", "Cílios", 90),
  service("spa", "Hidratação", 60),
];

let identity = 0;
beforeEach(() => {
  identity += 1;
  claimSessionMemory(`user-${identity}`);
  for (const mock of [...Object.values(loyalty), ...Object.values(router)]) {
    mock.mockReset();
  }
  loyalty.logo.mockResolvedValue({ logo: null });
  loyalty.appearance.mockResolvedValue({ ...DEFAULT_APPEARANCE, art: null, cover: null, invitePhoto: null });
  listServices.mockReset().mockResolvedValue({ items: SERVICES });
  getAppointment.mockReset();
  listFeatures.mockResolvedValue({ enabled: ["LOYALTY"] });
  loyalty.overview.mockResolvedValue(overview());
  loyalty.program.mockResolvedValue({ openCards: 0, program: null });
  loyalty.measurement.mockRejectedValue(new Error("sem medição"));
  loyalty.areaVisits.mockResolvedValue({ customers: [], days: 30, total: 0 });
  loyalty.customerAreaVisits.mockResolvedValue({ total: 0, visits: [] });
});
afterEach(cleanup);

describe("textos e contas", () => {
  // A meta 6 parecia custar 11% e custava 22%: o selo do prazo ficou de fora.
  test("o custo conta o selo por voltar no prazo", () => {
    const lines = costLines({
      onTimeBonus: 1,
      rewardValue: 60,
      stampsRequired: 6,
      visitValue: 90,
    });
    expect(lines.map((line) => [line.visits, line.percent])).toEqual([
      [3, 22],
      [6, 11],
      [2, 33],
    ]);
    expect(
      costLines({
        onTimeBonus: 1,
        rewardValue: 60,
        stampsRequired: 10,
        visitValue: 90,
      }).map((line) => [line.visits, line.percent]),
    ).toEqual([
      [5, 13],
      [10, 7],
      [4, 17],
    ]);
  });

  test("sem preço fixo não inventa porcentagem", () => {
    expect(
      costLines({
        onTimeBonus: 0,
        rewardValue: null,
        stampsRequired: 10,
        visitValue: 90,
      }).map((line) => line.percent),
    ).toEqual([null, null]);
  });

  test("etiqueta do atendimento: prêmio vem antes de completar", () => {
    const base = {
      appointmentId: "a",
      attached: null,
      available: [],
      canNoteReferral: false,
      referredBy: null,
    };
    expect(appointmentTag(undefined)).toBeNull();
    expect(appointmentTag({ ...base, completesCard: false })).toBeNull();
    expect(appointmentTag({ ...base, completesCard: true })).toBe(
      "Completa o cartão",
    );
    expect(
      appointmentTag({ ...base, available: [reward()], completesCard: true }),
    ).toBe("Tem prêmio");
  });

  test("horas por extenso", () => {
    expect([45, 60, 90, 240].map(hoursLabel)).toEqual([
      "45 min",
      "1 hora",
      "1h30",
      "4 horas",
    ]);
  });
});

describe("trava da conta em teste", () => {
  test("o menu só troca Retorno por Fidelidade na conta liberada", () => {
    for (const items of [SIDEBAR_DESTINATIONS, BOTTOM_NAV_DESTINATIONS]) {
      expect(withLoyalty(items, false)).toEqual(items);
      const changed = withLoyalty(items, true);
      expect(changed).toHaveLength(items.length);
      expect(changed.find((item) => item.section === "retorno")).toMatchObject({
        href: "/fidelidade",
        label: "Fidelidade",
      });
    }
  });

  test("fora do teste, o endereço leva ao Retorno e nada é lido", async () => {
    listFeatures.mockResolvedValue({ enabled: [] });
    render(<LoyaltyHubScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/retorno"));
    expect(loyalty.overview).not.toHaveBeenCalled();
  });

  test("fora do teste, perfil e atendimento não mostram nem leem nada", async () => {
    listFeatures.mockResolvedValue({ enabled: [] });
    const { container } = render(
      <>
        <CustomerLoyaltyCard customerId="c-ana" />
        <AppointmentLoyaltyBlock
          appointment={{ id: "apt-1", services: [] } as unknown as Appointment}
          onChanged={() => undefined}
        />
      </>,
    );
    await waitFor(() => expect(listFeatures).toHaveBeenCalledTimes(1));
    expect(container).toBeEmptyDOMElement();
    expect(loyalty.customer).not.toHaveBeenCalled();
    expect(loyalty.appointments).not.toHaveBeenCalled();
  });
});

describe("duas funções (D-250)", () => {
  test("só com a indicação, a tela não fala de cartão", async () => {
    listFeatures.mockResolvedValue({ enabled: ["REFERRAL"] });
    loyalty.overview.mockResolvedValue(
      overview({ cards: [], openCards: 0, program: null, rewards: [] }),
    );
    render(<LoyaltyHubScreen />);
    expect(await screen.findByRole("link", { name: /Indique e ganhe/u })).toBeVisible();
    expect(screen.queryByText(/cartão/iu)).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  test("só com o cartão, a indicação não aparece", async () => {
    render(<LoyaltyHubScreen />);
    expect(await screen.findByText("Prêmios para usar")).toBeVisible();
    expect(screen.queryByRole("link", { name: /Indique e ganhe/u })).toBeNull();
  });

  test("montar o cartão sem a função dele volta para a Fidelidade", async () => {
    listFeatures.mockResolvedValue({ enabled: ["REFERRAL"] });
    render(<LoyaltySetupScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/fidelidade"));
  });
});

describe("medição na tela (D-250)", () => {
  const measurement = {
    afterDays: 24,
    beforeDays: 28.4,
    changePercent: -15.5,
    compared: 4,
    customersWithCard: 9,
    earlier: 3,
    endsOn: "2027-04-29",
    friendsCame: 0,
    goalPercent: -10,
    later: 1,
    leftProgram: 0,
    notCompared: 5,
    ready: true,
    rewardsIssued: 0,
    rewardsUsed: 0,
    solid: false,
    startedOn: "2026-12-29",
  };
  test("depois de três meses, conta quantos dias mais cedo e avisa que é indício", async () => {
    loyalty.measurement.mockResolvedValue(measurement);
    render(<LoyaltyHubScreen />);
    expect(
      await screen.findByRole("region", { name: "Suas clientes voltam 4 dias mais cedo" }),
    ).toHaveTextContent("Com poucas clientes, é só um indício.");
  });
  test("antes disso não mostra número nenhum", async () => {
    loyalty.measurement.mockResolvedValue({ ...measurement, ready: false });
    render(<LoyaltyHubScreen />);
    await screen.findByText("Prêmios para usar");
    expect(screen.queryByText(/Suas clientes voltam/u)).toBeNull();
  });
});

describe("tela de abertura", () => {
  test("chama pelo Retorno só quem está a uma visita e sem horário", async () => {
    loyalty.overview.mockResolvedValue(
      overview({
        cards: [
          card("ana", { customerName: "Ana Paula", stamps: 9, visitsLeft: 1 }),
          card("bia", {
            customerName: "Bia Castro",
            nextVisitDate: "2027-01-15",
            stamps: 9,
            visitsLeft: 1,
          }),
        ],
      }),
    );
    render(<LoyaltyHubScreen />);
    expect(
      await screen.findByRole("link", { name: "Chamar Ana Paula" }),
    ).toHaveAttribute("href", "/retorno/chamar?cliente=c-ana");
    expect(screen.queryByRole("link", { name: "Chamar Bia Castro" })).toBeNull();
  });

  test("prêmios para usar, quem está a uma visita e a previsão do mês", async () => {
    const { container } = render(<LoyaltyHubScreen />);
    const rewards = await screen.findByRole("region", {
      name: "Prêmios para usar",
    });
    expect(rewards).toHaveTextContent("Ana Paula");
    expect(rewards).toHaveTextContent("Vale até 30/03");
    const close = screen.getByRole("region", { name: "A uma visita do prêmio" });
    expect(close).toHaveTextContent("Bia Castro");
    expect(close).toHaveTextContent("Falta 1 selo");
    expect(close).toHaveTextContent("Completa em 15/01");
    expect(close).not.toHaveTextContent("Caio Nunes");
    const forecast = screen.getByRole("region", { name: "Prêmios em janeiro" });
    expect(forecast).toHaveTextContent("5 cartões devem completar");
    expect(forecast).toHaveTextContent("4 horas de agenda");
    expect(forecast).toHaveTextContent("R$ 300,00 em prêmios");
    expect(
      screen.getByRole("link", { name: /Retorno de clientes/ }),
    ).toHaveAttribute("href", "/retorno");
    await expectNoA11yViolations(container);
  });

  test("sem cartão, convida a montar", async () => {
    loyalty.overview.mockResolvedValue(
      overview({ cards: [], openCards: 0, program: null, rewards: [] }),
    );
    render(<LoyaltyHubScreen />);
    expect(
      await screen.findByRole("link", { name: "Montar meu cartão" }),
    ).toHaveAttribute("href", "/fidelidade/cartao");
    expect(screen.queryByText("Prêmios para usar")).not.toBeInTheDocument();
  });

  test("desligado com cartões abertos, diz que eles seguem", async () => {
    loyalty.overview.mockResolvedValue(overview({ program: null }));
    render(<LoyaltyHubScreen />);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "seguem até completar ou vencer",
    );
  });

  test("falha na leitura oferece tentar de novo", async () => {
    loyalty.overview.mockRejectedValueOnce(new Error("off"));
    render(<LoyaltyHubScreen />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    );
    expect(await screen.findByText("Ana Paula")).toBeVisible();
  });
});

describe("montagem do cartão", () => {
  test("três passos: escolhe o prêmio, vê o custo e liga", async () => {
    loyalty.saveProgram.mockResolvedValue(program);
    const held: unknown[] = [];
    router.push.mockImplementation(() =>
      held.push(
        (window.history.state as Record<string, unknown> | null)
          ?.avenlyLeaveGuard,
      ),
    );
    const user = userEvent.setup();
    const { container } = render(<LoyaltySetupScreen />);
    const next = await screen.findByRole("button", { name: "Continuar" });
    // Sem escolher o prêmio não segue.
    await user.click(next);
    expect(screen.getByRole("alert")).toHaveTextContent("Escolha qual serviço");
    await user.click(screen.getByRole("radio", { name: /Hidratação/ }));
    await user.click(next);
    const cost = screen.getByRole("table", { name: "Quanto o prêmio custa" });
    // Visita média de R$ 75: (90 + 60) / 2.
    expect(within(cost).getByRole("row", { name: /no prazo/ })).toHaveTextContent(
      "5 visitas16% de desconto",
    );
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole("button", { name: "Um selo a menos" }));
    expect(screen.getByRole("img", { name: "4 de 9 selos" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("radio", { name: "Vinho" }));
    await expectNoA11yViolations(container);
    // As regras são uma etapa, e não um "Ajustes" escondido no fim da
    // Aparência (D-261, 2026-12-30).
    expect(screen.queryByText("O prêmio liberado vale por")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      screen.getByRole("heading", { name: "As regras do cartão" }),
    ).toHaveFocus();
    for (const rule of [
      "Selos a mais por voltar no prazo",
      "O prêmio liberado vale por",
      "Avisar que os selos vão vencer",
    ])
      expect(screen.getByRole("group", { name: rule })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "60 dias" }));
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole("button", { name: "Ligar cartão" }));
    await waitFor(() =>
      expect(loyalty.saveProgram).toHaveBeenCalledWith({
        // A cor do modelo escolhido vai junto na regra.
        cardColor: "#4a0d20",
        eligibleServiceIds: [],
        expiryNoticeDays: 30,
        onTimeBonus: 1,
        reminderLine: true,
        reward: { kind: "SERVICE", serviceId: "spa" },
        rewardValidDays: 60,
        stampsRequired: 9,
      }),
    );
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith("/fidelidade"),
    );
    // Com a entrada repetida ainda no histórico, a navegação se desfazia e a
    // tela ficava parada depois de salvar (navegador, 2026-12-29).
    expect(held).toEqual([undefined]);
  });

  test("quem tem um serviço só já começa pelo desconto", async () => {
    listServices.mockResolvedValue({ items: [SERVICES[0]] });
    render(<LoyaltySetupScreen />);
    expect(
      await screen.findByRole("button", { name: "Desconto em reais" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Valor do desconto")).toHaveValue(
      "R$\u00a020,00",
    );
  });

  test("o último serviço que conta não pode ser desmarcado", async () => {
    loyalty.program.mockResolvedValue({ openCards: 3, program });
    const user = userEvent.setup();
    render(<LoyaltySetupScreen />);
    await user.click(await screen.findByRole("button", { name: /4. Regras/ }));
    await user.click(screen.getByRole("checkbox", { name: "Hidratação" }));
    await user.click(screen.getByRole("checkbox", { name: "Cílios" }));
    expect(screen.getByRole("checkbox", { name: "Cílios" })).toBeChecked();
    // Mudou a regra com cartões abertos: avisa que eles ficam na antiga.
    expect(screen.getByText(/3 cartões abertos terminam/)).toBeVisible();
  });

  test("desligar diz quantas ainda podem completar", async () => {
    loyalty.program.mockResolvedValue({ openCards: 12, program });
    loyalty.turnOff.mockResolvedValue({ openCards: 12 });
    const user = userEvent.setup();
    render(<LoyaltySetupScreen />);
    await user.click(
      await screen.findByRole("button", { name: "Mais ações do cartão" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Desligar cartão fidelidade" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("12 clientes ainda podem completar");
    await user.click(within(dialog).getByRole("button", { name: "Desligar" }));
    await waitFor(() => expect(loyalty.turnOff).toHaveBeenCalled());
  });
});

const VALID = {
  completedCard: false,
  voidNote: null,
  voided: false,
  voidedOn: null,
  voidReason: null,
};

describe("perfil da cliente", () => {
  const data = (extra: Partial<CustomerLoyalty> = {}): CustomerLoyalty => ({
    card: card("ana", { customerId: "c-ana" }),
    enabled: true,
    entries: [
      {
        date: "2026-12-20",
        id: "e1",
        kind: "ON_TIME",
        quantity: 1,
        reason: null,
        ...VALID,
      },
    ],
    holderId: "c-ana",
    holderName: "Ana Paula",
    isDependent: false,
    leftBy: null,
    participates: true,
    rewards: [reward()],
    ...extra,
  });

  test("selos, prêmio e correção com motivo obrigatório", async () => {
    loyalty.customer.mockResolvedValue(data());
    loyalty.adjust.mockResolvedValue(
      data({ card: card("ana", { stamps: 3 }) }),
    );
    const user = userEvent.setup();
    const { container } = render(<CustomerLoyaltyCard customerId="c-ana" />);
    expect(await screen.findByText("4 de 10 selos")).toBeVisible();
    expect(screen.getByText("Vale até 30/03")).toBeVisible();
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole("button", { name: "Corrigir selos" }));
    const dialog = screen.getByRole("dialog");
    // De +1 passa direto para −1: zero não é correção.
    await user.click(within(dialog).getByRole("button", { name: "Tirar um selo" }));
    expect(dialog).toHaveTextContent("Ela fica com 3 selos.");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("motivo");
    expect(loyalty.adjust).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText("Motivo"), "Contei duas vezes");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("3 de 10 selos")).toBeVisible();
    expect(loyalty.adjust).toHaveBeenCalledWith("c-ana", {
      quantity: -1,
      reason: "Contei duas vezes",
      requestKey: expect.stringMatching(/^[\w-]{36}$/u) as string,
    });
  });

  // Toque duplo e rede lenta não podem virar dois selos (D-250).
  test("salvar de novo depois de a rede cair repete o mesmo pedido", async () => {
    loyalty.customer.mockResolvedValue(data());
    loyalty.adjust
      .mockRejectedValueOnce(new Error("caiu"))
      .mockResolvedValue(data({ card: card("ana", { stamps: 5 }) }));
    const user = userEvent.setup();
    render(<CustomerLoyaltyCard customerId="c-ana" />);
    const open = async () =>
      user.click(await screen.findByRole("button", { name: "Corrigir selos" }));
    const save = async () => {
      const dialog = within(screen.getByRole("dialog"));
      await user.click(dialog.getByRole("button", { name: "Salvar" }));
    };
    await open();
    await user.type(screen.getByLabelText("Motivo"), "Balcão");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Tente de novo");
    await save();
    await screen.findByText("5 de 10 selos");
    await open();
    await user.type(screen.getByLabelText("Motivo"), "Outro");
    await save();
    const keys = loyalty.adjust.mock.calls.map(
      ([, input]) => (input as { requestKey: string }).requestKey,
    );
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  test("cancela um selo por engano: pede o motivo, e ele fica riscado", async () => {
    loyalty.customer.mockResolvedValue(data());
    const cancelled = data({ card: card("ana", { stamps: 3 }) });
    cancelled.entries[0] = {
      ...cancelled.entries[0],
      voided: true,
      voidedOn: "2026-12-21",
      voidNote: "Marquei duas vezes",
      voidReason: "OWNER",
    };
    loyalty.cancelStamp.mockResolvedValue(cancelled);
    const user = userEvent.setup();
    const { container } = render(<CustomerLoyaltyCard customerId="c-ana" />);
    await user.click(await screen.findByText("Extrato de selos"));
    await user.click(
      screen.getByRole("button", { name: "Cancelar selo de 20/12: Voltou no prazo" }),
    );
    const dialog = within(screen.getByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Cancelar selo" }));
    expect(dialog.getByRole("alert")).toHaveTextContent("motivo");
    await user.type(dialog.getByLabelText("Motivo"), "Marquei duas vezes");
    await user.click(dialog.getByRole("button", { name: "Cancelar selo" }));
    expect(loyalty.cancelStamp).toHaveBeenCalledWith("e1", "Marquei duas vezes");
    expect(
      await screen.findByText("Cancelado por você em 21/12: Marquei duas vezes"),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /Cancelar selo de/u })).toBeNull();
    await expectNoA11yViolations(container);
  });

  test("dependente mostra de quem é o cartão", async () => {
    loyalty.customer.mockResolvedValue(data({ isDependent: true }));
    render(<CustomerLoyaltyCard customerId="c-pedro" />);
    expect(await screen.findByRole("link", { name: "Ana Paula" })).toHaveAttribute(
      "href",
      "/clientes/detalhes?id=c-ana",
    );
  });

  test("tira da fidelidade e traz de volta", async () => {
    loyalty.customer.mockResolvedValue(data());
    loyalty.setParticipation.mockResolvedValue(
      data({ card: null, leftBy: "OWNER", participates: false }),
    );
    const user = userEvent.setup();
    render(<CustomerLoyaltyCard customerId="c-ana" />);
    await user.click(
      await screen.findByRole("button", { name: "Tirar da fidelidade" }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Tirar" }),
    );
    expect(loyalty.setParticipation).toHaveBeenCalledWith("c-ana", false);
    expect(
      await screen.findByRole("button", { name: "Trazer de volta" }),
    ).toBeVisible();
  });

  test("mostra, copia e troca o link da área dela", async () => {
    loyalty.customer.mockResolvedValue(data());
    loyalty.areaLink
      .mockResolvedValueOnce({ url: "https://app.x/c#antigo" })
      .mockResolvedValueOnce({ url: "https://app.x/c#novo" });
    const user = userEvent.setup();
    render(<CustomerLoyaltyCard customerId="c-ana" />);
    await user.click(
      await screen.findByRole("button", { name: "Link da área dela" }),
    );
    const dialog = within(screen.getByRole("dialog"));
    expect(await dialog.findByLabelText("Link")).toHaveValue(
      "https://app.x/c#antigo",
    );
    await user.click(dialog.getByRole("button", { name: "Copiar link" }));
    expect(await navigator.clipboard.readText()).toBe("https://app.x/c#antigo");
    // Trocar derruba o link que ela já tem: só depois de confirmar.
    await user.click(dialog.getByRole("button", { name: "Trocar o link" }));
    expect(loyalty.areaLink).toHaveBeenCalledTimes(1);
    await user.click(dialog.getByRole("button", { name: "Trocar" }));
    expect(loyalty.areaLink).toHaveBeenLastCalledWith("c-ana", true);
    expect(await dialog.findByLabelText("Link")).toHaveValue(
      "https://app.x/c#novo",
    );
  });
});

describe("prêmio no atendimento", () => {
  const appointment = (extra: Partial<Appointment> = {}) =>
    ({
      customer: { id: "c-ana", name: "Ana Paula" },
      finalValue: null,
      id: "apt-1",
      services: [
        { name: "Cílios", serviceId: "lash" },
        { name: "Hidratação", serviceId: "spa" },
      ],
      totalPrice: 150,
      totalPriceType: "FIXED",
      ...extra,
    }) as unknown as Appointment;
  const loyaltyOf = (extra: object) => [
    {
      appointmentId: "apt-1",
      attached: null,
      available: [],
      completesCard: false,
      ...extra,
    },
  ];

  test("usar o serviço grátis relê o atendimento, que mudou de valor", async () => {
    loyalty.appointments.mockResolvedValue(loyaltyOf({ available: [reward()] }));
    loyalty.useReward.mockResolvedValue(reward({ state: "RESERVED" }));
    const updated = appointment({ totalPrice: 90 });
    getAppointment.mockResolvedValue(updated);
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(
      <AppointmentLoyaltyBlock appointment={appointment()} onChanged={onChanged} />,
    );
    await user.click(
      await screen.findByRole("button", { name: "Usar Hidratação" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("não entra no seu faturamento");
    await user.click(within(dialog).getByRole("button", { name: "Usar prêmio" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
    expect(loyalty.useReward).toHaveBeenCalledWith("reward-1", {
      appointmentId: "apt-1",
    });
  });

  test("desconto propõe o valor final já descontado", async () => {
    loyalty.appointments.mockResolvedValue(
      loyaltyOf({
        available: [
          reward({
            amount: 20,
            kind: "DISCOUNT",
            name: "Desconto de R$ 20",
            serviceId: null,
          }),
        ],
      }),
    );
    loyalty.useReward.mockResolvedValue(reward());
    getAppointment.mockResolvedValue(appointment());
    const user = userEvent.setup();
    render(
      <AppointmentLoyaltyBlock
        appointment={appointment()}
        onChanged={() => undefined}
      />,
    );
    await user.click(await screen.findByRole("button", { name: /^Usar/ }));
    expect(screen.getByLabelText(/Valor final do atendimento/)).toHaveValue(
      "R$\u00a0130,00",
    );
    await user.click(screen.getByRole("button", { name: "Usar prêmio" }));
    await waitFor(() =>
      expect(loyalty.useReward).toHaveBeenCalledWith("reward-1", {
        appointmentId: "apt-1",
        finalValue: 130,
      }),
    );
  });

  // A IA reserva o desconto sem mexer no valor: quem registra é a profissional.
  test("desconto reservado lembra de registrar o valor final", async () => {
    const attached = reward({
      amount: 20,
      appointmentId: "apt-1",
      kind: "DISCOUNT",
      name: "Desconto de R$ 20",
      serviceId: null,
      state: "RESERVED",
    });
    loyalty.appointments.mockResolvedValue(loyaltyOf({ attached }));
    const view = (finalValue: number | null) => (
      <AppointmentLoyaltyBlock
        appointment={appointment({ finalValue })}
        onChanged={() => undefined}
      />
    );
    const { container, rerender } = render(view(null));
    await screen.findByText("Desconto de R$ 20");
    expect(container).toHaveTextContent("Registre o valor final já com");
    rerender(view(130));
    expect(container).not.toHaveTextContent("Registre o valor final");
  });

  test("só o prêmio, sem serviço pago, pede confirmação à parte", async () => {
    loyalty.appointments.mockResolvedValue(loyaltyOf({ available: [reward()] }));
    loyalty.useReward.mockRejectedValue(
      new BffHttpError({
        code: "CONFLICT",
        details: { upstreamCode: "LOYALTY_REWARD_NOT_AVAILABLE" },
        message: "x",
        requestId: "r",
        status: 409,
      }),
    );
    const user = userEvent.setup();
    render(
      <AppointmentLoyaltyBlock
        appointment={appointment({
          services: [{ name: "Hidratação", serviceId: "spa" }],
        } as unknown as Partial<Appointment>)}
        onChanged={() => undefined}
      />,
    );
    await user.click(await screen.findByRole("button", { name: /^Usar/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("não dá selo");
    await user.click(screen.getByRole("button", { name: "Usar assim mesmo" }));
    expect(loyalty.useReward).toHaveBeenCalledWith("reward-1", {
      appointmentId: "apt-1",
      standalone: true,
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("mudou enquanto");
  });

  test("prêmio já usado pode ser desfeito", async () => {
    loyalty.appointments.mockResolvedValue(
      loyaltyOf({ attached: reward({ state: "USED" }) }),
    );
    loyalty.undoReward.mockResolvedValue(reward());
    getAppointment.mockResolvedValue(appointment());
    const user = userEvent.setup();
    render(
      <AppointmentLoyaltyBlock
        appointment={appointment()}
        onChanged={() => undefined}
      />,
    );
    expect(await screen.findByText("Prêmio usado nesta visita")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(loyalty.undoReward).toHaveBeenCalledWith("reward-1");
  });
});

// Fotos de 2026-12-29: a etiqueta ocupava a linha toda no Início, e "Ver a
// página" ficava mais alto que "Trocar o link".
test("a etiqueta tem a largura do texto, e as ações do link ficam na mesma linha", () => {
  const css = readFileSync("src/shared/styles/avenly-loyalty.css", "utf8");
  const rule = (selector: string) =>
    css.slice(css.indexOf(`${selector} {`)).split("}")[0];
  expect(rule(".today-row .loyalty-tag")).toContain("justify-self: start");
  expect(rule(".loyalty-profile-actions .return-link-button")).toContain(
    "align-items: center",
  );
});

/** Ela procurou onde mudar a página e só achou dentro de "Visual" (D-261). */
describe("área da cliente em destaque", () => {
  const card = async () =>
    (await screen.findByRole("heading", { name: "Área da cliente" })).closest(
      "section",
    )!;

  test("fica no começo e leva direto à página ou ao cartão", async () => {
    const { container } = render(<LoyaltyHubScreen />);
    const area = await card();
    expect(within(area).getByRole("link", { name: "Personalizar a página" })).toHaveAttribute(
      "href",
      "/fidelidade/aparencia?parte=pagina",
    );
    expect(within(area).getByRole("link", { name: "Personalizar o cartão" })).toHaveAttribute(
      "href",
      "/fidelidade/aparencia?parte=cartao",
    );
    // Antes de prêmios, previsão e atalhos.
    const titles = [...container.querySelectorAll("section h2.return-card-title")].map(
      (title) => title.textContent,
    );
    expect(titles[0]).toBe("Área da cliente");
    // A miniatura é a página dela, mas quem usa leitor de tela não a percorre.
    await waitFor(() =>
      expect(area.querySelector(".area-thumb-screen .area-brand")).toHaveTextContent(
        "Studio Bella",
      ),
    );
    expect(within(area).queryByRole("link", { name: /Remarcar/ })).toBeNull();
    await expectNoA11yViolations(container);
  });

  test("sem a miniatura, os botões continuam", async () => {
    loyalty.appearance.mockRejectedValue(new Error("rede"));
    render(<LoyaltyHubScreen />);
    expect(
      within(await card()).getByRole("link", { name: "Personalizar a página" }),
    ).toBeVisible();
  });

  test("só com a indicação, não fala de cartão", async () => {
    listFeatures.mockResolvedValue({ enabled: ["REFERRAL"] });
    render(<LoyaltyHubScreen />);
    const area = await card();
    expect(within(area).getAllByRole("link")).toHaveLength(1);
    expect(area).not.toHaveTextContent(/cartão/iu);
  });
});

/** Acessos à página da cliente (D-260, 2026-12-30). */
describe("quem abriu a página", () => {
  const at = (minutesAgo: number) =>
    new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const visit = (parts: string[], actions: string[] = [], minutesAgo = 5) => ({
    actions,
    openedAt: at(minutesAgo),
    parts,
  });
  const profile = {
    card: card("ana"),
    enabled: true,
    entries: [],
    holderId: "c-ana",
    holderName: "Ana Paula",
    isDependent: false,
    leftBy: null,
    participates: true,
    rewards: [],
  };

  test("diz até onde foi e o que tocou, sem prometer que ela marcou", () => {
    expect(
      [[], ["CARD"], ["CARD", "UPCOMING"], ["CARD", "UPCOMING", "END"]].map(
        (parts) => reachLabel(parts as never),
      ),
    ).toEqual([
      "Viu só o início",
      "Viu só o início",
      "Viu até os próximos horários",
      "Viu a página inteira",
    ]);
    expect(touchedLabel([])).toBe("não tocou em nenhum botão");
    expect(touchedLabel(["BOOK", "CHANGE", "INVITE"])).toBe(
      "tocou em “Marcar horário”, “Remarcar” e “Enviar presente”",
    );
  });

  test("o dia é o de quem lê, também na virada do ano", () => {
    const now = new Date(2027, 0, 1, 10, 0);
    const label = (...value: [number, number, number, number, number]) =>
      openedLabel(new Date(...value).toISOString(), now);
    expect(label(2027, 0, 1, 9, 5)).toBe("hoje, às 9h05");
    expect(label(2026, 11, 31, 23, 59)).toBe("ontem, às 23h59");
    expect(label(2026, 11, 28, 19, 0)).toBe("28/12, às 19h00");
  });

  test("a lista leva ao perfil e mostra o resto quando pedem", async () => {
    loyalty.areaVisits.mockResolvedValue({
      customers: Array.from({ length: 7 }, (_, index) => ({
        customerId: `c-${index}`,
        customerName: `Pessoa ${index}`,
        last: visit(["CARD", "END"], index === 0 ? ["BOOK"] : []),
        visits: index === 0 ? 3 : 1,
      })),
      days: 30,
      total: 7,
    });
    const { container } = render(<LoyaltyHubScreen />);
    const block = (
      await screen.findByRole("heading", { name: "Quem abriu a página" })
    ).closest("section")!;
    const first = within(block).getByRole("link", { name: /Pessoa 0/u });
    expect(first).toHaveAttribute(
      "href",
      "/clientes/detalhes?id=c-0&voltar=%2Ffidelidade",
    );
    expect(first).toHaveTextContent(
      "Viu a página inteira e tocou em “Marcar horário”",
    );
    expect(first).toHaveTextContent("3 acessos");
    expect(within(block).getAllByRole("listitem")).toHaveLength(5);
    await userEvent.click(
      within(block).getByRole("button", { name: "Ver todas (7)" }),
    );
    expect(within(block).getAllByRole("listitem")).toHaveLength(7);
    await expectNoA11yViolations(container);
  });

  // Lista vazia por falha diria que ninguém abriu.
  test("ninguém abriu é diferente de não deu para ler", async () => {
    const { unmount } = render(<LoyaltyHubScreen />);
    expect(
      await screen.findByText(/Nenhuma cliente abriu a página dela/u),
    ).toBeVisible();
    unmount();
    claimSessionMemory("outra-pessoa");
    loyalty.areaVisits.mockRejectedValue(new Error("rede"));
    render(<LoyaltyHubScreen />);
    await screen.findByText("Prêmios para usar");
    expect(screen.queryByText("Quem abriu a página")).toBeNull();
  });

  test("só com a indicação ligada, a lista também aparece", async () => {
    listFeatures.mockResolvedValue({ enabled: ["REFERRAL"] });
    render(<LoyaltyHubScreen />);
    expect(
      await screen.findByRole("heading", { name: "Quem abriu a página" }),
    ).toBeVisible();
  });

  test("no perfil, o último acesso e os anteriores", async () => {
    loyalty.customer.mockResolvedValue(profile);
    loyalty.customerAreaVisits.mockResolvedValue({
      total: 12,
      visits: [visit(["CARD"]), visit(["CARD", "END"], ["CHANGE"], 9_000)],
    });
    const { container } = render(<CustomerLoyaltyCard customerId="c-ana" />);
    expect(
      await screen.findByText(
        /Abriu a página dela .+\. Viu só o início e não tocou em nenhum botão\./u,
      ),
    ).toBeVisible();
    await userEvent.click(screen.getByText("Acessos à página (12)"));
    expect(
      screen.getByText("Viu a página inteira e tocou em “Remarcar”"),
    ).toBeVisible();
    expect(screen.getByText("Os 2 mais recentes.")).toBeVisible();
    await expectNoA11yViolations(container);
  });

  test("quem nunca abriu aparece assim, e dependente não tem página", async () => {
    loyalty.customer.mockResolvedValue(profile);
    const { unmount } = render(<CustomerLoyaltyCard customerId="c-ana" />);
    expect(
      await screen.findByText("Ela ainda não abriu a página dela."),
    ).toBeVisible();
    unmount();
    loyalty.customerAreaVisits.mockClear();
    loyalty.customer.mockResolvedValue({
      ...profile,
      holderId: "c-mae",
      isDependent: true,
    });
    render(<CustomerLoyaltyCard customerId="c-leo" />);
    await screen.findByText(/Soma no cartão de/u);
    expect(loyalty.customerAreaVisits).not.toHaveBeenCalled();
  });
});
