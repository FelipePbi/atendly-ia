/** @vitest-environment jsdom */

import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  SystemStatusProvider,
  useSystemStatus,
  whatsappKeepsAiOut,
} from "@/shared/runtime/systemStatus";

/** Pedido de 2026-12-27 (D-243): sem WhatsApp a IA não aparece ativa. */

const statusGet = vi.fn();
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    notifications: { summary: () => Promise.reject(new Error("fora")) },
    status: { get: statusGet },
  }),
}));

const reading = (status: string) => ({
  accountDeletion: { dueAt: null, status: "NONE" },
  ai: { state: "ACTIVE" },
  whatsapp: { checkedAt: "", phoneNumber: null, status },
});

function Probe() {
  const status = useSystemStatus();
  return (
    <p>
      {status.whatsappView} {whatsappKeepsAiOut(status) ? "parada" : "atendendo"}
    </p>
  );
}

async function readAgain() {
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();
  });
}

beforeEach(() => statusGet.mockReset());
afterEach(() => vi.clearAllMocks());

test("desconectado para a IA, e reconectar a traz de volta", async () => {
  statusGet.mockResolvedValue(reading("DISCONNECTED"));
  render(<SystemStatusProvider><Probe /></SystemStatusProvider>);
  expect(await screen.findByText("off parada")).toBeVisible();

  statusGet.mockResolvedValue(reading("CONNECTED"));
  await readAgain();
  expect(await screen.findByText("active atendendo")).toBeVisible();
});

test("uma leitura falha não muda a tela; três seguidas param a IA", async () => {
  statusGet.mockResolvedValue(reading("CONNECTED"));
  render(<SystemStatusProvider><Probe /></SystemStatusProvider>);
  expect(await screen.findByText("active atendendo")).toBeVisible();

  statusGet.mockResolvedValue(reading("UNKNOWN"));
  await readAgain();
  await readAgain();
  expect(screen.getByText("active atendendo")).toBeVisible();
  await readAgain();
  expect(await screen.findByText("unknown parada")).toBeVisible();
});

test("abrir o app sem conseguir confirmar já mostra a IA parada", async () => {
  statusGet.mockResolvedValue(reading("UNKNOWN"));
  render(<SystemStatusProvider><Probe /></SystemStatusProvider>);
  expect(await screen.findByText("unknown parada")).toBeVisible();
});
