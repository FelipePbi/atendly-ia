// @vitest-environment jsdom
/**
 * Goal018/WU-11 — o bloco "Seu negócio" coleta segmento (frequentes + "Outro"),
 * nome, modalidades múltiplas e endereço condicional em
 * `configuracoes/negocio` (`ProductSettingsScreen`, como está, sem
 * redecomposição).
 *
 * O onboarding equivalente (`dados-do-negocio`) foi dividido em três etapas
 * (`segmento-e-nome`, `modalidade`, `endereco`) mais `boas-vindas` pelo
 * Goal065/WU-02 — a suíte antiga deste arquivo testava as quatro como uma
 * tela só e foi substituída por `goal065-onboarding-business.test.tsx`, que
 * cobre o novo encadeamento e a validação inline por campo.
 *
 * O que esta suíte prova pelo que a usuária encontra, em Configurações:
 * - nenhuma modalidade escolhida bloqueia o salvamento com uma mensagem;
 * - `ON_SITE` exige cada parte obrigatória do endereço não vazia antes de
 *   salvar;
 * - desmarcar `ON_SITE` depois de ter digitado um endereço preserva o
 *   endereço já gravado: o payload não envia `address` nem `addressParts` (§1 do Goal018:
 *   retirar ON_SITE não apaga o endereço, só deixa de exigi-lo);
 * - o payload de `updateBusiness` é exatamente o que a tela mostra, e o
 *   aviso de projeção pendente aparece quando o servidor devolve
 *   `contextProjectionStatus: "PENDING"`.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { SettingsState } from "@/data";
import { ProductSettingsScreen } from "@/features/settings/ProductSettingsScreen";
import { timezoneChangeEffect, timezoneOptions } from "@/features/settings/timezones";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";

import {
  addressField,
  composedAddress,
  fillAddress,
  FLORES_ADDRESS,
  settingsAddressGroup,
} from "./support/address";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
}));

const getSettings = vi.fn();
const updateBusiness = vi.fn();
const getWhatsapp = vi.fn();
const refreshSession = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    // Goal104: o resumo de "O que a IA sabe responder" lê a base; sem ela, a linha fica sem valor.
    knowledge: {
      getOtherInfo: () => Promise.reject(new Error("fora do escopo")),
      list: () => Promise.reject(new Error("fora do escopo")),
    },
    settings: { get: getSettings, updateBusiness },
    whatsapp: { get: getWhatsapp },
  }),
  useProductRuntime: () => ({
    refreshSession,
    session: { businessProfile: { businessName: "Studio Marina" } },
    setUnauthenticated: vi.fn(),
  }),
}));

function settingsFixture(
  overrides: Partial<NonNullable<SettingsState["business"]>> = {},
): SettingsState {
  return {
    ai: { enabled: false, tone: null },
    availability: null,
    business: {
      address: null,
      category: "Beleza",
      contextProjectionStatus: "PROJECTED",
      currency: "BRL",
      language: "pt-BR",
      modalities: [],
      name: "Studio Marina",
      timezone: "America/Sao_Paulo",
      ...overrides,
    },
    calendar: {
      capabilities: {
        createAppointments: false,
        manageAvailability: false,
        manageCustomers: false,
        manageServices: false,
        migrate: false,
      },
      integration: null,
      source: null,
      timezone: null,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  refreshSession.mockResolvedValue(null);
  getWhatsapp.mockResolvedValue(null);
});

describe("configurações/negocio: BusinessSettings dentro de ProductSettingsScreen", () => {
  async function renderSettings(
    fixture: SettingsState = settingsFixture({ modalities: ["ONLINE"] }),
  ) {
    getSettings.mockResolvedValue(fixture);
    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductSettingsScreen scenario="business" />
      </ShellConfigProvider>,
    );
    // Goal088 (N1): o editor abre sob demanda pela linha com `›`.
    await user.click(await screen.findByRole("button", { name: /^Nome/ }));
    await screen.findByLabelText("Nome do negócio");
    return user;
  }

  test("segmento oferece frequentes mais 'Outro' com texto livre", async () => {
    await renderSettings(
      settingsFixture({ category: "Cabelo", modalities: ["ONLINE"] }),
    );
    expect(screen.getByRole("button", { name: "Cabelo" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Barbearia" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Outro" })).toBeVisible();
    expect(
      screen.queryByPlaceholderText("Qual é o seu segmento?"),
    ).toBeNull();
  });

  test("sem modalidade escolhida, bloqueia o salvamento com mensagem", async () => {
    const user = await renderSettings(settingsFixture({ modalities: [] }));
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(
      await screen.findByText("Escolha ao menos uma modalidade de atendimento."),
    ).toBeVisible();
    expect(updateBusiness).not.toHaveBeenCalled();
  });

  test("ON_SITE com endereço só espaços bloqueia o salvamento com mensagem", async () => {
    // Mesmo raciocínio do onboarding: `required` já barra vazio, então a
    // prova do trim() usa partes só de espaços.
    const user = await renderSettings(settingsFixture({ modalities: [] }));
    await user.click(screen.getByText("Local próprio"));
    const group = await settingsAddressGroup();
    await fillAddress(
      user,
      {
        ...FLORES_ADDRESS,
        city: "   ",
        district: "   ",
        number: "   ",
        street: "   ",
      },
      group,
    );
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    // `noValidate` com erro abaixo de cada campo, igual ao onboarding: o
    // padrão "não só espaços" de cada parte barra o envio com mensagem
    // própria, sem o balão nativo do navegador.
    expect(addressField("Rua", group)).toHaveAccessibleDescription(
      "Informe a rua.",
    );
    expect(addressField("Número", group)).toHaveAccessibleDescription(
      "Informe o número.",
    );
    expect(addressField("Bairro", group)).toHaveAccessibleDescription(
      "Informe o bairro.",
    );
    expect(addressField("Cidade", group)).toHaveAccessibleDescription(
      "Informe a cidade.",
    );
    expect(addressField("Rua", group)).toHaveAttribute("aria-invalid", "true");
    expect(addressField("Rua", group)).toHaveFocus();
    expect(addressField("CEP", group)).not.toHaveAttribute("aria-invalid");
    expect(updateBusiness).not.toHaveBeenCalled();
  });

  test("ON_SITE com endereço envia o payload exato a updateBusiness e mostra confirmação", async () => {
    updateBusiness.mockResolvedValue(
      settingsFixture({
        address: composedAddress(FLORES_ADDRESS),
        addressParts: FLORES_ADDRESS,
        modalities: ["ON_SITE"],
      }),
    );
    const user = await renderSettings(settingsFixture({ modalities: [] }));
    await user.click(screen.getByText("Local próprio"));
    await fillAddress(
      user,
      { ...FLORES_ADDRESS, complement: " Sala 2 ", street: " Rua das Flores " },
      await settingsAddressGroup(),
    );
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(updateBusiness).toHaveBeenCalledWith({
        addressParts: {
          city: "São Paulo",
          complement: "Sala 2",
          district: "Centro",
          number: "100",
          postalCode: "01310100",
          state: "SP",
          street: "Rua das Flores",
        },
        category: "Beleza",
        modalities: ["ON_SITE"],
        name: "Studio Marina",
        timezone: "America/Sao_Paulo",
      }),
    );
    // Salvou: volta às linhas. Antes o formulário ficava aberto e a única saída
    // era "Cancelar" (revisão de 2026-12-25).
    expect(
      await screen.findByRole("button", { name: /^Endereço/ }),
    ).toHaveTextContent("Rua das Flores");
    expect(screen.queryByLabelText("Nome do negócio")).toBeNull();
  });

  test("desmarcar ON_SITE depois de digitar o endereço envia updateBusiness sem a chave address", async () => {
    const user = await renderSettings(settingsFixture({ modalities: [] }));
    await user.click(screen.getByText("Local próprio"));
    await fillAddress(user, FLORES_ADDRESS, await settingsAddressGroup());
    // Desmarca ON_SITE e escolhe Online no lugar.
    await user.click(screen.getByText("Local próprio"));
    await user.click(screen.getByText("Online"));
    expect(
      screen.queryByRole("group", { name: "Endereço do seu espaço" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(updateBusiness).toHaveBeenCalled());
    expect(updateBusiness).toHaveBeenCalledWith({
      category: "Beleza",
      modalities: ["ONLINE"],
      name: "Studio Marina",
      timezone: "America/Sao_Paulo",
    });
    // Nem o texto nem as partes: o endereço gravado fica como está.
    const payload: unknown = updateBusiness.mock.calls[0]?.[0];
    expect(payload).not.toHaveProperty("address");
    expect(payload).not.toHaveProperty("addressParts");
  });

  test("aviso de projeção pendente aparece quando o servidor devolve PENDING após salvar", async () => {
    updateBusiness.mockResolvedValue(
      settingsFixture({
        contextProjectionStatus: "PENDING",
        modalities: ["ONLINE"],
      }),
    );
    const user = await renderSettings();
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(
      await screen.findByText(
        /a IA ainda não recebeu a mudança/,
      ),
    ).toBeVisible();
  });

  // Tudo abaixo: revisão de 2026-12-25.
  const salvar = () => screen.getByRole("button", { name: "Salvar alterações" });

  test("não desfaz o que outro aparelho mudou: grava só o que a pessoa trocou", async () => {
    const user = await renderSettings(
      settingsFixture({ category: "Unhas", modalities: ["ONLINE"] }),
    );
    // Enquanto esta aba estava aberta, o nome mudou no celular.
    getSettings.mockResolvedValue(
      settingsFixture({
        category: "Unhas",
        modalities: ["ONLINE"],
        name: "Studio Novo",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Cabelo" }));
    await user.click(salvar());
    await waitFor(() =>
      expect(updateBusiness).toHaveBeenCalledWith(
        expect.objectContaining({ category: "Cabelo", name: "Studio Novo" }),
      ),
    );
  });

  test("o formulário abre com o que as linhas mostram, não com o da primeira leitura", async () => {
    updateBusiness.mockResolvedValue(
      settingsFixture({ modalities: ["ONLINE"], name: "Studio Novo" }),
    );
    const user = await renderSettings();
    await user.type(screen.getByLabelText("Nome do negócio"), " X");
    await user.click(salvar());
    await user.click(await screen.findByRole("button", { name: /^NomeStudio Novo/ }));
    expect(screen.getByLabelText("Nome do negócio")).toHaveValue("Studio Novo");
  });

  test("endereço antigo, em texto único, não trava a troca do nome", async () => {
    const user = await renderSettings(
      settingsFixture({
        address: "Rua das Acácias, 120 — Sala 4",
        addressParts: null,
        modalities: ["ON_SITE"],
      }),
    );
    expect(screen.getByText(/Endereço salvo: Rua das Acácias, 120/)).toBeVisible();
    await user.type(screen.getByLabelText("Nome do negócio"), " X");
    await user.click(salvar());
    await waitFor(() => expect(updateBusiness).toHaveBeenCalled());
    expect(updateBusiness.mock.calls[0]?.[0]).not.toHaveProperty("addressParts");
  });

  test("começar a preencher o endereço novo volta a exigir as partes", async () => {
    const user = await renderSettings(
      settingsFixture({
        address: "Rua das Acácias, 120",
        addressParts: null,
        modalities: ["ON_SITE"],
      }),
    );
    const group = await settingsAddressGroup();
    await user.type(addressField("Rua", group), "Rua das Flores");
    await user.click(salvar());
    expect(addressField("Número", group)).toHaveAttribute("aria-invalid", "true");
    // "Sem número" é válida e mora no mesmo campo: não pode apagar a marca.
    expect(addressField("Número", group).closest(".field")).toHaveClass(
      "field-error",
    );
    // O erro do Estado fica fora da caixa: dentro dela, a seta descia junto.
    const estado = addressField("Estado", group);
    expect(estado).toHaveAccessibleDescription("Escolha o estado.");
    expect(estado.parentElement).not.toHaveTextContent("Escolha o estado.");
    expect(updateBusiness).not.toHaveBeenCalled();
  });

  test("falha ao trocar o fuso aparece dentro da janela", async () => {
    updateBusiness.mockRejectedValue(new Error("falhou"));
    const user = await renderSettings();
    await user.selectOptions(screen.getByLabelText(/^Fuso horário/), "America/Manaus");
    await user.click(salvar());
    const dialog = await screen.findByRole("dialog", { name: "Alterar fuso horário?" });
    expect(dialog).toHaveTextContent("o das 14:00 passa a ser às 13:00");
    await user.click(within(dialog).getByRole("button", { name: "Alterar fuso" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Não foi possível salvar",
    );
  });

  test("falha ao salvar é um erro, não uma nota igual à de sucesso", async () => {
    updateBusiness.mockRejectedValue(new Error("falhou"));
    const user = await renderSettings();
    await user.type(screen.getByLabelText("Nome do negócio"), " X");
    await user.click(salvar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar");
    expect(screen.getByLabelText("Nome do negócio")).toHaveValue("Studio Marina X");
  });

  test("nome só de espaços é barrado no próprio campo", async () => {
    const user = await renderSettings();
    const nome = screen.getByLabelText("Nome do negócio");
    expect(nome).toHaveAttribute("maxlength", "160");
    await user.clear(nome);
    await user.type(nome, "    ");
    await user.click(salvar());
    expect(nome).toHaveAccessibleDescription(/Informe o nome do negócio/);
    expect(updateBusiness).not.toHaveBeenCalled();
  });

  test.each([
    [/^Nome/, () => screen.getByLabelText("Nome do negócio")],
    [/^Segmento/, () => screen.getByRole("button", { name: "Cabelo" })],
    [/^Onde você atende/, () => screen.getByRole("checkbox", { name: /Local próprio/ })],
    [/^Endereço/, () => screen.getByLabelText("CEP")],
  ])("a linha %s abre o formulário no campo dela", async (linha, campo) => {
    const user = await renderSettings(
      settingsFixture({
        address: composedAddress(FLORES_ADDRESS),
        addressParts: FLORES_ADDRESS,
        category: "Cabelo",
        modalities: ["ON_SITE"],
      }),
    );
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: linha }));
    expect(campo()).toHaveFocus();
  });

  test("o segmento escolhido não é dito só pela cor", async () => {
    await renderSettings(settingsFixture({ category: "Outra coisa" }));
    expect(screen.getByRole("button", { name: "Outro" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("textbox", { name: "Qual é o seu segmento?" })).toHaveValue(
      "Outra coisa",
    );
  });

  test("sair com alteração pergunta antes; sem alteração, sai direto", async () => {
    const user = await renderSettings();
    const voltar = screen.getByRole("link", { name: "Voltar para configurações" });
    voltar.addEventListener("click", (event) => event.preventDefault());
    await user.click(voltar);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.type(screen.getByLabelText("Nome do negócio"), " X");
    await user.click(voltar);
    expect(await screen.findByRole("dialog", { name: "Sair sem salvar?" })).toBeVisible();
  });
});

describe("fuso horário do negócio", () => {
  test("mostra o fuso gravado mesmo fora da lista", () => {
    expect(timezoneOptions("America/Cuiaba")[0]).toEqual({
      label: "Cuiaba (GMT−4)",
      value: "America/Cuiaba",
    });
    expect(timezoneOptions("America/Sao_Paulo").map((o) => o.value)).toEqual([
      "America/Sao_Paulo",
      "America/Manaus",
      "America/Rio_Branco",
      "America/Noronha",
    ]);
  });

  test("diz para onde a hora anda", () => {
    expect(timezoneChangeEffect("America/Sao_Paulo", "America/Rio_Branco")).toContain(
      "2 horas mais cedo: o das 14:00 passa a ser às 12:00",
    );
    expect(timezoneChangeEffect("America/Manaus", "America/Sao_Paulo")).toContain(
      "1 hora mais tarde: o das 14:00 passa a ser às 15:00",
    );
    expect(timezoneChangeEffect("America/Cuiaba", "America/Manaus")).toContain(
      "continuam nos mesmos horários",
    );
  });
});

// Revisão de 2026-12-26: cinco linhas do resumo mostravam "Não informado" sem
// ter onde preencher.
describe("configurações/negocio: textos opcionais do negócio", () => {
  async function openRow(overrides: Parameters<typeof settingsFixture>[0], row: RegExp) {
    const state = settingsFixture(overrides);
    getSettings.mockResolvedValue(state);
    updateBusiness.mockResolvedValue(state);
    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductSettingsScreen scenario="business" />
      </ShellConfigProvider>,
    );
    await user.click(await screen.findByRole("button", { name: row }));
    return user;
  }

  test.each([
    "Como chegar",
    "Estacionamento",
    "Acessibilidade",
    "Formas e parcelamento",
    "Instagram",
  ])("a linha %s abre o formulário no próprio campo", async (label) => {
    await openRow({}, new RegExp(`^${label}`));
    expect(screen.getByRole("textbox", { name: new RegExp(`^${label}`) })).toHaveFocus();
  });

  test("salvar envia só o texto trocado, inclusive o apagado", async () => {
    const user = await openRow(
      { directions: "Perto do metrô", modalities: ["ONLINE"], parking: "Na rua" },
      /^Estacionamento/,
    );
    await user.clear(screen.getByRole("textbox", { name: /^Estacionamento/ }));
    await user.type(
      screen.getByRole("textbox", { name: /^Instagram/ }),
      "@studio.marina",
    );
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(updateBusiness).toHaveBeenCalled());
    const sent: unknown = updateBusiness.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ parking: "", instagram: "@studio.marina" });
    expect(sent).not.toHaveProperty("directions");
    expect(sent).not.toHaveProperty("paymentMethods");
  });
});
