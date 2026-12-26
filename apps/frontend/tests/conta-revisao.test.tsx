// @vitest-environment jsdom
/**
 * Configurações › Conta, revisão de 2026-12-25: cada erro da senha diz o que
 * houve no campo certo, a sessão encerrada em outro aparelho não prende a
 * pessoa num erro falso, e o prazo da exclusão diz a verdade no último dia.
 */

import { readFileSync } from "node:fs";

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { BffHttpError } from "@/data";
import { AccountSettings } from "@/features/settings/AccountSettings";
import {
  accountDeletionDeadline,
  type UseSystemStatusResult,
} from "@/shared/runtime/systemStatus";

import { expectNoA11yViolations } from "./support/a11y";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
}));

const changePassword = vi.fn();
const logoutAllDevices = vi.fn();
const cancelDeletion = vi.fn();
const updateProfile = vi.fn();
const refreshSession = vi.fn();
const refreshStatus = vi.fn();
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    account: { cancelDeletion, updateProfile },
    auth: { changePassword, logoutAllDevices },
  }),
  useProductRuntime: () => ({
    refreshSession,
    session: {
      businessProfile: { timezone: "America/Sao_Paulo" },
      user: { email: "marina@studio.com", name: "Marina" },
    },
    setUnauthenticated: vi.fn(),
  }),
}));

let accountDeletion: UseSystemStatusResult["accountDeletion"];
vi.mock("@/shared/runtime/systemStatus", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSystemStatus: () => ({
    accountDeletion,
    phase: "loaded",
    refresh: refreshStatus,
  }),
}));

function httpError(status: number, code = "ERROR") {
  return new BffHttpError({ code, message: "x", requestId: "r1", status });
}

beforeEach(() => {
  vi.clearAllMocks();
  accountDeletion = { status: "NONE", dueAt: null };
  refreshSession.mockResolvedValue({ user: { id: "u1" } });
});

async function submitPassword(current: string, next: string, repeat = next) {
  const user = userEvent.setup();
  render(<AccountSettings />);
  await user.click(screen.getByRole("button", { name: "Senha" }));
  const sheet = screen.getByRole("dialog", { name: "Senha" });
  await user.type(within(sheet).getByLabelText("Senha atual"), current);
  await user.type(within(sheet).getByLabelText("Nova senha"), next);
  await user.type(within(sheet).getByLabelText("Repita a nova senha"), repeat);
  await user.click(within(sheet).getByRole("button", { name: "Alterar senha" }));
  return sheet;
}

