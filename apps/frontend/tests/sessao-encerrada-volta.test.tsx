// @vitest-environment jsdom
/**
 * Revisão de 2026-12-25: a sessão que acabava no meio do uso levava ao login
 * sem explicação e, depois de entrar, sempre ao Início. Agora o login explica e
 * a pessoa volta à tela em que estava, só ela e só nesta aba.
 */

import { act, render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type * as DataModule from "@/data";
import { BffHttpError, type Session } from "@/data";
import { resetSplashForTests } from "@/shared/motion/splash";

let pathname = "/clientes/detalhes";
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace }),
}));

const session = vi.fn();
vi.mock("@/data", async (importOriginal) => ({
  ...(await importOriginal<typeof DataModule>()),
  createBffServiceRegistry: () => ({ auth: { session } }),
}));

import {
  ProductRuntimeProvider,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import {
  rememberReturn,
  returnPathFor,
  sessionJustEnded,
} from "@/shared/runtime/sessionReturn";

function sessionOf(id: string, onboardingCompleted = true): Session {
  return {
    businessProfile: null,
    onboardingCompleted,
    tenant: { id: `t-${id}`, name: "Studio" },
    user: { email: "dona@example.com", id, name: "Dona" },
  } as unknown as Session;
}

const expired = new BffHttpError({
  code: "UNAUTHORIZED",
  message: "x",
  requestId: "r",
  status: 401,
});

type Runtime = ReturnType<typeof useProductRuntime>;
let runtime = {} as Runtime;
function Probe() {
  const value = useProductRuntime();
  useEffect(() => {
    runtime = value;
  }, [value]);
  return null;
}
const app = () => (
  <ProductRuntimeProvider>
    <Probe />
  </ProductRuntimeProvider>
);

/** Abre a tela logada e deixa a sessão acabar com ela aberta. */
async function useUntilExpired() {
  session.mockResolvedValue(sessionOf("ana"));
  const view = render(app());
  await waitFor(() => expect(runtime.phase).toBe("authenticated"));
  session.mockRejectedValue(expired);
  await act(async () => {
    await runtime.refreshSession();
  });
  expect(replace).toHaveBeenLastCalledWith("/login");
  return view;
}

/** O login entra como `id`, com o runtime que já estava montado. */
async function enterAs(view: ReturnType<typeof render>, next: Session) {
  pathname = "/login";
  view.rerender(app());
  session.mockResolvedValue(next);
  await act(async () => {
    await runtime.refreshSession();
  });
}

beforeEach(() => {
  runtime = {} as Runtime;
  pathname = "/clientes/detalhes";
  window.history.replaceState(null, "", "/clientes/detalhes?id=c1");
  window.sessionStorage.clear();
  replace.mockReset();
  session.mockReset();
  resetSplashForTests();
  window.localStorage.setItem("avenly:signed-in", "1");
});

describe("sessão encerrada no meio do uso", () => {
  test("o login explica e a mesma pessoa volta à tela em que estava", async () => {
    const view = await useUntilExpired();
    expect(sessionJustEnded()).toBe(true);

    await enterAs(view, sessionOf("ana"));
    expect(replace).toHaveBeenLastCalledWith("/clientes/detalhes?id=c1");

    pathname = "/clientes/detalhes";
    view.rerender(app());
    await waitFor(() => expect(sessionJustEnded()).toBe(false));
  });

  test("outra pessoa vai para o Início", async () => {
    const view = await useUntilExpired();
    await enterAs(view, sessionOf("bia"));
    expect(replace).toHaveBeenLastCalledWith("/inicio");
  });

  test("quem ainda está no onboarding segue para o onboarding", async () => {
    const view = await useUntilExpired();
    await enterAs(view, sessionOf("ana", false));
    expect(replace).toHaveBeenLastCalledWith("/onboarding");
  });

  test("Sair não guarda nada", async () => {
    session.mockResolvedValue(sessionOf("ana"));
    render(app());
    await waitFor(() => expect(runtime.phase).toBe("authenticated"));
    act(() => runtime.setUnauthenticated());
    expect(replace).toHaveBeenLastCalledWith("/login");
    expect(window.sessionStorage).toHaveLength(0);
  });
});

test("só guarda caminho interno do app", () => {
  for (const path of ["//evil.example", "/\\evil.example", "https://evil.example", "/"]) {
    rememberReturn({ ended: true, path, userId: "ana" });
    expect(returnPathFor("ana")).toBe("/inicio");
  }
  // Mesmo que alguém escreva direto no armazenamento da aba.
  window.sessionStorage.setItem(
    "avenly:session-return",
    JSON.stringify({ ended: true, path: "//evil.example", userId: "ana" }),
  );
  expect(returnPathFor("ana")).toBe("/inicio");
  expect(sessionJustEnded()).toBe(false);
});
