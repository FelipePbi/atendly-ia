// @vitest-environment jsdom
/**
 * Funções liberadas pela administração (D-248): o app muda sozinho, com a tela
 * aberta, e a central conta o que mudou.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { notificationCopy } from "@/features/notifications/notificationViews";
import { refreshFeatures, useFeature } from "@/shared/runtime/features";
import { claimSessionMemory } from "@/shared/runtime/sessionMemory";

const list = vi.fn();
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({ features: { list } }),
}));

function Probe() {
  const enabled = useFeature("LOYALTY");
  return <p>{enabled === null ? "não sei" : enabled ? "ligada" : "desligada"}</p>;
}
const refresh = () => act(() => refreshFeatures());

let owner = 0;
beforeEach(() => {
  claimSessionMemory(`dona-${(owner += 1)}`);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("função da conta", () => {
  test("liga e desliga com a tela aberta, sem recarregar", async () => {
    list.mockResolvedValue({ enabled: [] });
    render(<Probe />);
    expect(screen.getByText("não sei")).toBeVisible();
    expect(await screen.findByText("desligada")).toBeVisible();
    list.mockResolvedValue({ enabled: ["LOYALTY"] });
    await refresh();
    expect(screen.getByText("ligada")).toBeVisible();
    list.mockResolvedValue({ enabled: [] });
    await refresh();
    expect(screen.getByText("desligada")).toBeVisible();
  });

  test("uma leitura que falha não tira a função da tela", async () => {
    list.mockResolvedValue({ enabled: ["LOYALTY"] });
    render(<Probe />);
    await screen.findByText("ligada");
    list.mockRejectedValue(new Error("rede"));
    await refresh();
    expect(screen.getByText("ligada")).toBeVisible();
  });

  test("sem nenhuma resposta, a função fica escondida", async () => {
    list.mockRejectedValue(new Error("rede"));
    render(<Probe />);
    expect(await screen.findByText("desligada")).toBeVisible();
  });

  // Duas pessoas no mesmo aparelho: a resposta da primeira não vale para a outra.
  test("a resposta pedida por outra sessão é descartada", async () => {
    let answer: (value: { enabled: string[] }) => void = () => undefined;
    list.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const late = refreshFeatures();
    await Promise.resolve();
    claimSessionMemory("outra-pessoa");
    list.mockResolvedValue({ enabled: [] });
    render(<Probe />);
    await screen.findByText("desligada");
    answer({ enabled: ["LOYALTY"] });
    await act(() => late);
    expect(screen.getByText("desligada")).toBeVisible();
  });
});

test("o aviso diz o que mudou, e só o de ligada leva à tela", () => {
  const notice = (kind: "FEATURE_DISABLED" | "FEATURE_ENABLED", payload: object) =>
    notificationCopy({
      id: "n1",
      kind,
      level: "INFO",
      occurredAt: "2026-12-29T12:00:00.000Z",
      payload,
      readAt: null,
      resolvedAt: null,
      shape: "EVENT",
      subjectId: null,
    });
  expect(notice("FEATURE_ENABLED", { feature: "LOYALTY" })).toMatchObject({
    href: "/fidelidade",
    title: "Cartão fidelidade liberado",
  });
  expect(notice("FEATURE_DISABLED", { feature: "LOYALTY" })).toMatchObject({
    description: expect.stringContaining("ficam guardados") as string,
    href: null,
    title: "Cartão fidelidade desativado",
  });
  expect(notice("FEATURE_ENABLED", { feature: "REFERRAL" })).toMatchObject({
    href: "/fidelidade/indicacoes",
    title: "Indique e ganhe liberado",
  });
  expect(notice("FEATURE_ENABLED", { feature: "FUTURA" })).toMatchObject({
    href: null,
    title: "Nova função liberada",
  });
});
