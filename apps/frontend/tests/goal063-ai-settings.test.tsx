// @vitest-environment jsdom
/**
 * Goal063 §3 — Configurações › IA sem interruptor, com o teste real.
 *
 * O que esta suíte prova, pelo que a usuária encontra:
 *
 * - não há checkbox em estado nenhum;
 * - IA ativa: "Pausar atendimento", com a confirmação que já existia, e
 *   nenhuma entrada para o teste;
 * - IA pausada com teste válido: "Retomar atendimento", que envia
 *   `enabled: true`, e nenhuma entrada para o teste;
 * - sem teste válido e com WhatsApp conectado: o texto diz que a IA só liga
 *   depois do teste real e a tela oferece o mesmo teste do onboarding
 *   (módulo compartilhado); teste superado por troca de canal conta como sem
 *   teste;
 * - sem teste válido e sem WhatsApp: o texto diz isso e leva a
 *   `/configuracoes/whatsapp`, sem oferecer o teste;
 * - a recusa `AI_ACTIVATION_TEST_REQUIRED` faz a tela reler o estado e
 *   mostrar o caso "sem teste válido", não um erro genérico;
 * - salvar o estilo envia o ligado lido, nunca um valor do formulário;
 * - nenhum texto contém termo técnico proibido.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  type ActivationTestRun,
  BffHttpError,
  type SettingsState,
} from "@/data";

import { expectNoA11yViolations } from "./support/a11y";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const getSettings = vi.fn();
const updateAi = vi.fn();
const getWhatsapp = vi.fn();
const getActivationTest = vi.fn();
const startActivationTest = vi.fn();
const restartActivationTest = vi.fn();
const statusGet = vi.fn();
const getNotificationPreferences = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    activationTest: {
      get: getActivationTest,
      restart: restartActivationTest,
      start: startActivationTest,
    },
    notifications: {
      getPreferences: getNotificationPreferences,
      summary: () =>
        Promise.resolve({
          byLevel: { ATTENTION: 0, CRITICAL: 0, INFO: 0 },
          openConditionsCount: 0,
          unreadCount: 0,
        }),
    },
    settings: { get: getSettings, updateAi },
    status: { get: statusGet },
    whatsapp: { get: getWhatsapp },
  }),
}));

// Conhecimento e "Outras informações" têm suítes próprias e não mudam aqui.
vi.mock("@/features/knowledge/KnowledgeSection", () => ({
  KnowledgeSection: () => null,
}));
vi.mock("@/features/knowledge/OtherInfoSection", () => ({
  OtherInfoSection: () => null,
}));

import { AiSettings } from "@/features/settings/AiSettings";
import { SystemStatusProvider } from "@/shared/runtime/systemStatus";

const MILESTONES = [
  "MESSAGE_SENT",
  "SERVICE_IDENTIFIED",
  "PRICE_INFORMED",
  "AVAILABILITY_CHECKED",
  "SLOT_SELECTED",
  "APPOINTMENT_CONFIRMED",
] as const;

function runFixture(
  overrides: Partial<ActivationTestRun> = {},
): ActivationTestRun {
  const state = overrides.state ?? "SUCCEEDED";
  return {
    id: "run-1",
    state,
    terminal: state !== "RUNNING" && state !== "PAUSED_BY_HUMAN",
    startedAt: "2026-09-14T12:00:00.000Z",
    finishedAt: "2026-09-14T12:05:00.000Z",
    pausedAt: null,
    currentStep: null,
    completedStep: null,
    attempts: 1,
    maxAttempts: 3,
    failedStep: null,
    failedStepLabel: null,
    failureCode: null,
    appointmentId: null,
    channelId: "channel-1",
    supersededByChannelChange: false,
    cleanupState: "CLEAN",
    cleanupAt: "2026-09-14T12:06:00.000Z",
    cleanupResidue: [],
    milestones: MILESTONES.map((milestone) => ({
      milestone,
      reached: state === "SUCCEEDED",
      reachedAt: state === "SUCCEEDED" ? "2026-09-14T12:01:00.000Z" : null,
      sourceKind: state === "SUCCEEDED" ? ("MESSAGE" as const) : null,
      sourceId: state === "SUCCEEDED" ? `fact-${milestone}` : null,
    })),
    ...overrides,
  };
}

function settingsFixture(
  ai: SettingsState["ai"] = { enabled: false, tone: "BALANCED" },
): SettingsState {
  return {
    ai,
    availability: {
      customerChangeMinNoticeMinutes: 0,
      granularityMinutes: 30,
      maxLeadDays: 90,
      minLeadMinutes: 0,
      rules: [],
      timezone: "America/Sao_Paulo",
    },
    business: {
      address: "Rua Um, 100",
      category: "Beleza",
      contextProjectionStatus: "PROJECTED",
      currency: "BRL",
      language: "pt-BR",
      modalities: ["ON_SITE"],
      name: "Studio Marina",
      timezone: "America/Sao_Paulo",
    },
    calendar: {
      capabilities: {
        createAppointments: true,
        manageAvailability: true,
        manageCustomers: true,
        manageServices: true,
        migrate: true,
      },
      integration: null,
      source: "AVENLY",
      timezone: "America/Sao_Paulo",
    },
  };
}

const CONNECTED = { phoneNumber: "5511999990000", status: "CONNECTED" };
const DISCONNECTED = { phoneNumber: null, status: "DISCONNECTED" };

const FORBIDDEN =
  /\b(token|API|HTTP|run|projeção|reconciliação|desired|effective)\b/i;

function renderAi(settings: SettingsState) {
  const onSaved = vi.fn();
  const utils = render(<AiSettings settings={settings} onSaved={onSaved} />);
  return { ...utils, onSaved };
}

/** O teste real aparece como seção própria, com o título "Teste real". */
function testSection() {
  return screen.queryByRole("region", { name: "Teste real" });
}

