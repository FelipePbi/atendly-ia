// @vitest-environment jsdom
/**
 * "Chamar" quem está a uma visita do prêmio (D-247): abre o Retorno só com ela,
 * pelas regras de sempre, e a prévia já mostra a linha do prêmio.
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ReturnCandidate } from "@/data";
import { ReturnCallOneScreen } from "@/features/customer-return/ReturnCallOneScreen";
import { previewBubbles } from "@/features/customer-return/ReturnCallScreen";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";

import { expectNoA11yViolations } from "./support/a11y";

const candidates = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/retorno/chamar",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    customerReturn: {
      candidates,
      plan: () => new Promise(() => undefined),
      settings: async () => ({
        configured: true,
        dailyLimit: 10,
        leadDays: 3,
        renewalMessage: null,
        winbackDays: 60,
        winbackIncentive: null,
        winbackMessage: null,
        windowDays: [1, 2, 3, 4, 5],
        windowEnd: "18:00",
        windowStart: "09:00",
      }),
    },
    settings: { get: async () => ({ ai: { tone: "BALANCED" } }) },
  }),
}));

const candidate = (id: string, name: string): ReturnCandidate => ({
  customerId: id,
  daysSinceLastVisit: 40,
  expectedDate: null,
  habit: null,
  intervalDays: null,
  intervalSource: null,
  lastVisitDate: "2026-11-20",
  loyaltyReward: id === "ana" ? "Hidratação" : null,
  name,
  phone: "5551999998888",
  sendBy: null,
  serviceName: "Cílios",
});
const list = (kind: string, items: ReturnCandidate[]) => ({
  candidates: items,
  days: kind === "WINBACK" ? 30 : null,
  excluded: {
    blocked: 0,
    deactivated: 0,
    futureAppointment: 0,
    ignored: 0,
    noPhone: 0,
    personal: 0,
    queued: 0,
    recentlyContacted: 0,
  },
  kind,
  timezone: "America/Sao_Paulo",
  today: "2026-12-30",
  weekEnd: null,
  weekStart: null,
});
const open = () =>
  render(
    <ShellConfigProvider>
      <ReturnCallOneScreen customerId="ana" />
    </ShellConfigProvider>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("chamar uma cliente", () => {
  test("acha a lista em que ela está e abre a mensagem só para ela", async () => {
    candidates.mockImplementation(async ({ kind }: { kind: string }) =>
      kind === "WINBACK"
        ? list(kind, [candidate("ana", "Ana Paula"), candidate("bia", "Bia")])
        : list(kind, []),
    );
    open();
    expect(
      await screen.findByRole("heading", { name: "A mensagem" }),
    ).toBeVisible();
    expect(await screen.findByText(/Falta 1 visita para o seu prêmio/u)).toBeVisible();
    expect(candidates.mock.calls.map(([query]) => query as unknown)).toEqual([
      { kind: "RENEWAL", week: "this" },
      { kind: "RENEWAL", week: "next" },
      { days: 30, kind: "WINBACK" },
      { days: 30, kind: "WINBACK" },
    ]);
    await userEvent.click(screen.getByRole("button", { name: /Continuar/u }));
    expect(await screen.findByText("1 cliente")).toBeVisible();
  });

  test("fora das listas, explica por que e leva ao perfil", async () => {
    candidates.mockImplementation(async ({ kind }: { kind: string }) =>
      list(kind, [candidate("bia", "Bia")]),
    );
    const { container } = open();
    expect(
      await screen.findByRole("heading", {
        name: "Ela não pode ser chamada agora",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Abrir o perfil dela" }),
    ).toHaveAttribute("href", "/clientes/detalhes?id=ana&voltar=%2Ffidelidade");
    await expectNoA11yViolations(container);
  });

  test("falha de rede deixa tentar de novo", async () => {
    candidates.mockRejectedValueOnce(new Error("rede"));
    candidates.mockResolvedValue(list("RENEWAL", []));
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(
      await screen.findByRole("heading", {
        name: "Ela não pode ser chamada agora",
      }),
    ).toBeVisible();
  });
});

// A mesma frase que a IA envia (`return-message.ts`): a prévia não pode mentir.
test("a prévia leva a linha do prêmio só para quem está a uma visita", () => {
  const preview = (item: ReturnCandidate) =>
    previewBubbles({
      candidate: item,
      delivery: "PARTS",
      incentive: null,
      kind: "WINBACK",
      template: null,
      today: "2026-12-30",
      tone: "BALANCED",
    });
  expect(preview(candidate("ana", "Ana"))).toContain(
    "Falta 1 visita para o seu prêmio do cartão fidelidade: Hidratação.",
  );
  expect(preview(candidate("bia", "Bia")).join(" ")).not.toMatch(/fidelidade/u);
});
