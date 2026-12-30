import type {
  AdminFeatureList,
  AdminUserFeature,
  LoyaltyMeasurement,
} from "@avenly-ia/public-api-contract";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FlagsScreen } from "@/features/flags/FlagsScreen";
import { UserFlags } from "@/features/flags/UserFlags";
import { LoyaltyTest, verdict } from "@/features/users/LoyaltyTest";

/** Funções por usuário (D-248): em lote, no detalhe e quando algo falha. */
const changeFeature = vi.fn();
const refresh = vi.fn();
vi.mock("@/lib/api", () => ({
  changeFeature: (...args: unknown[]) => changeFeature(...args) as unknown,
}));
vi.mock("@/lib/period", () => ({
  useHref: () => (path: string) => path,
  usePeriod: () => ({ period: {} }),
}));
const accounts: AdminFeatureList["accounts"] = [
  ["ana", "Studio Ana", ["LOYALTY"]],
  ["bia", "Bia Cílios", []],
  ["caio", "Caio Barber", []],
].map(([userId, businessName, enabled]) => ({
  userId: userId as string,
  businessName: businessName as string,
  email: `${userId as string}@x.com`,
  status: "ACTIVE" as const,
  enabled: enabled as "LOYALTY"[],
}));
vi.mock("@/lib/useLive", () => ({
  useLive: () => ({
    data: { generatedAt: "2026-12-29T12:00:00.000Z", accounts },
    error: null,
    pending: false,
    refresh,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom não tem o diálogo nativo.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

/** Uma lista por função (D-250). */
const card = (name = "Cartão fidelidade") =>
  within(screen.getByRole("region", { name }));

describe("tela de funções", () => {
  it("cartão e indicação são ligados separados", async () => {
    changeFeature.mockResolvedValue({ changed: ["bia"], unchanged: [], failed: [] });
    render(<FlagsScreen />);
    const referral = card("Indique e ganhe");
    expect(referral.getByText("0 de 3 com ela")).toBeVisible();
    await userEvent.click(
      referral.getByRole("checkbox", { name: "Marcar Bia Cílios em Indique e ganhe" }),
    );
    expect(card().getByRole("button", { name: "Ligar" })).toBeDisabled();
    await userEvent.click(referral.getByRole("button", { name: "Ligar (1)" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Ligar" }),
    );
    expect(changeFeature).toHaveBeenCalledWith("REFERRAL", ["bia"], true);
  });

  it("mostra quem tem e só deixa ligar quem não tem, em lote", async () => {
    changeFeature.mockResolvedValue({
      changed: ["bia", "caio"],
      unchanged: [],
      failed: [],
    });
    render(<FlagsScreen />);
    expect(card().getByText("1 de 3 com ela")).toBeVisible();
    expect(card().getByRole("button", { name: "Ligar" })).toBeDisabled();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Marcar todos em Cartão fidelidade" }),
    );
    expect(card().getByRole("button", { name: "Desligar (1)" })).toBeEnabled();
    await userEvent.click(card().getByRole("button", { name: "Ligar (2)" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Ligar Cartão fidelidade para 2 usuários?");
    expect(dialog).toHaveTextContent("Cada pessoa recebe um aviso");
    // Nada muda antes de confirmar.
    expect(changeFeature).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Ligar" }));
    expect(changeFeature).toHaveBeenCalledWith(
      "LOYALTY",
      ["bia", "caio"],
      true,
    );
    expect(
      await screen.findByText("Cartão fidelidade ligado para 2 usuários."),
    ).toBeVisible();
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Marcar Bia Cílios em Cartão fidelidade" })).not.toBeChecked();
  });

  it("a busca ignora acento, e marcar todos vale só para o que aparece", async () => {
    render(<FlagsScreen />);
    await userEvent.type(card().getByRole("searchbox"), "cilios");
    expect(card().queryByText("Caio Barber")).toBeNull();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Marcar todos em Cartão fidelidade" }),
    );
    expect(card().getByRole("button", { name: "Ligar (1)" })).toBeEnabled();
  });

  it("diz o nome de quem não mudou e mantém a seleção", async () => {
    changeFeature.mockResolvedValue({
      changed: ["bia"],
      unchanged: [],
      failed: ["caio"],
    });
    render(<FlagsScreen />);
    for (const name of ["Marcar Bia Cílios em Cartão fidelidade", "Marcar Caio Barber em Cartão fidelidade"]) {
      await userEvent.click(screen.getByRole("checkbox", { name }));
    }
    await userEvent.click(card().getByRole("button", { name: "Ligar (2)" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Ligar" }),
    );
    expect(await screen.findByText(/Não mudou para Caio Barber/u)).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Marcar Caio Barber em Cartão fidelidade" })).toBeChecked();
  });
});

describe("funções no detalhe do usuário", () => {
  const feature = (extra: Partial<AdminUserFeature> = {}): AdminUserFeature => ({
    changedAt: "2026-12-29T12:00:00.000Z",
    changedBy: "dono@avenly.com",
    enabled: true,
    feature: "LOYALTY",
    ...extra,
  });
  const show = (item: AdminUserFeature) =>
    render(
      <UserFlags
        account={{ businessName: "Studio Ana", userId: "ana" }}
        features={[item]}
        onChanged={refresh}
      />,
    );

  it("diz quem mudou e desliga ali mesmo, com o efeito escrito", async () => {
    changeFeature.mockResolvedValue({ changed: ["ana"], unchanged: [], failed: [] });
    show(feature());
    expect(screen.getByText(/Ligada por dono@avenly.com/u)).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Desligar Cartão fidelidade" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Nada é apagado");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Desligar" }),
    );
    expect(changeFeature).toHaveBeenCalledWith("LOYALTY", ["ana"], false);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("nunca mexida diz isso, e um erro fica no diálogo", async () => {
    changeFeature.mockRejectedValue(new Error("Sem conexão"));
    show(feature({ changedAt: null, changedBy: null, enabled: false }));
    expect(screen.getByText("Nunca foi ligada")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Ligar Cartão fidelidade" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Ligar" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem conexão");
    expect(refresh).not.toHaveBeenCalled();
  });

  // Ninguém liga a área da cliente: ela segue as duas funções (D-250).
  it("a área da cliente aparece como automática", () => {
    const both = (card: boolean, referral: boolean) => (
      <UserFlags
        account={{ businessName: "Studio Ana", userId: "ana" }}
        features={[
          feature({ enabled: card }),
          feature({ enabled: referral, feature: "REFERRAL" }),
        ]}
        onChanged={refresh}
      />
    );
    const area = () =>
      screen.getByText("Área da cliente").closest("li")?.textContent ?? "";
    const { rerender } = render(both(false, true));
    expect(area()).toMatch(/Ligada$/u);
    rerender(both(true, false));
    expect(area()).toMatch(/Ligada$/u);
    rerender(both(false, false));
    expect(area()).toMatch(/Desligada$/u);
    expect(screen.queryByRole("button", { name: /Área da cliente/u })).toBeNull();
  });
});

describe("medição do teste (D-250)", () => {
  const data = (extra: Partial<LoyaltyMeasurement> = {}): LoyaltyMeasurement => ({
    afterDays: 25,
    beforeDays: 30,
    changePercent: -16.7,
    compared: 4,
    customersWithCard: 12,
    earlier: 3,
    endsOn: "2027-04-29",
    friendsCame: 2,
    goalPercent: -10,
    later: 1,
    leftProgram: 0,
    notCompared: 8,
    ready: false,
    rewardsIssued: 5,
    rewardsUsed: 1,
    solid: false,
    startedOn: "2026-12-29",
    ...extra,
  });
  it("não chama de resultado o que ainda é cedo ou é pouca gente", () => {
    expect(verdict(data()).label).toBe("Cedo para concluir");
    expect(verdict(data({ ready: true })).label).toBe("Meta atingida, só indício");
    expect(verdict(data({ ready: true, solid: true })).label).toBe("Meta atingida");
    expect(verdict(data({ changePercent: -4, ready: true, solid: true })).label).toBe(
      "Abaixo da meta",
    );
    expect(verdict(data({ changePercent: 8, ready: true })).text).toContain("mais tarde");
    expect(verdict(data({ changePercent: null })).label).toBe("Sem comparação");
  });
  it("mostra o prazo, a meta e os números", () => {
    render(<LoyaltyTest data={data()} />);
    expect(screen.getByText(/vai até 29\/04\/2027/u)).toBeVisible();
    expect(screen.getByText("30 dias")).toBeVisible();
    expect(screen.getByText("4 de 12")).toBeVisible();
  });
});
