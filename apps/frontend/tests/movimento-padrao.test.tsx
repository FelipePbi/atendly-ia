// @vitest-environment jsdom
/**
 * O movimento da área logada num lugar só (D-235, pedido de 2026-12-27:
 * "algo padronizado, se alterar o loading de alguma tela deve refletir em
 * todos os locais").
 *
 * O que esta suíte prova:
 *
 * 1. toda troca de tela tem o movimento certo, e a seção que cuida do próprio
 *    não é animada duas vezes;
 * 2. o destaque do seletor desliza da opção antiga para a nova, some no fim e,
 *    com movimento reduzido, só aparece;
 * 3. o diálogo fecha na hora para o app, e o nó que saiu esmaece morto;
 * 4. nenhuma tela desenha o próprio carregamento.
 *
 * jsdom não anima: `animate` é um dublê. O movimento em si foi conferido
 * quadro a quadro no navegador.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { AnimatedNumber } from "@/shared/motion/AnimatedNumber";
import { GlideGroup } from "@/shared/motion/GlideGroup";
import { COMMIT_TIMEOUT_MS, pushWithViewTransition, ROUTE_WAITING_CLASS, useSettleNavigation } from "@/shared/motion/PageTransition";
import { screenMove } from "@/shared/motion/screenTransitions";
import { Dialog } from "@/shared/ui/Dialog";
import { Loading, LoadMoreButton } from "@/shared/ui/Loading";

type Played = { finish: () => void; frames: Keyframe[]; node: Element };
const played: Played[] = [];

function supportAnimate() {
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value(this: Element, frames: Keyframe[]) {
      let finish = () => undefined as void;
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      played.push({ finish, frames, node: this });
      return { finished };
    },
  });
  // jsdom não faz layout: cada opção ocupa 100 px, na ordem.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const index = this.parentElement
        ? Array.from(this.parentElement.children).indexOf(this)
        : 0;
      return new DOMRect(index * 100, 0, 100, 40);
    },
  );
}

function reduceMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      addEventListener: () => undefined,
      matches: reduce && query.includes("reduce"),
      removeEventListener: () => undefined,
    }),
  });
}

afterEach(() => {
  played.length = 0;
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(window, "matchMedia");
});

describe("cada troca de tela tem um movimento só", () => {
  const phone = { hasList: false, wide: false };
  const desk = { hasList: true, wide: true };
  test.each([
    ["menu, de uma seção a outra", "/inicio", "/clientes", phone, "section"],
    [
      "abrir um item no celular",
      "/clientes",
      "/clientes/detalhes",
      phone,
      "screen-forward",
    ],
    [
      "subir um nível no celular",
      "/servicos/editar",
      "/servicos",
      phone,
      "screen-back",
    ],
    [
      "do Início direto a um atendimento",
      "/inicio",
      "/agenda/agendamento",
      phone,
      "screen-forward",
    ],
    [
      "abrir com a lista ao lado",
      "/clientes",
      "/clientes/detalhes",
      desk,
      "screen-panel",
    ],
    [
      "Importação faz parte de Configurações",
      "/configuracoes",
      "/importacao",
      phone,
      "screen-forward",
    ],
    ["a Agenda cuida da própria", "/agenda", "/agenda/novo", phone, null],
    [
      "Conversas com a lista ao lado cuida da própria",
      "/conversas",
      "/conversas/1",
      desk,
      null,
    ],
    ["sair da área logada", "/inicio", "/termos-de-uso", phone, null],
    ["a mesma tela", "/inicio", "/inicio", phone, null],
  ])("%s", (_name, from, to, layout, expected) => {
    expect(screenMove({ ...layout, from, to })).toBe(expected);
  });

  test("o voltar da barra volta, mesmo para outra seção; `none` não anima", () => {
    const back = { from: "/clientes/detalhes", hint: "back", to: "/faturamento" };
    expect(screenMove({ ...phone, ...back })).toBe("screen-back");
    expect(screenMove({ ...phone, ...back, hint: "none" })).toBeNull();
  });
});

function Options({ value }: { value: string }) {
  return (
    <GlideGroup aria-label="Ver por" role="group">
      {["Dia", "Semana", "Mês"].map((option) => (
        <button
          className={option === value ? "is-active" : ""}
          key={option}
          style={
            option === value ? { backgroundColor: "rgb(255, 255, 255)" } : {}
          }
          type="button"
        >
          {option}
        </button>
      ))}
    </GlideGroup>
  );
}

describe("o destaque do seletor desliza", () => {
  test("vai da opção antiga para a nova e some no fim", async () => {
    vi.useFakeTimers();
    supportAnimate();
    reduceMotion(false);
    const { rerender } = render(<Options value="Dia" />);
    const group = screen.getByRole("group", { name: "Ver por" });
    expect(played).toHaveLength(0); // a primeira pintura não anima

    rerender(<Options value="Mês" />);
    expect(played).toHaveLength(1);
    expect(played[0].frames.map((frame) => frame.transform)).toEqual([
      "translate(0px, 0px)",
      "translate(200px, 0px)",
    ]);
    expect(group.querySelector(".motion-glide")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(group).toHaveAttribute("data-gliding", "run");

    await act(async () => {
      played[0].finish();
      await vi.runAllTimersAsync();
    });
    // Em repouso, só o destaque que a tela já desenha.
    expect(group).not.toHaveAttribute("data-gliding");
    expect(group.querySelector(".motion-glide")).toBeNull();
  });

  test("renderizar sem trocar a opção não anima", () => {
    supportAnimate();
    const { rerender } = render(<Options value="Dia" />);
    rerender(<Options value="Dia" />);
    expect(played).toHaveLength(0);
  });

  test("com movimento reduzido, aparece no lugar só com opacidade", () => {
    supportAnimate();
    reduceMotion(true);
    const { rerender } = render(<Options value="Dia" />);
    rerender(<Options value="Semana" />);
    expect(played[0].frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  });
});

describe("o diálogo sai com fade sem segurar o app", () => {
  function Name({ open }: { open: boolean }) {
    return (
      <Dialog onClose={() => undefined} open={open} title="Nome">
        <input aria-label="Seu nome" />
      </Dialog>
    );
  }

  test("fechado na hora; o nó que saiu some morto, com o que estava escrito", async () => {
    supportAnimate();
    const { rerender } = render(<Name open />);
    await userEvent.type(screen.getByLabelText("Seu nome"), "Marina");

    rerender(<Name open={false} />);
    await act(async () => undefined);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const ghost = document.querySelector<HTMLElement>(".overlay");
    expect(ghost?.inert).toBe(true);
    expect(ghost?.querySelector("input")).toHaveValue("Marina");

    await act(async () => {
      for (const { finish } of played) finish();
    });
    expect(document.querySelector(".overlay")).toBeNull();
  });

  test("também quando quem o abriu some da tela", async () => {
    supportAnimate();
    const { unmount } = render(<Name open />);
    unmount();
    await act(async () => undefined);
    expect(document.querySelector(".overlay")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    await act(async () => {
      for (const { finish } of played) finish();
    });
    expect(document.querySelector(".overlay")).toBeNull();
  });

  test("sem a API de animação, sai de uma vez", async () => {
    const { rerender } = render(<Name open />);
    rerender(<Name open={false} />);
    await act(async () => undefined);
    expect(document.querySelector(".overlay")).toBeNull();
  });
});

describe("um carregamento só", () => {
  test("rápido não mostra o símbolo; demorado mostra, e o aviso é um só", () => {
    vi.useFakeTimers();
    const { container } = render(<Loading label="Carregando contatos" />);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando contatos");
    expect(container.querySelector(".brand-loader")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(container.querySelector(".brand-loader")).not.toBeNull();
    expect(screen.getAllByText("Carregando contatos")).toHaveLength(1);
  });

  test("o botão de mais itens fica ocupado e não aceita outro toque", () => {
    render(
      <LoadMoreButton loading onClick={() => undefined}>
        Mostrar mais
      </LoadMoreButton>,
    );
    const button = screen.getByRole("button", { name: "Carregando…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  test("nenhuma tela escreve “Carregando…” solto nem monta o próprio anel", () => {
    const features = path.join(__dirname, "../src/features");
    const loose = readdirSync(features, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      // Acesso e pareamento usam o anel dentro do próprio botão e do QR; a
      // mídia do chat tem o texto no lugar do arquivo que vai chegar.
      .filter((file) => !/AuthScreen|WhatsAppLinkView|MessageAttachment/u.test(file))
      .filter((file) => {
        const source = readFileSync(path.join(features, file), "utf8");
        return (
          /className="spinner/u.test(source) ||
          /\? "Carregando(…|\.\.\.)"/u.test(source) ||
          /<p[^>]*>\s*Carregando[^<]*(…|\.\.\.)\s*<\/p>/u.test(source)
        );
      });
    expect(loose).toEqual([]);
  });
});

test("o número em destaque diz o valor uma vez, escrito como no resto do app", () => {
  render(
    <p data-testid="total">
      <AnimatedNumber text="R$ 11.600,00" value={11600} />
    </p>,
  );
  expect(screen.getByTestId("total")).toHaveTextContent(/^R\$ 11\.600,00$/);
  // A folga dos algarismos empurrava o cartão do Faturamento 8 px.
  const css = readFileSync(
    path.join(__dirname, "../src/shared/styles/avenly-motion.css"),
    "utf8",
  );
  expect(css).toMatch(
    /\.motion-number \{[^}]*margin-block: calc\(-1 \* var\(--number-flow-mask-height\)\)/,
  );
});

describe("tela nova que demora não congela a de agora", () => {
  function Navigator({ pathname }: { pathname: string }) {
    useSettleNavigation(pathname);
    return null;
  }

  test("passou do limite, desiste da animação, mostra a espera e a tira na chegada", async () => {
    vi.useFakeTimers();
    // Pular rejeita `ready`: solto, viraria erro no console da pessoa.
    let rejectReady = (_reason: Error) => undefined as void;
    const ready = new Promise<void>((_resolve, reject) => {
      rejectReady = reject;
    });
    const skipTransition = vi.fn(() => rejectReady(new Error("skipped")));
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: (update: () => Promise<void>) => ({
        finished: update(),
        ready,
        skipTransition,
      }),
    });
    const root = document.documentElement;
    const { rerender } = render(<Navigator pathname="/inicio" />);
    const push = vi.fn();
    void pushWithViewTransition({ push } as never, "/clientes", {
      types: ["section"],
    });
    expect(push).toHaveBeenCalledWith("/clientes");

    await vi.advanceTimersByTimeAsync(COMMIT_TIMEOUT_MS - 10);
    expect(skipTransition).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(skipTransition).toHaveBeenCalledOnce();
    expect(root).toHaveClass(ROUTE_WAITING_CLASS);
    expect(root).not.toHaveClass("is-view-transition");

    rerender(<Navigator pathname="/clientes" />);
    expect(root).not.toHaveClass(ROUTE_WAITING_CLASS);
    Reflect.deleteProperty(document, "startViewTransition");
  });
});