describe("trocar a senha", () => {
  // Revisão de 2026-12-26: em duas colunas o botão caía ao lado de "Repita a
  // nova senha" no tablet e no computador. jsdom não mede; o contrato é a classe.
  test("a folha é de uma coluna só", async () => {
    const sheet = await submitPassword("a1b2c3d4", "curta");
    expect(sheet.querySelector("form")).toHaveClass("is-single");
    expect(
      readFileSync("src/shared/styles/avenly-settings.css", "utf8"),
    ).toMatch(/\.settings-form-grid\.is-single \{\s*grid-template-columns: minmax\(0, 1fr\);/);
  });

  test("senha atual errada: o erro sai no campo dela, com o foco", async () => {
    changePassword.mockRejectedValue(httpError(401, "UNAUTHORIZED"));
    const sheet = await submitPassword("errada123", "novaSenha123");

    expect(await within(sheet).findByRole("alert")).toHaveTextContent(
      "Senha atual incorreta.",
    );
    const field = within(sheet).getByLabelText("Senha atual");
    expect(field).toHaveAccessibleDescription("Senha atual incorreta.");
    expect(field).toHaveFocus();
    await expectNoA11yViolations(sheet);
  });

  test("senha nova igual à atual é recusada sem pedido", async () => {
    const sheet = await submitPassword("mesmaSenha123", "mesmaSenha123");
    expect(within(sheet).getByLabelText("Nova senha")).toHaveAccessibleDescription(
      "Escolha uma senha diferente da atual.",
    );
    expect(changePassword).not.toHaveBeenCalled();
  });

  test("sem internet não manda revisar os dados", async () => {
    changePassword.mockRejectedValue(httpError(0, "NETWORK_ERROR"));
    const sheet = await submitPassword("senhaAtual123", "novaSenha123");
    expect(await within(sheet).findByRole("alert")).toHaveTextContent(
      /Sem conexão.*Confira sua internet/,
    );
  });

  test("sessão encerrada em outro aparelho não vira 'senha incorreta'", async () => {
    changePassword.mockRejectedValue(httpError(401, "UNAUTHORIZED"));
    refreshSession.mockResolvedValue(null);
    const sheet = await submitPassword("senhaAtual123", "novaSenha123");
    await vi.waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
    expect(within(sheet).queryByRole("alert")).not.toBeInTheDocument();
  });

  test("avisa que os outros aparelhos saíram e ajuda o gerenciador de senhas", async () => {
    changePassword.mockResolvedValue({ ok: true });
    const sheet = await submitPassword("senhaAtual123", "novaSenha123");
    expect(await screen.findByText(/Nos outros aparelhos, será preciso entrar/)).toBeVisible();
    expect(sheet.querySelector("[name=currentPassword]")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
    expect(sheet.querySelector("[name=newPassword]")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
  });
});

test("sair de todos com a sessão já encerrada não pede para tentar de novo", async () => {
  logoutAllDevices.mockRejectedValue(httpError(401, "UNAUTHORIZED"));
  refreshSession.mockResolvedValue(null);
  const user = userEvent.setup();
  render(<AccountSettings />);
  await user.click(screen.getByRole("button", { name: "Sair" }));
  await user.click(
    screen.getByRole("button", { name: "Sair de todos os dispositivos" }),
  );
  await vi.waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("nome só com espaços diz o que falta", async () => {
  const user = userEvent.setup();
  render(<AccountSettings />);
  await user.click(screen.getByRole("button", { name: /^Nome/ }));
  const field = screen.getByRole("textbox", { name: "Nome" });
  await user.clear(field);
  await user.type(field, "   ");
  await user.click(screen.getByRole("button", { name: "Salvar nome" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Digite seu nome.");
  expect(updateProfile).not.toHaveBeenCalled();
});

describe("prazo da exclusão", () => {
  const now = new Date("2027-01-01T22:00:00.000Z"); // 19:00 em Brasília
  test.each([
    ["2027-01-02T01:13:00.000Z", "termina hoje, às 22:13", true],
    ["2027-01-02T12:00:00.000Z", "termina amanhã, às 09:00", true],
    ["2027-01-03T22:00:00.000Z", "Faltam 2 dias", true],
    ["2027-01-01T21:59:00.000Z", "O prazo para cancelar acabou", false],
  ])("%s: %s", (dueAt, copy, canCancel) => {
    const deadline = accountDeletionDeadline(dueAt, "America/Sao_Paulo", now);
    expect(deadline.copy).toContain(copy);
    expect(deadline.canCancel).toBe(canCancel);
  });

  test("vencida: a tela não oferece um cancelamento que o servidor recusa", () => {
    accountDeletion = { status: "SCHEDULED", dueAt: "2020-01-01T00:00:00.000Z" };
    render(<AccountSettings />);
    expect(screen.getByText(/O prazo para cancelar acabou/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Cancelar exclusão" }),
    ).not.toBeInTheDocument();
  });

  test("venceu com o diálogo aberto: diz isso e não oferece repetir", async () => {
    accountDeletion = {
      status: "SCHEDULED",
      dueAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    };
    cancelDeletion.mockRejectedValue(httpError(409, "CONFLICT"));
    const user = userEvent.setup();
    render(<AccountSettings />);
    await user.click(screen.getByRole("button", { name: "Cancelar exclusão" }));
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Cancelar exclusão" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Não dá mais para cancelar",
    );
    expect(
      within(dialog).queryByRole("button", { name: "Cancelar exclusão" }),
    ).not.toBeInTheDocument();
    expect(refreshStatus).toHaveBeenCalledTimes(1);
  });

  test("cancelada: confirma e leva ao passo seguinte", async () => {
    accountDeletion = {
      status: "SCHEDULED",
      dueAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    };
    cancelDeletion.mockResolvedValue({ status: "CANCELLED" });
    const user = userEvent.setup();
    render(<AccountSettings />);
    await user.click(screen.getByRole("button", { name: "Cancelar exclusão" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancelar exclusão",
      }),
    );
    expect(await screen.findByText(/^Exclusão cancelada\./)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "reconecte o WhatsApp" }),
    ).toHaveAttribute("href", "/configuracoes/whatsapp");
  });
});
