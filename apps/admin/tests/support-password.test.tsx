import type { AdminUser } from "@avenly-ia/public-api-contract";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UserActions } from "@/features/users/UserActions";

/** Senha temporária para entrar como o usuário (D-259). */
const createSupportPassword = vi.fn();
vi.mock("@/lib/api", () => ({
  createSupportPassword: (...args: unknown[]) =>
    createSupportPassword(...args) as unknown,
}));

const user = {
  id: "ana",
  businessName: "Studio Ana",
  status: "ACTIVE",
} as AdminUser;
const PASSWORD = "ABCD-EFGH-JKLM-NPQR";

function open(overrides: Partial<AdminUser> = {}) {
  const onChanged = vi.fn();
  render(
    <UserActions
      activeSessions={0}
      onChanged={onChanged}
      user={{ ...user, ...overrides }}
    />,
  );
  return onChanged;
}

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  createSupportPassword.mockResolvedValue({
    email: "ana@example.invalid",
    password: PASSWORD,
    expiresAt: "2026-12-30T12:15:00.000Z",
    sessionMinutes: 60,
    loginUrl: "https://app.example.invalid/login",
  });
});

describe("entrar como usuário", () => {
  it("gera sem exigir motivo, mostra uma vez e copia", async () => {
    const actor = userEvent.setup();
    const onChanged = open();
    await actor.click(
      screen.getByRole("button", { name: "Entrar como usuário" }),
    );
    expect(createSupportPassword).not.toHaveBeenCalled();
    await actor.click(
      screen.getByRole("button", { name: "Gerar senha temporária" }),
    );
    expect(createSupportPassword).toHaveBeenCalledExactlyOnceWith("ana", "");
    expect(await screen.findByText(PASSWORD)).toBeVisible();
    expect(screen.getByText("ana@example.invalid")).toBeVisible();

    await actor.click(
      screen.getByRole("button", { name: "Copiar senha temporária" }),
    );
    expect(await navigator.clipboard.readText()).toBe(PASSWORD);
    expect(screen.getByText("Senha temporária: copiado")).toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Concluir" }));
    expect(screen.queryByText(PASSWORD)).not.toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("falha fica na janela, e dá para tentar de novo", async () => {
    createSupportPassword.mockRejectedValueOnce(new Error("Sem conexão."));
    const actor = userEvent.setup();
    open();
    await actor.click(
      screen.getByRole("button", { name: "Entrar como usuário" }),
    );
    await actor.type(screen.getByRole("textbox"), "Agenda não abre");
    const generate = screen.getByRole("button", {
      name: "Gerar senha temporária",
    });
    await actor.click(generate);
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem conexão.");
    await actor.click(generate);
    expect(createSupportPassword).toHaveBeenLastCalledWith(
      "ana",
      "Agenda não abre",
    );
    expect(await screen.findByText(PASSWORD)).toBeVisible();
  });

  it("usuário inativo não oferece", () => {
    open({ status: "SUSPENDED" });
    expect(
      screen.queryByRole("button", { name: "Entrar como usuário" }),
    ).not.toBeInTheDocument();
  });
});
