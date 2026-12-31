import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { env } from "../../src/config/env.js";

/**
 * 31/12/2026 (D-279): a profissional desligou o sandbox na tela, e uma lista de
 * números no servidor, que a tela não mostrava, seguiu calando a IA para as
 * clientes. Quem limita a quem a IA responde é só o sandbox do negócio.
 */
it("não existe lista de números no servidor por cima do sandbox", () => {
  const compose = readFileSync(
    new URL("../../../../docker-compose.prod.yml", import.meta.url),
    "utf8",
  );
  expect(compose).toContain("INBOX_WORKER_ENABLED");
  expect(compose).not.toMatch(/REPLY_ONLY/u);
  expect(Object.keys(env).filter((key) => /REPLY_ONLY/u.test(key))).toEqual([]);
});
