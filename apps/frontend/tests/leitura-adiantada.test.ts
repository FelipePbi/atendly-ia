/**
 * Revisão de performance de 2026-12-25: a leitura da primeira tela esperava a
 * verificação da sessão terminar. Agora sai junto, e só serve uma vez.
 */
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  dropEarlyReads,
  readEarly,
  takeEarly,
} from "@/shared/runtime/earlyRead";

afterEach(() => {
  dropEarlyReads();
  vi.useRealTimers();
});

describe("leitura adiantada", () => {
  test("quem consome pega a mesma promessa, uma vez só", async () => {
    const read = vi.fn().mockResolvedValue("painel");
    readEarly("dashboard", read);
    readEarly("dashboard", read);
    expect(read).toHaveBeenCalledTimes(1);
    await expect(takeEarly("dashboard")).resolves.toBe("painel");
    expect(takeEarly("dashboard")).toBeNull();
  });

  test("leitura velha não aparece como atual", () => {
    vi.useFakeTimers();
    readEarly("dashboard", () => Promise.resolve("antigo"));
    vi.advanceTimersByTime(10_001);
    expect(takeEarly("dashboard")).toBeNull();
  });

  test("sair descarta o que a sessão anterior pediu", () => {
    readEarly("onboarding", () => Promise.resolve("de outra pessoa"));
    dropEarlyReads();
    expect(takeEarly("onboarding")).toBeNull();
  });
});