beforeEach(() => {
  for (const mock of [
    getSettings,
    updateAi,
    getWhatsapp,
    getActivationTest,
    startActivationTest,
    restartActivationTest,
    statusGet,
    getNotificationPreferences,
  ]) {
    mock.mockReset();
  }
  // O aviso "IA marcou um horário" é um checkbox próprio (Goal104). Aqui a
  // leitura falha de propósito: a linha some e "sem checkbox" segue falando só
  // do interruptor de ativação.
  getNotificationPreferences.mockRejectedValue(new Error("fora desta suíte"));
  getWhatsapp.mockResolvedValue(CONNECTED);
  getActivationTest.mockResolvedValue(null);
});

describe("Configurações › IA: sem interruptor, estado lido e a ação dele", () => {
  test("IA ativa: 'Pausar atendimento' com confirmação, sem checkbox e sem teste", async () => {
    const user = userEvent.setup();
    const paused = settingsFixture({ enabled: false, tone: "CASUAL" });
    updateAi.mockResolvedValue(paused);
    const { container, onSaved } = renderAi(
      settingsFixture({ enabled: true, tone: "CASUAL" }),
    );

    expect(screen.getByText("Atendendo pelo WhatsApp")).toBeVisible();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(testSection()).toBeNull();
    expect(screen.queryByRole("button", { name: "Iniciar teste" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Retomar atendimento" }),
    ).toBeNull();
    // Com a IA ativa não há teste a oferecer: a tela nem lê a execução.
    expect(getActivationTest).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Pausar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Pausar atendimento automático?",
    });
    expect(updateAi).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Pausar atendimento" }),
    );

    await waitFor(() => {
      expect(updateAi).toHaveBeenCalledWith({ enabled: false, tone: "CASUAL" });
    });
    expect(onSaved).toHaveBeenCalledWith(paused);
    expect(container.textContent ?? "").not.toMatch(FORBIDDEN);
  });

  test("IA pausada com teste válido: 'Retomar atendimento' envia enabled:true, sem teste", async () => {
    const user = userEvent.setup();
    getActivationTest.mockResolvedValue(runFixture());
    const resumed = settingsFixture({ enabled: true, tone: "BALANCED" });
    updateAi.mockResolvedValue(resumed);
    const { container, onSaved } = renderAi(settingsFixture());

    const resume = await screen.findByRole("button", {
      name: "Retomar atendimento",
    });
    expect(screen.getByText(/está pausado/)).toBeVisible();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(testSection()).toBeNull();
    expect(container.textContent ?? "").not.toMatch(FORBIDDEN);

    await user.click(resume);

    await waitFor(() => {
      expect(updateAi).toHaveBeenCalledWith({
        enabled: true,
        tone: "BALANCED",
      });
    });
    expect(onSaved).toHaveBeenCalledWith(resumed);
  });

  test("sem teste válido, com WhatsApp: oferece o mesmo teste do onboarding e o inicia", async () => {
    const user = userEvent.setup();
    getActivationTest.mockResolvedValue(null);
    startActivationTest.mockResolvedValue(runFixture({ state: "RUNNING" }));
    const { container } = renderAi(settingsFixture());

    expect(
      await screen.findByText(/A IA só liga depois do teste real\./),
    ).toBeVisible();
    const section = await screen.findByRole("region", { name: "Teste real" });
    // A introdução é a do módulo compartilhado, a mesma do onboarding.
    expect(
      within(section).getByText(
        "Um cliente simulado pergunta o preço de um serviço e pede um horário.",
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Retomar atendimento" }),
    ).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(container.textContent ?? "").not.toMatch(FORBIDDEN);
    await expectNoA11yViolations(container);

    getActivationTest.mockResolvedValue(
      runFixture({ state: "RUNNING", finishedAt: null }),
    );
    await user.click(
      within(section).getByRole("button", { name: "Iniciar teste" }),
    );

    await waitFor(() => {
      expect(startActivationTest).toHaveBeenCalledWith("5511999990000");
    });
    // Progresso compartilhado: os marcos lidos do servidor.
    expect(await within(section).findByText(/Mensagem enviada/)).toBeVisible();
    expect(
      within(section).getByText(/O resultado aparece aqui sozinho/),
    ).toBeVisible();
  });

  // Revisão de 2026-12-25: com o teste concluído e a IA já ligada no servidor,
  // a tela seguia em "IA desligada" até clicarem em "Ver resultado".
  test("o fim do teste aparece sozinho e relê as configurações", async () => {
    const user = userEvent.setup();
    getActivationTest.mockResolvedValue(null);
    startActivationTest.mockResolvedValue(runFixture({ state: "RUNNING" }));
    const { onSaved } = renderAi(settingsFixture());
    const section = await screen.findByRole("region", { name: "Teste real" });

    getActivationTest.mockResolvedValue(runFixture());
    await user.click(
      within(section).getByRole("button", { name: "Iniciar teste" }),
    );

    expect(
      await within(section).findByRole("button", { name: "Continuar" }),
    ).toBeVisible();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Ver resultado" })).toBeNull();
  });

  test("teste que terminou bem mas foi superado por troca de canal conta como sem teste", async () => {
    getActivationTest.mockResolvedValue(
      runFixture({ supersededByChannelChange: true }),
    );
    renderAi(settingsFixture());

    const section = await screen.findByRole("region", { name: "Teste real" });
    expect(
      within(section).getByRole("button", { name: "Iniciar teste" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Retomar atendimento" }),
    ).toBeNull();
  });

  test("sem teste válido e sem WhatsApp: leva a /configuracoes/whatsapp e não oferece o teste", async () => {
    getWhatsapp.mockResolvedValue(DISCONNECTED);
    const { container } = renderAi(settingsFixture());

    const connect = await screen.findByRole("link", {
      name: "Conectar WhatsApp",
    });
    expect(connect).toHaveAttribute("href", "/configuracoes/whatsapp");
    expect(
      screen.getByText(/o teste precisa do seu WhatsApp conectado/),
    ).toBeVisible();
    expect(testSection()).toBeNull();
    expect(screen.queryByRole("button", { name: "Iniciar teste" })).toBeNull();
    expect(container.textContent ?? "").not.toMatch(FORBIDDEN);
  });

  test("a recusa AI_ACTIVATION_TEST_REQUIRED relê o estado e mostra o caso sem teste válido", async () => {
    const user = userEvent.setup();
    // Leitura inicial: havia teste válido. Entre a leitura e o clique ele
    // deixou de valer; o BFF recusa e a tela relê.
    getActivationTest.mockResolvedValueOnce(runFixture());
    updateAi.mockRejectedValue(
      new BffHttpError({
        code: "AI_ACTIVATION_TEST_REQUIRED",
        message: "A successful, still-valid real activation test is required.",
        requestId: "req-1",
        status: 409,
      }),
    );
    getSettings.mockResolvedValue(settingsFixture());
    getActivationTest.mockResolvedValue(
      runFixture({ supersededByChannelChange: true }),
    );
    const { container } = renderAi(settingsFixture());

    await user.click(
      await screen.findByRole("button", { name: "Retomar atendimento" }),
    );

    const section = await screen.findByRole("region", { name: "Teste real" });
    expect(getSettings).toHaveBeenCalled();
    expect(
      within(section).getByRole("button", { name: "Iniciar teste" }),
    ).toBeVisible();
    expect(
      screen.getByText(/A IA só liga depois de um teste real que terminou bem/),
    ).toBeVisible();
    expect(screen.queryByText(/Não foi possível/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Retomar atendimento" }),
    ).toBeNull();
    expect(container.textContent ?? "").not.toMatch(FORBIDDEN);
  });

  test.each([
    ["ativa", true],
    ["desligada", false],
  ] as const)(
    "salvar o estilo com a IA %s envia o ligado lido, nunca um valor do formulário",
    async (_label, enabled) => {
      const user = userEvent.setup();
      updateAi.mockResolvedValue(settingsFixture({ enabled, tone: "CASUAL" }));
      renderAi(settingsFixture({ enabled, tone: "BALANCED" }));
      if (!enabled) await screen.findByRole("region", { name: "Teste real" });

      await user.click(screen.getByRole("radio", { name: /^Descontraída/ }));

      await waitFor(() => {
        expect(updateAi).toHaveBeenCalledWith({ enabled, tone: "CASUAL" });
      });
      expect(updateAi).toHaveBeenCalledTimes(1);
    },
  );
});

describe("WhatsApp desconectado pausa a IA na tela (pedido de 2026-10-16)", () => {
  function statusWith(whatsappStatus: "CONNECTED" | "DISCONNECTED") {
    return {
      accountDeletion: { dueAt: null, status: "NONE" },
      ai: {
        desiredEnabled: true,
        effectiveEnabled: whatsappStatus === "CONNECTED",
        reconciled: "NOOP",
        state: whatsappStatus === "CONNECTED" ? "ACTIVE" : "INACTIVE",
      },
      degraded: false,
      whatsapp: {
        checkedAt: "2026-10-16T12:00:00.000Z",
        phoneNumber: whatsappStatus === "CONNECTED" ? "5511999990000" : null,
        status: whatsappStatus,
      },
    };
  }

  function renderWithStatus(settings: SettingsState) {
    return render(
      <SystemStatusProvider>
        <AiSettings settings={settings} onSaved={vi.fn()} />
      </SystemStatusProvider>,
    );
  }

  test("IA ligada nas configurações, WhatsApp desconectado: 'IA pausada', sem 'Pausar', com 'Reconectar WhatsApp'", async () => {
    statusGet.mockResolvedValue(statusWith("DISCONNECTED"));
    getWhatsapp.mockResolvedValue(DISCONNECTED);
    renderWithStatus(settingsFixture({ enabled: true, tone: "CASUAL" }));

    expect(
      await screen.findByRole("heading", { name: "IA pausada" }),
    ).toBeVisible();
    expect(
      screen.getByText(/Quando ele reconectar, ela volta a atender sozinha/),
    ).toBeVisible();
    expect(screen.queryByText("Atendendo pelo WhatsApp")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pausar" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Reconectar WhatsApp" }),
    ).toHaveAttribute("href", "/configuracoes/whatsapp");
    // A escolha gravada não muda: nada é enviado para desligar a IA.
    expect(updateAi).not.toHaveBeenCalled();
    // Nem teste real a oferecer: a IA não está desligada, só sem WhatsApp.
    expect(testSection()).toBeNull();
  });

  // Revisão de 2026-12-25: com o WhatsApp caído, trocar só o estilo gravava
  // `enabled: false`. Ao reconectar, a IA seguia desligada e pedia o teste real.
  test("trocar o estilo com o WhatsApp desconectado não desliga a IA", async () => {
    const user = userEvent.setup();
    statusGet.mockResolvedValue(statusWith("DISCONNECTED"));
    updateAi.mockResolvedValue(
      settingsFixture({ enabled: true, tone: "PROFESSIONAL" }),
    );
    renderWithStatus(settingsFixture({ enabled: true, tone: "CASUAL" }));
    await screen.findByRole("heading", { name: "IA pausada" });

    await user.click(screen.getByRole("radio", { name: /^Profissional/ }));

    await waitFor(() =>
      expect(updateAi).toHaveBeenCalledWith({
        enabled: true,
        tone: "PROFESSIONAL",
      }),
    );
  });

  // Revisão de 2026-12-25: depois de pausar, a lista e a barra lateral seguiam
  // com "IA ativa" por até 45 s, ao lado de "IA pausada".
  test("pausar relê o estado do sistema na hora e avisa que lembretes também param", async () => {
    const user = userEvent.setup();
    statusGet.mockResolvedValue(statusWith("CONNECTED"));
    updateAi.mockResolvedValue(
      settingsFixture({ enabled: false, tone: "CASUAL" }),
    );
    renderWithStatus(settingsFixture({ enabled: true, tone: "CASUAL" }));
    await waitFor(() => expect(statusGet).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole("button", { name: "Pausar" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(
      /lembretes e avisos de alteração desse período não são enviados, nem depois de retomar/,
    );
    await user.click(screen.getByRole("button", { name: "Pausar atendimento" }));

    await waitFor(() => expect(statusGet).toHaveBeenCalledTimes(2));
  });

  test("com o WhatsApp conectado, a mesma IA ligada aparece ativa", async () => {
    statusGet.mockResolvedValue(statusWith("CONNECTED"));
    renderWithStatus(settingsFixture({ enabled: true, tone: "CASUAL" }));

    await waitFor(() => expect(statusGet).toHaveBeenCalled());
    expect(
      await screen.findByRole("heading", { name: "IA ativa" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Pausar" })).toBeVisible();
  });
});

// D-208 — "Como a IA envia as mensagens": duas opções, a prévia em balões
// muda ao vivo com a escolha, e salvar leva o ligado e o estilo gravados.
describe("Como a IA envia as mensagens (D-208)", () => {
  function deliveryGroup() {
    return screen.getByRole("radiogroup", {
      name: "Como a IA envia as mensagens",
    });
  }
  function previewRegion() {
    return screen.getByRole("region", {
      name: "Exemplo de como chega para a cliente",
    });
  }

  test("sem escolha gravada, vale várias mensagens curtas, com um balão por mensagem", async () => {
    const { container } = renderAi(settingsFixture());

    const group = deliveryGroup();
    expect(
      within(group).getByRole("radio", { name: /^Em várias mensagens curtas/ }),
    ).toBeChecked();
    expect(
      within(group).getByRole("radio", { name: /^Em uma mensagem só/ }),
    ).not.toBeChecked();
    expect(group).toHaveAccessibleDescription(
      /lembretes, confirmações de presença, avisos de alteração e mensagens de retorno/,
    );
    const items = within(previewRegion()).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Oi, Ana!",
      "Tudo bem?",
      "Seu último atendimento completa 15 dias hoje.",
      "Quer que eu já reserve um horário?",
      expect.stringMatching(/^Tenho amanhã às 10h ou .+ às 15h\.$/u),
    ]);
    await waitFor(() =>
      expect(getNotificationPreferences).toHaveBeenCalled(),
    );
    await expectNoA11yViolations(container);
  });

  test("escolher uma mensagem só grava, avisa e mostra um balão", async () => {
    const user = userEvent.setup();
    const saved = settingsFixture({
      enabled: true,
      tone: "CASUAL",
      messageDelivery: "SINGLE",
    });
    updateAi.mockResolvedValue(saved);
    const { onSaved } = renderAi(
      settingsFixture({ enabled: true, tone: "CASUAL" }),
    );

    await user.click(
      within(deliveryGroup()).getByRole("radio", {
        name: /^Em uma mensagem só/,
      }),
    );

    await waitFor(() =>
      expect(updateAi).toHaveBeenCalledWith({
        enabled: true,
        tone: "CASUAL",
        messageDelivery: "SINGLE",
      }),
    );
    expect(onSaved).toHaveBeenCalledWith(saved);
    expect(within(previewRegion()).queryByRole("list")).toBeNull();
    expect(previewRegion()).toHaveTextContent(
      /Oii, Ana! Tudo bem\? 😊\s+Seu último atendimento completa 15 dias hoje\./u,
    );
  });

  test("falha ao gravar volta à escolha anterior com a mensagem de erro", async () => {
    const user = userEvent.setup();
    updateAi.mockRejectedValue(new Error("falhou"));
    renderAi(settingsFixture({ enabled: false, tone: "BALANCED" }));

    await user.click(
      within(deliveryGroup()).getByRole("radio", {
        name: /^Em uma mensagem só/,
      }),
    );

    expect(
      await screen.findByText("Não foi possível salvar o envio das mensagens."),
    ).toBeVisible();
    expect(
      within(deliveryGroup()).getByRole("radio", {
        name: /^Em várias mensagens curtas/,
      }),
    ).toBeChecked();
  });
});
