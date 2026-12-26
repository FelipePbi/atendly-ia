// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, expect, test, vi } from "vitest";

import { useLeaveGuard } from "@/shared/runtime/useLeaveGuard";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

/** Tela de configuração: salva e continua aberta. */
function Settings() {
  const [dirty, setDirty] = useState(false);
  const guard = useLeaveGuard(dirty, "/configuracoes");
  return (
    <>
      <button onClick={() => setDirty(true)} type="button">
        Mudar
      </button>
      <button onClick={() => setDirty(false)} type="button">
        Salvar
      </button>
      <a href="/agenda">Agenda</a>
      {guard.dialog}
    </>
  );
}

/** O voltar do jsdom chega depois, como no navegador. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

beforeEach(() => {
  push.mockReset();
  window.history.replaceState(null, "", "/configuracoes/retorno");
});

test("mudança não salva pergunta antes de sair pelo menu", async () => {
  const user = userEvent.setup();
  render(<Settings />);
  await user.click(screen.getByRole("button", { name: "Mudar" }));
  await user.click(screen.getByRole("link", { name: "Agenda" }));
  expect(
    await screen.findByRole("dialog", { name: "Sair sem salvar?" }),
  ).toBeVisible();
  expect(push).not.toHaveBeenCalled();
});

test("salvou e ficou na tela: a entrada repetida do histórico sai", async () => {
  // Revisão de 2026-12-25: sem isto o primeiro "voltar" depois de salvar não
  // fazia nada.
  const user = userEvent.setup();
  render(<Settings />);
  const back = vi.spyOn(window.history, "back");
  await user.click(screen.getByRole("button", { name: "Mudar" }));
  await user.click(screen.getByRole("button", { name: "Salvar" }));
  await settle();
  expect(back).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).toBeNull();
  // E o aviso saiu de cena: o link navega sozinho.
  screen
    .getByRole("link", { name: "Agenda" })
    .addEventListener("click", (event) => event.preventDefault());
  await user.click(screen.getByRole("link", { name: "Agenda" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("recarregou com mudança e mudou de novo: não empilha outra entrada", async () => {
  // Reteste de 2026-12-26: a entrada repetida da carga anterior continuava lá,
  // outra entrava por cima e "Sair sem salvar" parava no próprio formulário.
  const user = userEvent.setup();
  const first = render(<Settings />);
  const pushState = vi.spyOn(window.history, "pushState");
  await user.click(screen.getByRole("button", { name: "Mudar" }));
  expect(pushState).toHaveBeenCalledTimes(1);

  // Recarregar monta a tela de novo na mesma entrada do histórico.
  first.unmount();
  render(<Settings />);
  await user.click(screen.getByRole("button", { name: "Mudar" }));
  expect(pushState).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole("link", { name: "Agenda" }));
  expect(
    await screen.findByRole("dialog", { name: "Sair sem salvar?" }),
  ).toBeVisible();
  pushState.mockRestore();
});
