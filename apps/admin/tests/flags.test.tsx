import type {
  AdminFeatureList,
  AdminUserFeature,
} from "@avenly-ia/public-api-contract";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FlagsScreen } from "@/features/flags/FlagsScreen";
import { UserFlags } from "@/features/flags/UserFlags";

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

describe("tela de funções", () => {
  it("mostra quem tem e só deixa ligar quem não tem, em lote", async () => {
    changeFeature.mockResolvedValue({
      changed: ["bia", "caio"],
      unchanged: [],
      failed: [],
    });
    render(<FlagsScreen />);
    expect(screen.getByText("1 de 3 com ela")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ligar" })).toBeDisabled();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Marcar todos em Fidelidade" }),
    );
    expect(screen.getByRole("button", { name: "Desligar (1)" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Ligar (2)" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Ligar Fidelidade para 2 usuários?");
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
      await screen.findByText("Fidelidade ligada para 2 usuários."),
    ).toBeVisible();
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Marcar Bia Cílios" })).not.toBeChecked();
  });

  it("a busca ignora acento, e marcar todos vale só para o que aparece", async () => {
    render(<FlagsScreen />);
    await userEvent.type(screen.getByRole("searchbox"), "cilios");
    expect(screen.queryByText("Caio Barber")).toBeNull();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Marcar todos em Fidelidade" }),
    );
    expect(screen.getByRole("button", { name: "Ligar (1)" })).toBeEnabled();
  });

  it("diz o nome de quem não mudou e mantém a seleção", async () => {
    changeFeature.mockResolvedValue({
      changed: ["bia"],
      unchanged: [],
      failed: ["caio"],
    });
    render(<FlagsScreen />);
    for (const name of ["Marcar Bia Cílios", "Marcar Caio Barber"]) {
      await userEvent.click(screen.getByRole("checkbox", { name }));
    }
    await userEvent.click(screen.getByRole("button", { name: "Ligar (2)" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Ligar" }),
    );
    expect(await screen.findByText(/Não mudou para Caio Barber/u)).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Marcar Caio Barber" })).toBeChecked();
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
      screen.getByRole("button", { name: "Desligar Fidelidade" }),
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
      screen.getByRole("button", { name: "Ligar Fidelidade" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Ligar" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem conexão");
    expect(refresh).not.toHaveBeenCalled();
  });
});
