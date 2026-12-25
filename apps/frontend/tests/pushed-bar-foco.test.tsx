// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test, vi } from "vitest";

import { PushedBar } from "@/shared/layout/PushedBar";
import { Dialog } from "@/shared/ui/Dialog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/clientes/detalhes",
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

function Screen() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PushedBar
        backHref="/clientes"
        backLabel="Voltar"
        menuItems={[{ label: "Desativar", onSelect: () => setOpen(true) }]}
      />
      <Dialog
        onClose={() => setOpen(false)}
        open={open}
        title="Desativar cliente?"
      >
        <button type="button">Desativar</button>
      </Dialog>
    </>
  );
}

test("fechar a janela aberta pelo menu devolve o foco ao ⋯", async () => {
  // Revisão de 2026-12-25: o item do menu sumia e o foco caía no início da
  // página, então quem usa teclado tinha de percorrer a tela toda de novo.
  const user = userEvent.setup();
  render(<Screen />);
  const more = screen.getByRole("button", { name: "Mais ações" });
  await user.click(more);
  await user.click(screen.getByRole("menuitem", { name: "Desativar" }));
  await screen.findByRole("dialog");
  await user.keyboard("{Escape}");
  expect(more).toHaveFocus();
});
