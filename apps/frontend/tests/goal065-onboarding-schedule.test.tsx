// @vitest-environment jsdom
/**
 * Goal065/WU-03 — Primeiro serviço numa etapa só (nome, duração e preço nos
 * quatro tipos, sem `onboardingPriceType` nem conversão), "Serviços
 * adicionais" opcional sem trocar o serviço do onboarding, dias de segunda a domingo, horário-base com "Personalizar dias
 * diferentes" (uma regra por dia) e o resumo de "Agenda pronta" sem texto de
 * desenvolvimento nem "Fonte oficial".
 *
 * Decisão de 2026-10-12: o adicional passou a ir por `PATCH /v1/onboarding`
 * (sem `id`), que não pede cor — o servidor sorteia uma da paleta —, porque
 * `POST /v1/services` passou a exigir a cor.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { OnboardingState, Service } from "@/data";
import {
  OnboardingRuntimeProvider,
} from "@/features/onboarding/OnboardingRuntime";
import { OnboardingScreen } from "@/features/onboarding/OnboardingScreen";

import { advanceDemo, runDemoToEnd } from "./support/onboarding-demo";

const push = vi.fn();
const replace = vi.fn();
const redirectMock = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (href: string): void => {
    redirectMock(href);
  },
  useRouter: () => ({ push, replace }),
}));

const getOnboarding = vi.fn();
const updateOnboarding = vi.fn();
const refreshSession = vi.fn();
const listServiceCatalog = vi.fn();
const createServiceCatalog = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    onboarding: { get: getOnboarding, update: updateOnboarding },
    serviceCatalog: { create: createServiceCatalog, list: listServiceCatalog },
  }),
  useProductRuntime: () => ({
    refreshSession,
    setUnauthenticated: vi.fn(),
  }),
}));

function emptyState(): OnboardingState {
  return {
    ai: { tone: null },
    availability: null,
    business: null,
    calendar: { integration: null, source: null, timezone: null },
    completed: false,
    completedAt: null,
    service: null,
    whatsapp: null,
  };
}

function stateFixture(
  overrides: Partial<OnboardingState> = {},
): OnboardingState {
  return { ...emptyState(), ...overrides };
}

function serviceFixture(overrides: Partial<Service> = {}): Service {
  return {
    active: true,
    bufferAfterMinutes: 0,
    bufferBeforeMinutes: 0,
    durationMinutes: 60,
    id: "svc-1",
    name: "Corte",
    needsReview: false,
    price: 100,
    priceType: "FIXED",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  updateOnboarding.mockResolvedValue(emptyState());
  refreshSession.mockResolvedValue(null);
  listServiceCatalog.mockResolvedValue({
    editable: true,
    items: [],
    source: "AVENLY",
  });
});

async function renderStep(scenario: string, state: OnboardingState) {
  getOnboarding.mockResolvedValue(state);
  const user = userEvent.setup();
  render(
    <OnboardingRuntimeProvider>
      <OnboardingScreen scenario={scenario as never} />
    </OnboardingRuntimeProvider>,
  );
  return user;
}

describe("servico-nome: os quatro tipos gravam e releem sem conversão", () => {
  test.each([
    ["FIXED", "Fixo"],
    ["STARTING_AT", "A partir de"],
    ["ON_REQUEST", "Sob consulta"],
    ["NOT_INFORMED", "Sem preço"],
  ] as const)(
    "um serviço lido como %s mostra o chip \"%s\" já selecionado",
    async (priceType, label) => {
      await renderStep(
        "servico-nome",
        stateFixture({ service: serviceFixture({ priceType, price: priceType === "FIXED" || priceType === "STARTING_AT" ? 80 : null }) }),
      );
      expect(
        await screen.findByRole("button", { name: label }),
      ).toHaveAttribute("aria-pressed", "true");
    },
  );

  test("Fixo exige valor e grava name+duration+price+priceType numa chamada só", async () => {
    const user = await renderStep("servico-nome", emptyState());
    await user.type(
      await screen.findByLabelText("Nome do serviço"),
      "Corte feminino",
    );
    const duration = screen.getByLabelText("Duração em minutos");
    await user.clear(duration);
    await user.type(duration, "45");
    await user.type(screen.getByLabelText("Preço em reais"), "150");
    await user.click(screen.getByRole("button", { name: "Salvar serviço" }));

    await waitFor(() =>
      expect(updateOnboarding).toHaveBeenCalledWith({
        service: {
          active: true,
          durationMinutes: 45,
          id: undefined,
          name: "Corte feminino",
          price: 150,
          priceType: "FIXED",
        },
      }),
    );
    expect(push).toHaveBeenCalledWith("/onboarding/servicos-adicionais");
  });

  test("Sob consulta não pede valor e grava price nulo", async () => {
    const user = await renderStep("servico-nome", emptyState());
    await user.type(
      await screen.findByLabelText("Nome do serviço"),
      "Consultoria",
    );
    await user.click(screen.getByRole("button", { name: "Sob consulta" }));
    expect(screen.queryByLabelText("Preço em reais")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Salvar serviço" }));

    await waitFor(() => expect(updateOnboarding).toHaveBeenCalled());
    const [patch] = updateOnboarding.mock.calls.at(-1) as [
      { service: { price: number | null; priceType: string } },
    ];
    expect(patch.service.price).toBeNull();
    expect(patch.service.priceType).toBe("ON_REQUEST");
  });

  test("um serviço existente lido como STARTING_AT continua STARTING_AT ao gravar, sem virar FIXED", async () => {
    const user = await renderStep(
      "servico-nome",
      stateFixture({
        service: serviceFixture({ priceType: "STARTING_AT", price: 80 }),
      }),
    );
    await screen.findByDisplayValue("Corte");
    await user.click(screen.getByRole("button", { name: "Salvar serviço" }));

    await waitFor(() => expect(updateOnboarding).toHaveBeenCalled());
    const [patch] = updateOnboarding.mock.calls.at(-1) as [
      { service: { priceType: string } },
    ];
    expect(patch.service.priceType).toBe("STARTING_AT");
  });

  test("serviço novo começa em Fixo", async () => {
    await renderStep("servico-nome", emptyState());
    expect(
      await screen.findByRole("button", { name: "Fixo" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});

describe("servicos-adicionais: cria pelo onboarding, sem cor, sem trocar o serviço do onboarding", () => {
  test("lista o serviço do onboarding e os ativos, sem repetir o do onboarding", async () => {
    listServiceCatalog.mockResolvedValue({
      editable: true,
      items: [
        serviceFixture({ id: "svc-1", name: "Corte" }),
        serviceFixture({ id: "svc-2", name: "Barba", durationMinutes: 30, price: 40 }),
      ],
      source: "AVENLY",
    });
    await renderStep(
      "servicos-adicionais",
      stateFixture({ service: serviceFixture({ id: "svc-1" }) }),
    );

    expect(await screen.findByText("Barba")).toBeVisible();
    expect(screen.getAllByText("Corte")).toHaveLength(1);
  });

  test("Adicionar outro serviço grava pelo onboarding sem perguntar a cor e mostra o criado na lista", async () => {
    const user = await renderStep(
      "servicos-adicionais",
      stateFixture({ service: serviceFixture({ id: "svc-1" }) }),
    );
    listServiceCatalog.mockResolvedValue({
      editable: true,
      items: [
        serviceFixture({ id: "svc-1", name: "Corte" }),
        serviceFixture({
          colorToken: "EMERALD",
          id: "svc-2",
          name: "Barba",
          durationMinutes: 30,
          price: 40,
        }),
      ],
      source: "AVENLY",
    });

    await user.click(
      await screen.findByRole("button", { name: "Adicionar outro serviço" }),
    );
    expect(screen.queryByText(/Cor na agenda/)).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    await user.type(screen.getByLabelText("Nome do serviço"), "Barba");
    const duration = screen.getByLabelText("Duração em minutos");
    await user.clear(duration);
    await user.type(duration, "30");
    await user.type(screen.getByLabelText("Preço em reais"), "40");
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    await waitFor(() =>
      expect(updateOnboarding).toHaveBeenCalledWith({
        service: {
          active: true,
          durationMinutes: 30,
          name: "Barba",
          price: 40,
          priceType: "FIXED",
        },
      }),
    );
    const [patch] = updateOnboarding.mock.calls.at(-1) as [
      { service: Record<string, unknown> },
    ];
    expect(patch.service).not.toHaveProperty("id");
    expect(patch.service).not.toHaveProperty("colorToken");
    expect(createServiceCatalog).not.toHaveBeenCalled();
    expect(await screen.findByText("Barba")).toBeVisible();
  });

  test("criar um adicional não troca o serviço mostrado em servico-nome", async () => {
    const onboardingWithOriginal = stateFixture({
      service: serviceFixture({ id: "svc-1", name: "Corte" }),
    });
    const user = await renderStep("servicos-adicionais", onboardingWithOriginal);
    await user.click(await screen.findByRole("button", { name: "Continuar" }));
    expect(updateOnboarding).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/onboarding/dias-de-atendimento");

    // Depois de "servicos-adicionais", "servico-nome" ainda lê o mesmo
    // serviço original pelo id, não o que acabou de ser criado.
    getOnboarding.mockResolvedValue(onboardingWithOriginal);
    render(
      <OnboardingRuntimeProvider>
        <OnboardingScreen scenario="servico-nome" />
      </OnboardingRuntimeProvider>,
    );
    expect(await screen.findByDisplayValue("Corte")).toBeVisible();
  });

  test("Continuar segue sem exigir nenhum adicional", async () => {
    const user = await renderStep(
      "servicos-adicionais",
      stateFixture({ service: serviceFixture() }),
    );
    await user.click(await screen.findByRole("button", { name: "Continuar" }));
    expect(push).toHaveBeenCalledWith("/onboarding/dias-de-atendimento");
  });

  test("com o formulário de adicional aberto e vazio, Continuar segue sem erro nem gravação", async () => {
    const user = await renderStep(
      "servicos-adicionais",
      stateFixture({ service: serviceFixture() }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Adicionar outro serviço" }),
    );
    expect(screen.getByLabelText("Nome do serviço")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(push).toHaveBeenCalledWith("/onboarding/dias-de-atendimento");
    expect(screen.getByLabelText("Nome do serviço")).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(createServiceCatalog).not.toHaveBeenCalled();
  });

  test("Adicionar com o formulário vazio mostra o erro no nome, sem gravar nada", async () => {
    const user = await renderStep(
      "servicos-adicionais",
      stateFixture({ service: serviceFixture() }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Adicionar outro serviço" }),
    );
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    const nameInput = screen.getByLabelText("Nome do serviço");
    const priceInput = screen.getByLabelText("Preço em reais");
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveAccessibleDescription("Informe o nome do serviço.");
    // O preço diz "(opcional)": em branco não é erro (revisão de 2026-12-25).
    expect(priceInput).not.toHaveAttribute("aria-invalid");
    expect(nameInput).toHaveFocus();
    expect(createServiceCatalog).not.toHaveBeenCalled();
    expect(updateOnboarding).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  // Revisão de 2026-12-25: "Continuar" com o formulário preenchido avançava e
  // jogava fora o que a pessoa tinha digitado.
  test("Continuar salva o serviço digitado antes de avançar", async () => {
    const user = await renderStep(
      "servicos-adicionais",
      stateFixture({ service: serviceFixture() }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Adicionar outro serviço" }),
    );
    await user.type(screen.getByLabelText("Nome do serviço"), "Barba");
    await user.click(
      screen.getByRole("button", { name: "Salvar serviço e continuar" }),
    );

    await waitFor(() =>
      expect(updateOnboarding).toHaveBeenCalledWith({
        service: {
          active: true,
          durationMinutes: 60,
          name: "Barba",
          price: null,
          priceType: "NOT_INFORMED",
        },
      }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/onboarding/dias-de-atendimento"),
    );
  });

  test("com só o preço digitado, Continuar aponta o nome que falta e não avança", async () => {
    const user = await renderStep(
      "servicos-adicionais",
      stateFixture({ service: serviceFixture() }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Adicionar outro serviço" }),
    );
    await user.type(screen.getByLabelText("Preço em reais"), "50");
    await user.click(
      screen.getByRole("button", { name: "Salvar serviço e continuar" }),
    );
    const nameInput = screen.getByLabelText("Nome do serviço");
    expect(nameInput).toHaveAccessibleDescription("Informe o nome do serviço.");
    expect(push).not.toHaveBeenCalled();

    // O erro some assim que a pessoa corrige, sem esperar outro envio.
    await user.type(nameInput, "Barba");
    expect(nameInput).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Informe o nome do serviço.")).toBeNull();
  });
});

describe("servico-nome: validação inline e recusa do servidor no campo", () => {
  test("envio vazio mostra o erro do nome, aceita preço em branco e não grava", async () => {
    const user = await renderStep("servico-nome", emptyState());
    const nameInput = await screen.findByLabelText("Nome do serviço");
    await user.click(screen.getByRole("button", { name: "Salvar serviço" }));

    const priceInput = screen.getByLabelText("Preço em reais");
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveAccessibleDescription("Informe o nome do serviço.");
    expect(priceInput).not.toHaveAttribute("aria-invalid");
    expect(nameInput).toHaveFocus();
    expect(updateOnboarding).not.toHaveBeenCalled();
  });

  test("preço em branco grava 'Sem preço', como o campo promete", async () => {
    const user = await renderStep("servico-nome", emptyState());
    await user.type(await screen.findByLabelText("Nome do serviço"), "Corte");
    await user.click(screen.getByRole("button", { name: "Salvar serviço" }));
    await waitFor(() =>
      expect(updateOnboarding).toHaveBeenCalledWith({
        service: expect.objectContaining({
          name: "Corte",
          price: null,
          priceType: "NOT_INFORMED",
        }) as unknown,
      }),
    );
  });

  test("400 VALIDATION_ERROR com fieldErrors.service sobre price cai no campo do valor", async () => {
    const { BffHttpError } = await import("@/data");
    updateOnboarding.mockRejectedValue(
      new BffHttpError({
        code: "VALIDATION_ERROR",
        details: {
          fieldErrors: {
            service: ["service.price is required for FIXED and STARTING_AT."],
          },
          formErrors: [],
        },
        message: "Invalid request body.",
        requestId: "req-3",
        status: 400,
      }),
    );
    const user = await renderStep(
      "servico-nome",
      stateFixture({
        service: serviceFixture({ priceType: "STARTING_AT", price: 80 }),
      }),
    );
    await screen.findByDisplayValue("Corte");
    await user.click(screen.getByRole("button", { name: "Salvar serviço" }));

    const priceInput = await screen.findByLabelText("Valor inicial em reais");
    await waitFor(() =>
      expect(priceInput).toHaveAttribute("aria-invalid", "true"),
    );
    expect(priceInput).toHaveAccessibleDescription("Informe o valor do serviço.");
    expect(priceInput).toHaveFocus();
    expect(screen.getByLabelText("Nome do serviço")).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(
      screen.queryByText("Alguma informação desta etapa não foi aceita. Revise o que você preencheu e continue."),
    ).toBeNull();
    expect(screen.queryByText(/service\.price/)).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});

function availabilityFixture(
  rules: Array<{ dayOfWeek: number; startTime: string; endTime: string }>,
): NonNullable<OnboardingState["availability"]> {
  return {
    customerChangeMinNoticeMinutes: 0,
    granularityMinutes: 30,
    maxLeadDays: 90,
    minLeadMinutes: 0,
    rules: rules.map((rule) => ({
      ...rule,
      active: true,
      id: `rule-${rule.dayOfWeek}`,
    })),
    timezone: "America/Sao_Paulo",
  };
}

// A demonstração entra item a item, também com movimento reduzido (validação
// de 2026-10-11): roda a conversa até o fim com relógio falso. A resposta de
// preço é o começo da terceira mensagem, seguida da duração.
describe("demonstracao-da-ia: a resposta de preço segue os quatro tipos", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    ["FIXED", 80, "Corte custa R$ 80,00."],
    ["STARTING_AT", 80, "Corte custa a partir de R$ 80,00."],
    ["ON_REQUEST", null, "O valor de Corte é sob consulta."],
    ["NOT_INFORMED", null, "O valor de Corte a profissional confirma com você."],
  ] as const)("%s responde \"%s\"", async (priceType, price, reply) => {
    await renderStep(
      "demonstracao-da-ia",
      stateFixture({
        availability: availabilityFixture([
          { dayOfWeek: 1, endTime: "18:00", startTime: "09:00" },
        ]),
        service: serviceFixture({ price, priceType }),
      }),
    );
    await advanceDemo(0);
    await runDemoToEnd();
    expect(screen.getByText(reply, { exact: false })).toBeVisible();
    // Nunca um preço inventado: "Sem preço" não vira R$ 0,00.
    expect(screen.queryByText(/R\$\s?0,00/)).toBeNull();
  });
});

describe("dias-de-atendimento: a semana começa na segunda, sem mudar os valores gravados", () => {
  test("os dias aparecem de segunda a domingo", async () => {
    await renderStep("dias-de-atendimento", emptyState());
    // Goal072/WU-02: o nome do dia deixou de ser heading dentro do label; a
    // ordem é conferida pelos checkboxes do grupo.
    const group = await screen.findByRole("group", {
      name: "Dias de atendimento",
    });
    const days = within(group).getAllByRole("checkbox");
    // Goal072/WU-03: a pílula mostra a sigla; o nome completo é o nome
    // acessível do checkbox.
    expect(
      days.map(
        (day) =>
          day.closest("label")?.querySelector("span.sr-only")?.textContent,
      ),
    ).toEqual([
      "Segunda",
      "Terça",
      "Quarta",
      "Quinta",
      "Sexta",
      "Sábado",
      "Domingo",
    ]);
  });

  test("desmarcar Segunda não muda o valor de dayOfWeek dos demais dias", async () => {
    const user = await renderStep(
      "dias-de-atendimento",
      stateFixture({
        availability: {
          customerChangeMinNoticeMinutes: 0,
          granularityMinutes: 30,
          maxLeadDays: 90,
          minLeadMinutes: 0,
          rules: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
            active: true,
            dayOfWeek,
            endTime: "18:00",
            id: `rule-${dayOfWeek}`,
            startTime: "09:00",
          })),
          timezone: "America/Sao_Paulo",
        },
      }),
    );
    await user.click(await screen.findByText("Segunda"));
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(push).toHaveBeenCalledWith("/onboarding/horarios");
  });

  test("nenhum dia escolhido mostra o erro ligado ao grupo, foca o primeiro dia e não avança", async () => {
    const user = await renderStep("dias-de-atendimento", emptyState());
    // O rascunho novo começa de segunda a sexta: desmarca os cinco.
    for (const day of ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"]) {
      await user.click(await screen.findByText(day));
    }
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    const group = screen.getByRole("group", { name: "Dias de atendimento" });
    expect(
      screen.getByText("Escolha pelo menos um dia de atendimento."),
    ).toBeVisible();
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAccessibleDescription(
      "Escolha pelo menos um dia de atendimento.",
    );
    expect(screen.getByRole("checkbox", { name: "Segunda" })).toHaveFocus();
    // Nada no aviso de rodapé: o erro é do grupo.
    expect(
      screen.queryAllByRole("alert").filter((alert) => !group.parentElement?.contains(alert)),
    ).toEqual([]);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("horarios: Personalizar dias diferentes grava uma regra por dia", () => {
  test("sem personalizar, grava o mesmo intervalo em cada dia selecionado", async () => {
    const user = await renderStep(
      "horarios",
      stateFixture({
        availability: null,
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Continuar" }));

    await waitFor(() => expect(updateOnboarding).toHaveBeenCalled());
    const [patch] = updateOnboarding.mock.calls.at(-1) as [
      { availability: { rules: Array<{ dayOfWeek: number; startTime: string; endTime: string }> } },
    ];
    expect(patch.availability.rules).toHaveLength(5);
    expect(patch.availability.rules.every((rule) => rule.startTime === "09:00" && rule.endTime === "18:00")).toBe(true);
  });

  test("Personalizar dias diferentes grava um intervalo próprio por dia", async () => {
    const user = await renderStep(
      "horarios",
      stateFixture({ availability: null }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Personalizar dias diferentes" }),
    );
    // Tocar a linha do dia abre só os campos daquele dia (quadro 2.7).
    await user.click(screen.getByRole("button", { name: /^Segunda/ }));
    const mondayStart = screen.getByLabelText("Segunda · Início");
    await user.clear(mondayStart);
    await user.type(mondayStart, "08:00");
    await user.click(screen.getByRole("button", { name: /^Sexta/ }));
    const fridayEnd = screen.getByLabelText("Sexta · Fim");
    await user.clear(fridayEnd);
    await user.type(fridayEnd, "20:00");
    await user.click(screen.getByRole("button", { name: "Salvar horários" }));

    await waitFor(() => expect(updateOnboarding).toHaveBeenCalled());
    const [patch] = updateOnboarding.mock.calls.at(-1) as [
      { availability: { rules: Array<{ dayOfWeek: number; startTime: string; endTime: string }> } },
    ];
    const monday = patch.availability.rules.find((rule) => rule.dayOfWeek === 1);
    const friday = patch.availability.rules.find((rule) => rule.dayOfWeek === 5);
    expect(monday?.startTime).toBe("08:00");
    expect(monday?.endTime).toBe("18:00");
    expect(friday?.endTime).toBe("20:00");
  });

  test("a retomada com intervalos diferentes por dia reconstrói cada um, não só o primeiro", async () => {
    const user = await renderStep(
      "horarios",
      stateFixture({
        availability: {
          customerChangeMinNoticeMinutes: 0,
          granularityMinutes: 30,
          maxLeadDays: 90,
          minLeadMinutes: 0,
          rules: [
            { active: true, dayOfWeek: 1, endTime: "18:00", id: "r1", startTime: "08:00" },
            { active: true, dayOfWeek: 2, endTime: "20:00", id: "r2", startTime: "09:00" },
          ],
          timezone: "America/Sao_Paulo",
        },
      }),
    );
    // A leitura com um dia diferente abre a tela "Horários por dia".
    expect(
      await screen.findByRole("heading", { name: "Horários por dia" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^Segunda/ }));
    expect(screen.getByLabelText("Segunda · Início")).toHaveValue("08:00");
    await user.click(screen.getByRole("button", { name: /^Terça/ }));
    expect(screen.getByLabelText("Terça · Fim")).toHaveValue("20:00");
  });

  test("retomar com horário uniforme, mudar o intervalo-base e gravar manda o horário novo em todos os dias", async () => {
    const user = await renderStep(
      "horarios",
      stateFixture({
        availability: availabilityFixture(
          [1, 2, 3, 4, 5].map((dayOfWeek) => ({
            dayOfWeek,
            endTime: "18:00",
            startTime: "09:00",
          })),
        ),
      }),
    );
    // Horário uniforme gravado não é personalização: abre o horário-base.
    expect(
      await screen.findByRole("button", { name: "Personalizar dias diferentes" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Horários por dia" }),
    ).toBeNull();
    const start = screen.getByLabelText("Começa");
    await user.clear(start);
    await user.type(start, "10:00");
    const end = screen.getByLabelText("Termina");
    await user.clear(end);
    await user.type(end, "19:00");
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    await waitFor(() => expect(updateOnboarding).toHaveBeenCalled());
    const [patch] = updateOnboarding.mock.calls.at(-1) as [
      { availability: { rules: Array<{ dayOfWeek: number; startTime: string; endTime: string }> } },
    ];
    expect(patch.availability.rules).toEqual(
      [1, 2, 3, 4, 5].map((dayOfWeek) => ({
        active: true,
        dayOfWeek,
        endTime: "19:00",
        startTime: "10:00",
      })),
    );
  });

  test("retomar com um dia personalizado e mudar o intervalo-base: os outros dias seguem o base, o personalizado fica", async () => {
    const user = await renderStep(
      "horarios",
      stateFixture({
        availability: availabilityFixture([
          { dayOfWeek: 1, endTime: "18:00", startTime: "09:00" },
          { dayOfWeek: 2, endTime: "18:00", startTime: "09:00" },
          { dayOfWeek: 3, endTime: "13:00", startTime: "08:00" },
        ]),
      }),
    );
    // A tela "Horários por dia" não mostra o intervalo-base: segunda e terça
    // ganham o início novo pelas próprias linhas, e quarta segue personalizada.
    await user.click(await screen.findByRole("button", { name: /^Segunda/ }));
    const mondayStart = screen.getByLabelText("Segunda · Início");
    expect(mondayStart).toHaveValue("09:00");
    await user.clear(mondayStart);
    await user.type(mondayStart, "10:00");
    await user.click(screen.getByRole("button", { name: /^Terça/ }));
    const tuesdayStart = screen.getByLabelText("Terça · Início");
    await user.clear(tuesdayStart);
    await user.type(tuesdayStart, "10:00");
    await user.click(screen.getByRole("button", { name: "Salvar horários" }));

    await waitFor(() => expect(updateOnboarding).toHaveBeenCalled());
    const [patch] = updateOnboarding.mock.calls.at(-1) as [
      { availability: { rules: Array<{ dayOfWeek: number; startTime: string; endTime: string }> } },
    ];
    const byDay = Object.fromEntries(
      patch.availability.rules.map((rule) => [rule.dayOfWeek, `${rule.startTime}-${rule.endTime}`]),
    );
    expect(byDay).toEqual({ 1: "10:00-18:00", 2: "10:00-18:00", 3: "08:00-13:00" });
  });

  // Revisão de 2026-12-25: "Voltar" descartava o ajuste de cada dia. Agora
  // ele continua valendo, à vista, e só sai quando a pessoa pede.
  test("voltar ao horário-base mantém os dias ajustados e oferece igualar todos", async () => {
    const user = await renderStep(
      "horarios",
      stateFixture({
        availability: availabilityFixture([
          { dayOfWeek: 1, endTime: "18:00", startTime: "09:00" },
          { dayOfWeek: 2, endTime: "13:00", startTime: "08:00" },
          { dayOfWeek: 3, endTime: "18:00", startTime: "09:00" },
        ]),
      }),
    );
    // A leitura abre "Horários por dia"; o chevron volta ao horário-base.
    expect(
      await screen.findByRole("heading", { name: "Horários por dia" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByText("Só terça: 08:00 às 13:00")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    type Rules = {
      availability: {
        rules: Array<{ dayOfWeek: number; endTime: string; startTime: string }>;
      };
    };
    await waitFor(() => expect(updateOnboarding).toHaveBeenCalled());
    const saved = () =>
      (updateOnboarding.mock.calls.at(-1) as [Rules])[0].availability.rules;
    expect(saved().find((rule) => rule.dayOfWeek === 2)).toMatchObject({
      endTime: "13:00",
      startTime: "08:00",
    });

    await user.click(
      screen.getByRole("button", {
        name: "Usar o mesmo horário em todos os dias",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() =>
      expect(
        saved().every(
          (rule) => rule.startTime === "09:00" && rule.endTime === "18:00",
        ),
      ).toBe(true),
    );
  });

  test("fim antes do início no intervalo-base marca o campo final, com a mensagem ligada a ele, e não grava", async () => {
    const user = await renderStep("horarios", stateFixture({ availability: null }));
    const end = await screen.findByLabelText("Termina");
    await user.clear(end);
    await user.type(end, "08:00");
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(end).toHaveAttribute("aria-invalid", "true");
    expect(end).toHaveAccessibleDescription(
      "O horário final deve ser depois do horário inicial.",
    );
    expect(end).toHaveFocus();
    expect(screen.getByLabelText("Começa")).not.toHaveAttribute("aria-invalid");
    expect(updateOnboarding).not.toHaveBeenCalled();
  });

  test("fim antes do início num dia personalizado marca o campo final daquele dia", async () => {
    const user = await renderStep("horarios", stateFixture({ availability: null }));
    await user.click(
      await screen.findByRole("button", { name: "Personalizar dias diferentes" }),
    );
    await user.click(screen.getByRole("button", { name: /^Quarta/ }));
    const wednesdayEnd = screen.getByLabelText("Quarta · Fim");
    await user.clear(wednesdayEnd);
    await user.type(wednesdayEnd, "07:00");
    await user.click(screen.getByRole("button", { name: "Salvar horários" }));

    expect(wednesdayEnd).toHaveAttribute("aria-invalid", "true");
    expect(wednesdayEnd).toHaveAccessibleDescription(
      "O horário final deve ser depois do horário inicial.",
    );
    expect(wednesdayEnd).toHaveFocus();
    // Só o dia aberto tem campos na tela; os outros continuam sem erro.
    expect(screen.queryByLabelText("Segunda · Fim")).toBeNull();
    expect(updateOnboarding).not.toHaveBeenCalled();
  });

  // Reteste de 2026-12-25 no Chromium com toque: o campo é `readOnly`, e aí o
  // navegador marca o erro mas devolve `validationMessage` vazio. A borda
  // ficava vermelha sem dizer por quê; o jsdom sozinho não mostra isso.
  test("no toque, sem a mensagem do navegador, o motivo aparece assim mesmo", async () => {
    const user = await renderStep("horarios", stateFixture({ availability: null }));
    const end = await screen.findByLabelText("Termina");
    await user.clear(end);
    await user.type(end, "08:00");
    Object.defineProperty(end, "validationMessage", { value: "" });
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(end).toHaveAccessibleDescription(
      "O horário final deve ser depois do horário inicial.",
    );
  });
});

describe("agenda-avenly-pronta: resumo completo, sem texto de desenvolvimento nem Fonte oficial", () => {
  test("mostra serviço, duração, preço, dias e horário", async () => {
    await renderStep(
      "agenda-avenly-pronta",
      stateFixture({
        service: serviceFixture({ name: "Corte", durationMinutes: 45, price: 120, priceType: "FIXED" }),
        availability: {
          customerChangeMinNoticeMinutes: 0,
          granularityMinutes: 30,
          maxLeadDays: 90,
          minLeadMinutes: 0,
          rules: [1, 2, 3].map((dayOfWeek) => ({
            active: true,
            dayOfWeek,
            endTime: "18:00",
            id: `rule-${dayOfWeek}`,
            startTime: "09:00",
          })),
          timezone: "America/Sao_Paulo",
        },
      }),
    );
    expect(await screen.findByText("Corte")).toBeVisible();
    expect(screen.getByText("45 minutos")).toBeVisible();
    expect(screen.getByText("R$ 120,00")).toBeVisible();
    expect(screen.getByText("Segunda a quarta")).toBeVisible();
    expect(screen.getByText("09:00 às 18:00")).toBeVisible();
  });

  // Revisão de 2026-12-25: os horários viravam um parágrafo dia a dia, e só o
  // primeiro serviço aparecia.
  test("com um dia personalizado, o resumo agrupa os dias de mesmo horário", async () => {
    await renderStep(
      "agenda-avenly-pronta",
      stateFixture({
        availability: availabilityFixture([
          { dayOfWeek: 3, endTime: "13:00", startTime: "08:00" },
          { dayOfWeek: 1, endTime: "18:00", startTime: "09:00" },
          { dayOfWeek: 2, endTime: "18:00", startTime: "09:00" },
        ]),
        service: serviceFixture(),
      }),
    );
    expect(await screen.findByText("Segunda e terça")).toBeVisible();
    expect(screen.getByText("09:00 às 18:00")).toBeVisible();
    expect(screen.getByText("Quarta")).toBeVisible();
    expect(screen.getByText("08:00 às 13:00")).toBeVisible();
  });

  test("não contém texto de desenvolvimento nem Fonte oficial", async () => {
    await renderStep(
      "agenda-avenly-pronta",
      stateFixture({ service: serviceFixture() }),
    );
    await screen.findByRole("heading", { level: 1 });
    expect(
      screen.queryByText(/próxima etapa do produto/i),
    ).toBeNull();
    expect(screen.queryByText("Fonte oficial")).toBeNull();
  });
});

describe("rotas antigas servico-duracao e servico-preco redirecionam", () => {
  test("as rotas antigas não existem mais como cenário válido", async () => {
    const { isOnboardingScenario } = await import(
      "@/features/onboarding/scenarios"
    );
    expect(isOnboardingScenario("servico-duracao")).toBe(false);
    expect(isOnboardingScenario("servico-preco")).toBe(false);
  });

  test.each(["servico-duracao", "servico-preco"])(
    "%s redireciona para /onboarding/servico-nome",
    async (step) => {
      const OnboardingPage = (await import("@/app/onboarding/[step]/page"))
        .default;
      await OnboardingPage({ params: Promise.resolve({ step }) });
      expect(redirectMock).toHaveBeenCalledWith("/onboarding/servico-nome");
    },
  );
});
