// @vitest-environment jsdom
/**
 * "Editar dados" do perfil (revisão de 2026-12-25): a edição não dizia por que
 * não salvava, gravava telefone que não existe e aceitava, sem avisar, o
 * telefone de outra cliente. As regras agora são as do cadastro novo.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import { CustomerIdentityForm } from "@/features/customers/CustomerIdentityForm";

import { expectNoA11yViolations } from "./support/a11y";

const update = vi.fn();
const listCandidatesByPhone = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({ customers: { listCandidatesByPhone, update } }),
}));

const onSaved = vi.fn();

function renderForm(phone: string | null = "+5511981059708") {
  return render(
    <CustomerIdentityForm
      customer={{ id: "c1", name: "Lu", phone }}
      onCancel={vi.fn()}
      onSaved={onSaved}
    />,
  );
}

const name = () => screen.getByLabelText("Nome");
const phone = () => screen.getByLabelText("Telefone");
const save = () => screen.getByRole("button", { name: "Salvar alterações" });

beforeEach(() => {
  onSaved.mockReset();
  update.mockReset().mockResolvedValue({ id: "c1", name: "Lu", phone: null });
  listCandidatesByPhone.mockReset().mockResolvedValue({ items: [] });
});

test("abre com a máscara e só manda o telefone quando ele muda", async () => {
  const user = userEvent.setup();
  renderForm();
  expect(phone()).toHaveValue("+55 (11) 98105-9708");

  await user.type(name(), "ísa");
  await user.click(save());

  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(update).toHaveBeenCalledWith("c1", { name: "Luísa" });
});

test("número antigo de outro formato não impede de corrigir o nome", async () => {
  const user = userEvent.setup();
  renderForm("+14155550100");
  expect(phone()).toHaveValue("+14155550100");

  await user.type(name(), "ísa");
  await user.click(save());

  await waitFor(() =>
    expect(update).toHaveBeenCalledWith("c1", { name: "Luísa" }),
  );
});

test("sem nome e sem telefone, ou com telefone que não existe, a frase diz o motivo", async () => {
  const user = userEvent.setup();
  renderForm();

  await user.clear(name());
  await user.clear(phone());
  await user.click(save());
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Informe ao menos o nome ou o telefone do cliente.",
  );

  await user.type(phone(), "119999");
  await user.click(save());
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Confira o telefone: DDD e número, como (11) 91234-5678.",
  );
  expect(update).not.toHaveBeenCalled();
});

test("telefone de outra cliente avisa de quem é e só salva confirmando", async () => {
  listCandidatesByPhone.mockResolvedValue({
    items: [
      { id: "c1", name: "Lu", phone: "+5511981000000" },
      { id: "c2", name: "Ana Paula Ribeiro", phone: "+5511981000000" },
    ],
  });
  const user = userEvent.setup();
  const { container } = renderForm(null);
  await user.type(phone(), "11981000000");
  await user.click(save());

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Este número já está em: Ana Paula Ribeiro.",
  );
  expect(update).not.toHaveBeenCalled();
  await expectNoA11yViolations(container);

  await user.click(screen.getByRole("button", { name: "Salvar mesmo assim" }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith("c1", {
      name: "Lu",
      phone: "11981000000",
    }),
  );
});
