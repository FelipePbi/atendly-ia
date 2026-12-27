import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // Data tests stay on `node`: they exercise schemas and the HTTP adapter,
    // where a DOM would only add globals nobody asked for. Component tests opt
    // into a DOM per file with `@vitest-environment jsdom`, so the environment
    // is visible in the file that needs it rather than implied by a glob.
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    // O runner do CI é bem mais lento que a máquina de quem desenvolve, e um
    // teste de formulário longo passava dos 5 s do padrão sem defeito nenhum.
    testTimeout: 15_000,
    setupFiles: ["./tests/setup/dom.ts"],
  },
});
