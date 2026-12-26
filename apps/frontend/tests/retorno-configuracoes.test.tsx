// @vitest-environment jsdom
/**
 * Configuração do retorno de clientes (D-206), dentro do Retorno (D-210): ritmo (mensagens por dia,
 * dias e horário), prazo da Renovação, dias do Resgate, incentivo e o
 * texto-base de cada rotina. Salvar confirma com toast; texto-base com campo
 * desconhecido é recusado antes de chegar ao servidor.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { ReturnSettings } from "@/data";
import { ReturnSettingsSection } from "@/features/customer-return/ReturnSettingsSection";

import { expectNoA11yViolations } from "./support/a11y";

const settingsRead = vi.fn();
const updateSettings = vi.fn();
const showToast = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/retorno/configuracoes",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    customerReturn: { settings: settingsRead, updateSettings },
  }),
}));
vi.mock("@/shared/ui/toastBus", () => ({
  showToast: (...args: unknown[]) => {
    showToast(...args);
  },
}));

const SETTINGS: ReturnSettings = {
  configured: false,
  dailyLimit: 10,
  windowDays: [1, 2, 3, 4, 5, 6],
  windowStart: "09:00",
  windowEnd: "19:00",
  leadDays: 2,
  winbackDays: 60,
  winbackIncentive: null,
  renewalMessage: null,
  winbackMessage: null,
};

beforeEach(() => {
  settingsRead.mockReset();
  updateSettings.mockReset();
  showToast.mockReset();
  settingsRead.mockResolvedValue(SETTINGS);
  updateSettings.mockImplementation(async (input: Partial<ReturnSettings>) => ({
    ...SETTINGS,
    ...input,
    configured: true,
  }));
});

describe("Retorno › Configurações", () => {
  test("mostra o padrão do produto e salva o ritmo com toast", async () => {
    const user = userEvent.setup();
    const { container } = render(<ReturnSettingsSection tone="BALANCED" />);
    const limit = await screen.findByLabelText("Mensagens por dia");
    expect(limit).toHaveValue(10);
    expect(
      screen.getByText(
        "Saem seg a sáb, das 9h às 19h, no fuso do seu negócio.",
      ),
    ).toBeVisible();
    await expectNoA11yViolations(container);

    await user.click(
      screen.getByRole("button", { name: "Uma mensagem a mais por dia" }),
    );
    await user.click(screen.getByRole("checkbox", { name: "sábado" }));
    await user.click(screen.getByRole("button", { name: "3 dias" }));
    await user.click(screen.getByRole("button", { name: "90 dias" }));
    await user.type(
      screen.getByLabelText("Incentivo do Resgate"),
      "hidratação de brinde",
    );
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(updateSettings).toHaveBeenCalledWith({
        dailyLimit: 11,
        windowDays: [1, 2, 3, 4, 5],
        windowStart: "09:00",
        windowEnd: "19:00",
        leadDays: 3,
        winbackDays: 90,
        winbackIncentive: "hidratação de brinde",
      }),
    );
    expect(showToast).toHaveBeenCalledWith("Retorno de clientes salvo.");
  });

  // --- Revisão da área logada de 2026-12-25 -------------------------------

  // Apagar o 10 e digitar 5 virava 15, no limite que protege o número.
  test("o limite aceita ser apagado e digitado de novo", async () => {
    const user = userEvent.setup();
    render(<ReturnSettingsSection tone="BALANCED" />);
    const limit = await screen.findByLabelText("Mensagens por dia");
    await user.clear(limit);
    await user.type(limit, "5");
    expect(limit).toHaveValue(5);
    await user.clear(limit);
    await user.type(limit, "99");
    await user.tab();
    expect(limit).toHaveValue(30);
  });

  // Salvar o texto recarregava o formulário inteiro por cima do que ela mudou.
  test("salvar o texto da mensagem não apaga o que ainda não foi salvo", async () => {
    const user = userEvent.setup();
    render(<ReturnSettingsSection tone="BALANCED" />);
    await screen.findByLabelText("Mensagens por dia");
    await user.click(
      screen.getByRole("button", { name: "Uma mensagem a mais por dia" }),
    );
    await user.type(screen.getByLabelText("Incentivo do Resgate"), "brinde");
    await user.click(
      screen.getByRole("button", { name: "Mensagem do Resgate" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByLabelText("Incentivo para quem volta"),
    ).toHaveValue("brinde");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Mensagens por dia")).toHaveValue(11);
    expect(screen.getByLabelText("Incentivo do Resgate")).toHaveValue("brinde");
  });

  // Aceito, {horarios} no Resgate fazia o envio usar o texto padrão, calado.
  test("o Resgate recusa {horarios} e diz por quê", async () => {
    const user = userEvent.setup();
    render(<ReturnSettingsSection tone="BALANCED" />);
    await screen.findByLabelText("Mensagens por dia");
    await user.click(
      screen.getByRole("button", { name: "Mensagem do Resgate" }),
    );
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText("Texto-base");
    await user.clear(field);
    await user.type(field, "Oi {{nome}! Tenho {{horarios}");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "O Resgate não leva {horarios}",
    );
    expect(
      within(dialog).getByRole("button", { name: "Salvar" }),
    ).toBeDisabled();
  });

  test("sair com mudança não salva avisa antes (vault, 838)", async () => {
    const user = userEvent.setup();
    render(<ReturnSettingsSection tone="BALANCED" />);
    await screen.findByLabelText("Mensagens por dia");
    await user.click(
      screen.getByRole("button", { name: "Uma mensagem a mais por dia" }),
    );
    await user.click(screen.getByRole("link", { name: "Chamar clientes" }));
    expect(
      await screen.findByRole("dialog", { name: "Sair sem salvar?" }),
    ).toBeVisible();
  });

  test("erro ao carregar tem tentar novamente", async () => {
    const user = userEvent.setup();
    settingsRead.mockRejectedValueOnce(new Error("offline"));
    render(<ReturnSettingsSection tone="BALANCED" />);
    await user.click(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    );
    expect(await screen.findByLabelText("Mensagens por dia")).toHaveValue(10);
  });

  test("sem dia de envio, não salva e diz o porquê", async () => {
    const user = userEvent.setup();
    settingsRead.mockResolvedValue({ ...SETTINGS, windowDays: [1] });
    render(<ReturnSettingsSection tone="BALANCED" />);
    await screen.findByLabelText("Mensagens por dia");
    await user.click(screen.getByRole("checkbox", { name: "segunda" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      screen.getByText(
        "Escolha ao menos um dia e um horário que termina depois de começar.",
      ),
    ).toBeVisible();
    expect(updateSettings).not.toHaveBeenCalled();
  });

  test("texto-base com campo desconhecido é recusado; o válido salva com toast", async () => {
    const user = userEvent.setup();
    render(<ReturnSettingsSection delivery="SINGLE" tone="BALANCED" />);
    await screen.findByLabelText("Mensagens por dia");
    await user.click(
      screen.getByRole("button", { name: "Mensagem da Renovação" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Mensagem da Renovação",
    });
    const field = within(dialog).getByLabelText("Texto-base");
    expect((field as HTMLTextAreaElement).value).toContain(
      "Oi, {nome}! Tudo bem?",
    );
    await user.clear(field);
    await user.type(field, "Oi {{apelido}");
    expect((field as HTMLTextAreaElement).value).toBe("Oi {apelido}");
    expect(
      within(dialog).getByText(/\{apelido\} não é um campo conhecido/u),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("button", { name: "Salvar" }),
    ).toBeDisabled();

    await user.clear(field);
    await user.type(field, "Oiee, {{nome}! Bora renovar {{servico}?");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(updateSettings).toHaveBeenCalledWith({
        renewalMessage: "Oiee, {nome}! Bora renovar {servico}?",
      }),
    );
    expect(showToast).toHaveBeenCalledWith("Mensagem salva.");
  });

  // D-208: em várias mensagens, o texto-base tem uma ideia por linha e o
  // editor avisa que cada linha vira uma mensagem.
  test("em várias mensagens, o texto-base inicial tem uma mensagem por linha", async () => {
    const user = userEvent.setup();
    const { container } = render(<ReturnSettingsSection tone="BALANCED" />);
    await screen.findByLabelText("Mensagens por dia");
    await user.click(
      screen.getByRole("button", { name: "Mensagem da Renovação" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Mensagem da Renovação",
    });
    const field = within(dialog).getByLabelText("Texto-base");
    expect((field as HTMLTextAreaElement).value.split("\n")).toEqual([
      "Oi, {nome}!",
      "Tudo bem?",
      "Está chegando a hora do seu atendimento de {servico}, {quando}.",
      "Quer que eu já reserve um horário?",
      "Tenho {horarios}.",
    ]);
    expect(field).toHaveAccessibleDescription(/Cada linha vira uma mensagem\./u);
    await expectNoA11yViolations(container);
  });
});
