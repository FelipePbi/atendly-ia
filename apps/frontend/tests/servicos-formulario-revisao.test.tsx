// @vitest-environment jsdom
/**
 * Formulário de Serviços, revisão de 2026-12-25: "Salvar" ficava mudo quando o
 * campo errado estava num bloco fechado, sair perdia tudo sem aviso, o erro do
 * servidor aparecia abaixo da tela do celular e os limites só eram conhecidos
 * pelo servidor.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BffHttpError, type Service } from "@/data";
import { ProductServicesScreen } from "@/features/services/ProductServicesScreen";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";

import { expectNoA11yViolations } from "./support/a11y";

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const showToast = vi.fn();
vi.mock("@/shared/ui/toastBus", () => ({
  showToast: (text: string) => showToast(text) as unknown,
}));

const catalog = {
  create: vi.fn(),
  getAiInstruction: vi.fn(),
  list: vi.fn(),
  update: vi.fn(),
  updateAiInstruction: vi.fn(),
};
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({ serviceCatalog: catalog }),
}));

function service(overrides: Partial<Service> = {}): Service {
  return {
    active: true,
    bufferAfterMinutes: 0,
    bufferBeforeMinutes: 0,
    colorToken: "ROSE",
    description: null,
    durationMinutes: 60,
    id: "s1",
    name: "Drenagem",
    needsReview: false,
    price: 130,
    priceType: "FIXED",
    recurrenceIntervalDays: 21,
    reviewOrigin: null,
    ...overrides,
  };
}

async function openEdit(overrides: Partial<Service> = {}) {
  const current = service(overrides);
  catalog.list.mockResolvedValue({
    editable: true,
    items: [current],
    source: "AVENLY",
  });
  const view = render(
    <ShellConfigProvider>
      <ProductServicesScreen scenario="edit" serviceId={current.id} />
    </ShellConfigProvider>,
  );
  await screen.findByLabelText("Duração (minutos)");
  return view;
}

const save = () => screen.getByRole("button", { name: "Salvar alterações" });
const summaryRow = () =>
  screen.getByRole("button", { name: /Nome, duração e preço/ });
const duration = () => screen.getByLabelText("Duração (minutos)");

function setDuration(value: string) {
  fireEvent.change(duration(), { target: { value } });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/servicos/editar?id=s1");
  catalog.getAiInstruction.mockResolvedValue({ content: "" });
  catalog.update.mockImplementation((_id: string, input: Partial<Service>) =>
    Promise.resolve(service(input)),
  );
  catalog.create.mockImplementation((input: Partial<Service>) =>
    Promise.resolve(
      service({ ...input, needsReview: input.durationMinutes === null }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("erro num bloco fechado", () => {
  test("nome vazio: abre o bloco, diz o que falta e leva o foco", async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.clear(screen.getByLabelText("Nome"));
    await user.click(summaryRow());
    expect(document.getElementById("service-essentials")).not.toBeVisible();

    await user.click(save());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Informe o nome do serviço.",
    );
    expect(screen.getByLabelText(/^Nome/)).toBeVisible();
    expect(screen.getByLabelText(/^Nome/)).toHaveFocus();
    expect(catalog.update).not.toHaveBeenCalled();
  });

  test("intervalo acima do limite: abre a linha e mostra o limite", async () => {
    const user = userEvent.setup();
    await openEdit();
    const row = screen.getByRole("button", {
      name: /Intervalo antes e depois/,
    });
    await user.click(row);
    fireEvent.change(
      screen.getByLabelText("Intervalo antes do atendimento (minutos)"),
      { target: { value: "300" } },
    );
    await user.click(row);
    await user.click(save());

    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Informe minutos inteiros, de 0 a 240 (4 horas).",
    );
    expect(catalog.update).not.toHaveBeenCalled();
  });

  test("intervalo de 7 minutos é aceito, com a linha fechada", async () => {
    const user = userEvent.setup();
    await openEdit();
    const row = screen.getByRole("button", {
      name: /Intervalo antes e depois/,
    });
    await user.click(row);
    fireEvent.change(
      screen.getByLabelText("Intervalo antes do atendimento (minutos)"),
      { target: { value: "7" } },
    );
    await user.click(row);
    await user.click(save());

    await waitFor(() =>
      expect(catalog.update).toHaveBeenCalledWith(
        "s1",
        expect.objectContaining({ bufferBeforeMinutes: 7 }),
      ),
    );
  });

  test("preço apagado com o bloco fechado reabre no campo do preço", async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.clear(screen.getByLabelText("Preço"));
    await user.click(summaryRow());
    await user.click(save());

    expect(screen.getByLabelText("Preço")).toBeVisible();
    expect(screen.getByLabelText("Preço")).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("Informe o valor");
  });
});

describe("limites no campo, antes de enviar", () => {
  test.each(["1441", "0", "45.5"])("duração %s", async (value) => {
    const { container } = await openEdit();
    setDuration(value);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Informe minutos inteiros, de 1 a 1.440 (24 horas).",
    );
    expect(duration()).toHaveAttribute("aria-invalid", "true");
    await expectNoA11yViolations(container);

    setDuration("1440");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("preço acima do limite e descrição de até 1.000 letras", async () => {
    const user = userEvent.setup();
    await openEdit();
    const price = screen.getByLabelText("Preço");
    await user.clear(price);
    await user.type(price, "1000000");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "O preço vai até R$ 999.999,99.",
    );
    await user.click(screen.getByRole("button", { name: /Descrição/ }));
    expect(screen.getByLabelText("Descrição (opcional)")).toHaveAttribute(
      "maxlength",
      "1000",
    );
  });
});

describe("resposta do servidor", () => {
  test("a falha fica junto do botão, na faixa sempre à vista", async () => {
    const user = userEvent.setup();
    catalog.update.mockRejectedValue(new Error("fora do ar"));
    await openEdit();
    await user.click(save());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível salvar o serviço.");
    expect(alert.closest(".service-form-cta")).toContainElement(save());
  });

  test("nome repetido aparece no campo do nome, sem sair da tela", async () => {
    const user = userEvent.setup();
    catalog.update.mockRejectedValue(
      new BffHttpError({
        code: "SERVICE_NAME_ALREADY_EXISTS",
        message: "Já existe um serviço com este nome.",
        requestId: "r1",
        status: 409,
      }),
    );
    await openEdit();
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Já existe um serviço com este nome. Use outro nome.",
    );
    expect(screen.getByLabelText(/^Nome/)).toHaveFocus();
    expect(router.replace).not.toHaveBeenCalled();
  });

  test("criar sem duração avisa que a IA não vai oferecer", async () => {
    const user = userEvent.setup();
    catalog.list.mockResolvedValue({
      editable: true,
      items: [service()],
      source: "AVENLY",
    });
    render(
      <ShellConfigProvider>
        <ProductServicesScreen scenario="new" />
      </ShellConfigProvider>,
    );
    await user.type(await screen.findByLabelText("Nome"), "Escova");
    expect(
      screen.getByText("Sem duração, a IA não oferece este serviço."),
    ).toBeVisible();
    await user.type(screen.getByLabelText("Preço"), "60");
    await user.click(screen.getByRole("button", { name: /Cor na agenda/ }));
    await user.click(screen.getByLabelText("Oliva"));
    await user.click(screen.getByRole("button", { name: "Salvar serviço" }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        "Serviço salvo. Falta a duração para a IA oferecer.",
      ),
    );
  });
});

describe("sair com alterações não salvas (vault, pergunta 838)", () => {
  const back = () =>
    screen.getByRole("link", { name: "Voltar para serviços" });

  test("sem mudança, o X sai direto", async () => {
    await openEdit();
    fireEvent.click(back());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("com mudança, o X pergunta; continuar mantém o que foi digitado", async () => {
    const user = userEvent.setup();
    await openEdit();
    setDuration("77");
    await user.click(back());

    const dialog = screen.getByRole("dialog", { name: "Sair sem salvar?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Continuar editando" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(duration()).toHaveValue(77);
    expect(router.push).not.toHaveBeenCalled();

    await user.click(back());
    await user.click(screen.getByRole("button", { name: "Sair sem salvar" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/servicos"));
  });

  // Reteste de 2026-12-26: a casca escuta o clique no `document`, na captura, e
  // navega sozinha para a seção do menu. Ela rodava antes, e "Agenda" levava
  // embora a edição sem pergunta.
  test("link do menu, que a casca trata antes de todos, também pergunta", async () => {
    const shell = vi.fn((event: Event) => event.preventDefault());
    document.addEventListener("click", shell, true);
    const menu = document.body.appendChild(document.createElement("a"));
    menu.href = "/agenda";
    try {
      await openEdit();
      setDuration("77");
      shell.mockClear();
      fireEvent.click(menu);
      expect(
        await screen.findByRole("dialog", { name: "Sair sem salvar?" }),
      ).toBeVisible();
      expect(shell).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("click", shell, true);
      menu.remove();
    }
  });

  test("o voltar do navegador também pergunta, sem trocar de tela", async () => {
    await openEdit();
    setDuration("77");
    act(() => window.history.back());

    expect(
      await screen.findByRole("dialog", { name: "Sair sem salvar?" }),
    ).toBeVisible();
    expect(window.location.search).toBe("?id=s1");
  });

  test("recarregar usa o aviso do navegador só com mudança", async () => {
    await openEdit();
    const reload = () =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(reload()).toBe(true);
    setDuration("77");
    expect(reload()).toBe(false);
  });

  test("salvar sai sem perguntar", async () => {
    const user = userEvent.setup();
    await openEdit();
    setDuration("77");
    await user.click(save());
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/servicos"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("folhas do formulário", () => {
  const unsaved = () => screen.queryByText("alterações não salvas");

  test("cor do seletor conta como mudança só quando é usada", async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(screen.getByRole("button", { name: /Cor na agenda/ }));
    await user.click(screen.getByRole("button", { name: "Escolher outra cor" }));
    const code = screen.getByLabelText(/Código da cor/);
    await user.clear(code);
    await user.type(code, "abc123");
    await user.keyboard("{Escape}");
    expect(unsaved()).toBeNull();

    await user.click(screen.getByRole("button", { name: "Escolher outra cor" }));
    await user.click(screen.getByRole("button", { name: "Usar esta cor" }));
    expect(unsaved()).toBeVisible();
  });

  test("ir para sob consulta e voltar mantém o valor; o envio não o manda", async () => {
    const user = userEvent.setup();
    await openEdit();
    const chooseType = async (name: RegExp) => {
      await user.click(screen.getByRole("button", { name: /Tipo de preço/ }));
      await user.click(screen.getByRole("radio", { name }));
      await user.click(screen.getByRole("button", { name: "Aplicar" }));
    };
    await chooseType(/Sob consulta/);
    await chooseType(/Preço fixo/);
    expect(screen.getByLabelText<HTMLInputElement>("Preço").value).toMatch(
      /^R\$\s130,00$/u,
    );

    await chooseType(/Sob consulta/);
    await user.click(save());
    await waitFor(() =>
      expect(catalog.update).toHaveBeenCalledWith(
        "s1",
        expect.objectContaining({ price: null, priceType: "ON_REQUEST" }),
      ),
    );
  });

  test("recorrência: apagar o 3 e digitar 5 dá 5 semanas, não 35", async () => {
    const user = userEvent.setup();
    await openEdit();
    await user.click(screen.getByRole("button", { name: /Recorrência/ }));
    await user.click(screen.getByRole("button", { name: "A cada 3 semanas" }));
    const every = screen.getByLabelText("A cada");
    await user.type(every, "{Backspace}");
    expect(every).toHaveValue(null);

    const sheet = screen.getByRole("dialog", { name: "Recorrência" });
    await user.click(within(sheet).getByRole("button", { name: "Salvar" }));
    expect(within(sheet).getByRole("alert")).toHaveTextContent(
      "Informe um número de 1 a 52.",
    );

    await user.type(every, "5");
    await user.click(within(sheet).getByRole("button", { name: "Salvar" }));
    expect(
      screen.getByRole("button", { name: "A cada 5 semanas" }),
    ).toBeVisible();
  });
});
