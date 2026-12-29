#!/usr/bin/env node

// `validate:core` — builds e suítes locais que não dependem de banco de dados.
//
// Fora deste gate, de propósito: o teste de integração do BFF, que exige um
// PostgreSQL descartável e roda em `validate:integration`.

import {
  isMain,
  printSummary,
  runGate,
  STATUS,
} from "./lib/gate.mjs";

const npm = (cwd, name, ...args) => ({
  name,
  cwd,
  command: "npm",
  args,
});

export const coreSteps = [
  npm("apps/scheduling-service", "build:scheduling-service", "run", "build"),
  npm("apps/ai-orchestrator", "build:ai-orchestrator", "run", "build"),
  // Constrói o pacote de contrato e atualiza a cópia dele em
  // apps/*/node_modules — os dois apps o instalam por cópia (`install-links`),
  // então compilar a fonte sem atualizar a cópia mediria o pacote velho.
  {
    name: "build:public-api-contract",
    cwd: ".",
    command: "node",
    args: ["scripts/build-public-api-contract.mjs"],
  },
  npm("apps/bff", "build:bff", "run", "build"),
  npm("apps/frontend", "build:frontend", "run", "build"),
  npm("apps/admin", "build:admin", "run", "build"),

  npm("apps/ai-orchestrator", "test:ai-orchestrator", "test"),
  // Regras de identidade de cliente que não dependem de banco: telefone não
  // exclusivo, criação explícita e autorização de notas/tags. Persistência e
  // transação de confirmação ficam em validate:integration.
  npm("apps/scheduling-service", "test:scheduling-service", "test"),
  // Adapter HTTP do frontend: sessão/CSRF sem cookie jar compartilhado. Não
  // abre banco nem rede, então pertence ao core.
  npm("apps/frontend", "test:frontend", "test"),
  npm("apps/admin", "test:admin", "test"),
  // Período, saldo, vigia e textos da área administrativa: sem banco. As rotas
  // dela ficam em validate:integration, com a suíte do BFF.
  npm(
    "apps/bff",
    "test:bff-admin-unit",
    "test",
    "--",
    "tests/admin-period.test.ts",
    "tests/admin-monitor.test.ts",
    "tests/security.test.ts",
  ),

  {
    name: "build:evolution-go",
    cwd: "apps/evolution-go",
    command: "go",
    args: ["build", "./..."],
  },
  {
    name: "vet:evolution-go",
    cwd: "apps/evolution-go",
    command: "go",
    args: ["vet", "./..."],
  },
  {
    name: "test:evolution-go",
    cwd: "apps/evolution-go",
    command: "go",
    args: ["test", "-count=1", "./..."],
  },

  {
    name: "test:gate-scripts",
    cwd: ".",
    command: "node",
    args: ["--test", "scripts/tests/**/*.test.mjs"],
  },
  {
    name: "audit:static",
    cwd: ".",
    command: "node",
    args: ["scripts/final-production-audit.mjs"],
  },
  // Goal035/WU-09 — reprodução do achado A-03 (Goal030). Exit 1 se o contrato
  // compartilhado entre BFF e frontend sumir ou for desligado; exit 0 hoje.
  {
    name: "repro:a03-contract-drift",
    cwd: ".",
    command: "node",
    args: ["apps/bff/tests/goal030-a03-contract-drift.repro.mjs"],
  },

  // Declarados explicitamente para que "sem suíte" não se confunda com
  // "suíte aprovada".
  {
    name: "test:bff",
    cwd: "apps/bff",
    skip: "only the integration suite exists; it runs in validate:integration",
  },
];

export function main() {
  const { results, exitCode } = runGate("validate:core", coreSteps);
  printSummary("validate:core", results);
  if (exitCode !== 0) {
    console.error(
      "\nvalidate:core FAILED — see the failed steps above. Nothing here proves database persistence; run validate:integration for that.",
    );
  } else {
    console.log(
      `\nvalidate:core PASSED — ${results.filter((item) => item.status === STATUS.skipped).length} step(s) skipped and reported above; database persistence is validated only by validate:integration.`,
    );
  }
  return exitCode;
}

if (isMain(import.meta.url)) process.exit(main());
