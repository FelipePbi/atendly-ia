// @vitest-environment jsdom
/**
 * Serviço que aparece só como "Atendimento" na área da cliente (D-247): a
 * opção existe só na conta em teste, e fora dela nada muda no que é salvo.
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";

import { ServiceForm } from "@/features/services/ServiceForm";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";
import { claimSessionMemory } from "@/shared/runtime/sessionMemory";

const listFeatures = vi.fn();
const update = vi.fn();
const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/servicos/editar",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams("id=s1"),
}));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    features: { list: listFeatures },
    serviceCatalog: {
      getAiInstruction: async () => ({ content: "" }),
      list: async () => ({ editable: true, items: [service], source: "AVENLY" }),
      update,
    },
  }),
}));
const service = {
  active: true,
  bufferAfterMinutes: 0,
  bufferBeforeMinutes: 0,
  colorToken: "ROSE",
  description: null,
  discreet: false,
  durationMinutes: 45,
  id: "s1",
  name: "Depilação",
  needsReview: false,
  price: 80,
  priceType: "FIXED",
  recurrenceIntervalDays: null,
  reviewOrigin: null,
};

let owner = 0;
async function openForm(enabled: boolean) {
  claimSessionMemory(`dona-${(owner += 1)}`);
  listFeatures.mockResolvedValue({ enabled: enabled ? ["LOYALTY"] : [] });
  update.mockResolvedValue(service);
  render(
    <ShellConfigProvider>
      <ServiceForm edit serviceId="s1" />
    </ShellConfigProvider>,
  );
  await screen.findByLabelText("Nome");
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const option = { name: /Esconder o nome na área da cliente/u };

test("na conta em teste, a marca vai junto com o serviço", async () => {
  const user = userEvent.setup();
  await openForm(true);
  await user.click(await screen.findByRole("checkbox", option));
  await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
  expect(update).toHaveBeenCalledWith(
    "s1",
    expect.objectContaining({ discreet: true }),
  );
});

test("fora do teste, a opção não aparece nem vai no salvamento", async () => {
  const user = userEvent.setup();
  await openForm(false);
  await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
  expect(screen.queryByRole("checkbox", option)).toBeNull();
  expect(update.mock.calls[0][1]).not.toHaveProperty("discreet");
});
