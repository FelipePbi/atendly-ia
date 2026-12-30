// @vitest-environment jsdom
/**
 * D-259 — Sessão aberta pela administração com senha temporária: a casca diz
 * de quem é a conta, até quando, e oferece sair. Na sessão da própria pessoa
 * nada aparece. O registro de atividade conta que a Avenly entrou.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import { expectNoA11yViolations } from "./support/a11y";

vi.mock("next/navigation", () => ({
  usePathname: () => "/inicio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const logout = vi.fn();
const setUnauthenticated = vi.fn();
let supportAccess: { expiresAt: string } | null = null;

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    auth: { logout },
    notifications: { summary: () => new Promise(() => undefined) },
    status: { get: () => new Promise(() => undefined) },
  }),
  useProductRuntime: () => ({
    session: {
      businessProfile: { businessName: "Studio Marina" },
      supportAccess,
      tenant: { name: "Studio Marina" },
      user: { email: "dona@example.invalid" },
    },
    setUnauthenticated,
  }),
}));

import { activitySentence } from "@/features/activity/activityCopy";
import { AppShell } from "@/shared/layout/AppShell";

const shell = () =>
  render(
    <AppShell active="inicio" title="Início">
      <p>Conteúdo</p>
    </AppShell>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  logout.mockResolvedValue({ ok: true });
  supportAccess = null;
});

test("suporte: diz a conta e o prazo, e sai", async () => {
  supportAccess = { expiresAt: new Date(2026, 11, 30, 15, 40).toISOString() };
  const { container } = shell();
  const banner = screen.getByRole("alert");
  expect(banner).toHaveTextContent("Acesso de suporte da Avenly");
  expect(banner).toHaveTextContent("conta de Studio Marina até 15:40");
  expect(banner).not.toHaveTextContent("Ocultar");
  await expectNoA11yViolations(container);
  await userEvent.click(screen.getByRole("button", { name: "Sair da conta" }));
  expect(logout).toHaveBeenCalledOnce();
  expect(setUnauthenticated).toHaveBeenCalledOnce();
});

test("a própria pessoa não vê aviso", () => {
  shell();
  expect(screen.queryByText(/Acesso de suporte/u)).not.toBeInTheDocument();
});

test("o registro não diz que foi a própria pessoa", () => {
  expect(
    activitySentence({
      action: "account.support_entered",
      actor: "USER",
      area: "SETTINGS",
      changes: [],
      details: null,
      entity: { id: null, label: null, type: "account" },
      id: "bff:1",
      occurredAt: "2026-12-30T12:00:00.000Z",
    }),
  ).toBe("A Avenly entrou na sua conta para dar suporte");
});
