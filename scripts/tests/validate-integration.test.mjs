import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";

import { repositoryRoot } from "../lib/gate.mjs";
import {
  aiTransportTargetUrl,
  assertDriverResolvesSameDestination,
  driverDestination,
  evolutionTargetUrl,
  IntegrationTargetError,
  integrationSteps,
  schedulingTargetUrl,
  resolveIntegrationTarget,
} from "../validate-integration.mjs";

const validUrl = "postgresql://pgtest:pgtest@127.0.0.1:55432/avenly_bff_test";

function refusal(environment) {
  try {
    resolveIntegrationTarget(environment);
  } catch (error) {
    assert.ok(
      error instanceof IntegrationTargetError,
      `unexpected error type: ${error}`,
    );
    return error;
  }
  return assert.fail("expected resolveIntegrationTarget to refuse the target");
}

test("refuses to run without an explicit test database URL", () => {
  const error = refusal({});
  assert.match(error.message, /BFF_TEST_DATABASE_URL is not set/u);
  assert.match(error.message, /will not fall back/u);
});

test("refuses an inherited DATABASE_URL as a substitute", () => {
  // Um DATABASE_URL herdado do shell ou do .env não habilita o gate.
  refusal({ DATABASE_URL: validUrl });
});

test("refuses a database that is not marked as disposable", () => {
  const error = refusal({
    BFF_TEST_DATABASE_URL: "postgresql://user:pw@127.0.0.1:5432/avenly_bff",
  });
  assert.match(error.message, /not recognised as disposable/u);
});

test("refuses a non-loopback host", () => {
  const error = refusal({
    BFF_TEST_DATABASE_URL: "postgresql://user:pw@db.example.com:5432/bff_test",
  });
  assert.match(error.message, /not loopback/u);
});

test("refuses a non-postgres protocol", () => {
  refusal({ BFF_TEST_DATABASE_URL: "mysql://user:pw@127.0.0.1:3306/bff_test" });
});

test("accepts a disposable loopback database without leaking credentials", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  assert.equal(target.database, "avenly_bff_test");
  assert.equal(target.label, "127.0.0.1:55432/avenly_bff_test");
  assert.ok(!target.label.includes("pgtest"), "label must not carry credentials");
});

test("points the subprocess at the declared test database with synthetic secrets", () => {
  const steps = integrationSteps(
    resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl }),
  );
  assert.deepEqual(
    steps.map((step) => step.name),
    [
      "generate:bff-prisma-client",
      "migrate:bff-test-database",
      "test:bff-integration",
      "rehearse:goal003-link-migration",
      "provision:evolution-test-database",
      "test:evolution-go-ownership",
      "rehearse:goal004-transport-migration",
      "rehearse:goal005-contact-session-migration",
      "rehearse:goal006-customer-identity-migration",
      "rehearse:goal006-ai-migration",
      "rehearse:goal007-catalog-migration",
      "rehearse:goal008-agenda-migration",
      "rehearse:goal009-occupancy-migration",
      "rehearse:goal010-import-session-migration",
      "rehearse:goal011-ai-style-migration",
      "rehearse:goal012-knowledge-memory-migration",
      "rehearse:goal013-media-migration",
      "rehearse:goal019-activation-test-migration",
      "rehearse:goal021-reminder-migration",
      "rehearse:goal022-notification-center-migration",
      "rehearse:goal023-retention-migration",
      "rehearse:goal027-calendar-source-migration",
      "rehearse:goal028-release-migrations",
      "rehearse:goal028-restore",
      "generate:scheduling-prisma-client",
      "provision:scheduling-test-database",
      "test:scheduling-integration",
      "rehearse:goal029-timezone-reconciliation",
      "rehearse:goal074-human-takeover-migration",
      "generate:ai-orchestrator-prisma-client",
      "test:ai-orchestrator-transport-durability",
      "test:ai-orchestrator-content-purge",
      "test:evolution-go-webhook-outbox",
      "rehearse:goal030-mvp-journey",
      "rehearse:goal032-auto-reply",
      "rehearse:tenant-isolation",
      "rehearse:goal033-authenticated-ui",
    ],
  );
  for (const step of steps) {
    // Nunca depender do fallback embutido em apps/bff/prisma.config.ts.
    assert.equal(step.env.DATABASE_URL, validUrl);
    assert.equal(step.env.DIRECT_DATABASE_URL, validUrl);
    assert.equal(step.env.BFF_RUN_INTEGRATION_TESTS, "true");
    assert.ok(step.env.JWT_SECRET.startsWith("integration-only-"));
    // Chaves de cifra sintéticas: o gate exercita selagem e rotação sem
    // qualquer credencial real.
    assert.ok(step.env.WHATSAPP_CREDENTIAL_KEYS.includes("v1:"));
    assert.ok(step.env.CHANNEL_CREDENTIAL_KEYS.includes("v1:"));
  }
});

// O ensaio de propriedade do Evolution Go roda no mesmo servidor descartável,
// em banco próprio derivado do alvo já validado — sem variável nova e sem
// depender de banco pessoal.
test("derives the Evolution rehearsal database from the validated target", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  const derived = new URL(evolutionTargetUrl(target));

  assert.equal(derived.hostname, "127.0.0.1");
  assert.equal(derived.port, "55432");
  assert.equal(derived.pathname, "/avenly_bff_test_evolution");
  assert.ok(/(?:^|[_-])test(?:[_-]|$)/iu.test("avenly_bff_test_evolution"));

  const steps = integrationSteps(target);
  const evolutionSteps = steps.filter((step) =>
    step.name.includes("evolution"),
  );
  assert.equal(evolutionSteps.length, 3);
  for (const step of evolutionSteps) {
    assert.equal(step.env.EVOLUTION_TEST_DATABASE_URL, derived.toString());
  }
  assert.equal(
    steps.find((step) => step.name === "test:evolution-go-ownership").cwd,
    "apps/evolution-go",
  );
});

// R2-02: um checkout limpo não tem `apps/bff/src/generated/prisma`; sem gerar o
// client antes, a suíte falha na importação.
test("generates the Prisma client before migrating or testing", () => {
  const steps = integrationSteps(
    resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl }),
  );
  const generate = steps[0];
  assert.equal(generate.name, "generate:bff-prisma-client");
  assert.deepEqual(
    [generate.command, ...generate.args],
    ["npx", "prisma", "generate"],
  );
  const order = steps.map((step) => step.name);
  assert.ok(
    order.indexOf("generate:bff-prisma-client") <
      order.indexOf("migrate:bff-test-database"),
  );
  assert.ok(
    order.indexOf("migrate:bff-test-database") <
      order.indexOf("test:bff-integration"),
  );
});

// R2-01: parâmetros de query redirecionam o driver sem mudar a autoridade da
// URL. Estes casos são exatamente o bypass reportado no review002.
const REDIRECTING_QUERIES = [
  "host=outside.invalid&port=6432",
  "host=outside.invalid",
  "port=6432",
  "hostaddr=203.0.113.7",
  "dbname=another_test",
  "service=production",
  "servicefile=C:/synthetic/pg_service.conf",
  "passfile=C:/synthetic/pgpass",
  "options=-c%20search_path%3Dinjected",
];

for (const query of REDIRECTING_QUERIES) {
  test(`refuses a URL whose query can redirect the driver: ${query}`, () => {
    const error = refusal({ BFF_TEST_DATABASE_URL: `${validUrl}?${query}` });
    assert.match(error.message, /are not allowed in BFF_TEST_DATABASE_URL/u);
  });
}

test("the reported bypass really moves the driver, and is now refused", () => {
  const exploit = `${validUrl}?host=outside.invalid&port=6432`;

  // O driver do BFF (`pg`) obedece à query: sem o guard, o alvo anunciado e o
  // alvo real divergem. Nenhuma conexão é aberta aqui.
  const resolved = driverDestination(exploit);
  assert.equal(resolved.host, "outside.invalid");
  assert.equal(resolved.port, "6432");
  assert.equal(resolved.database, "avenly_bff_test");

  refusal({ BFF_TEST_DATABASE_URL: exploit });
});

test("the effective destination is compared against the validated one", () => {
  assert.throws(
    () =>
      assertDriverResolvesSameDestination(validUrl, {
        host: "127.0.0.1",
        port: "9999",
        database: "avenly_bff_test",
      }),
    IntegrationTargetError,
  );
  assert.doesNotThrow(() =>
    assertDriverResolvesSameDestination(validUrl, {
      host: "127.0.0.1",
      port: "55432",
      database: "avenly_bff_test",
    }),
  );
});

test("keeps accepting harmless connection options", () => {
  for (const query of [
    "sslmode=disable",
    "schema=public",
    "connect_timeout=5&application_name=gate",
    "connection_limit=1&pool_timeout=10",
  ]) {
    const target = resolveIntegrationTarget({
      BFF_TEST_DATABASE_URL: `${validUrl}?${query}`,
    });
    assert.equal(target.label, "127.0.0.1:55432/avenly_bff_test");
  }
});

test("the CLI exits non-zero and runs no step when the URL is missing", () => {
  const environment = { ...process.env };
  delete environment.BFF_TEST_DATABASE_URL;

  const outcome = spawnSync(
    process.execPath,
    [path.join(repositoryRoot, "scripts", "validate-integration.mjs")],
    { cwd: repositoryRoot, env: environment, encoding: "utf8" },
  );

  assert.equal(outcome.status, 2);
  assert.match(outcome.stderr, /validate:integration REFUSED/u);
  assert.doesNotMatch(
    outcome.stdout,
    /migrate:bff-test-database|test:bff-integration/u,
    "no step may run before the target is accepted",
  );
});

// O ensaio de transporte do Goal004 usa o mesmo servidor descartável, em banco
// próprio derivado do alvo validado: a suíte de persistência roda sobre o banco
// que o ensaio da migration deixou pronto.
test("derives the Goal004 transport rehearsal database from the validated target", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  const derived = new URL(aiTransportTargetUrl(target));

  assert.equal(derived.hostname, "127.0.0.1");
  assert.equal(derived.port, "55432");
  assert.equal(derived.pathname, "/avenly_bff_test_goal004");
  assert.ok(/(?:^|[_-])test(?:[_-]|$)/iu.test("avenly_bff_test_goal004"));

  const steps = integrationSteps(target);
  for (const step of steps) {
    assert.equal(step.env.AI_TEST_DATABASE_URL, derived.toString());
  }

  // A suíte de persistência precisa do banco já migrado pelo ensaio.
  const rehearsal = steps.findIndex(
    (step) => step.name === "rehearse:goal004-transport-migration",
  );
  const durability = steps.findIndex(
    (step) => step.name === "test:ai-orchestrator-transport-durability",
  );
  assert.ok(rehearsal >= 0 && durability > rehearsal);
});

// Goal006: a suíte de identidade do Scheduling roda em banco próprio derivado
// do mesmo alvo já validado — sem variável nova e sem banco pessoal. O banco é
// provisionado e migrado antes de a suíte rodar.
test("derives the Scheduling identity database from the validated target", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  const derived = new URL(schedulingTargetUrl(target));

  assert.equal(derived.hostname, "127.0.0.1");
  assert.equal(derived.port, "55432");
  assert.equal(derived.pathname, "/avenly_bff_test_scheduling");
  assert.ok(/(?:^|[_-])test(?:[_-]|$)/iu.test("avenly_bff_test_scheduling"));

  const steps = integrationSteps(target);
  for (const step of steps) {
    assert.equal(step.env.SCHEDULING_TEST_DATABASE_URL, derived.toString());
  }

  const provision = steps.findIndex(
    (step) => step.name === "provision:scheduling-test-database",
  );
  const suite = steps.findIndex(
    (step) => step.name === "test:scheduling-integration",
  );
  assert.ok(provision >= 0 && suite > provision);
});

// Goal012: o ensaio expande o banco de durabilidade da IA (Goal004) com a
// migração de conhecimento/memória antes de a suíte de persistência rodar.
test("runs the Goal012 knowledge/memory rehearsal before the AI durability suite", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  const steps = integrationSteps(target);

  const rehearsal = steps.findIndex(
    (step) => step.name === "rehearse:goal012-knowledge-memory-migration",
  );
  const durability = steps.findIndex(
    (step) => step.name === "test:ai-orchestrator-transport-durability",
  );
  assert.ok(rehearsal >= 0 && durability > rehearsal);
});

// Goal013: o ensaio expande o banco de durabilidade da IA (Goal004) com a
// migração de kinds de mídia/MessageAttachment/purga do base64 antes de a
// suíte de persistência rodar.
test("runs the Goal013 media rehearsal before the AI durability suite", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  const steps = integrationSteps(target);

  const rehearsal = steps.findIndex(
    (step) => step.name === "rehearse:goal013-media-migration",
  );
  const durability = steps.findIndex(
    (step) => step.name === "test:ai-orchestrator-transport-durability",
  );
  assert.ok(rehearsal >= 0 && durability > rehearsal);
});

// Goal019: o ensaio expande o banco de durabilidade da IA (Goal004) com a
// migração da execução do teste real antes de a suíte de persistência rodar —
// sem ele, a suíte não encontraria `ActivationTestRun`.
test("runs the Goal019 activation test rehearsal before the AI durability suite", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  const steps = integrationSteps(target);

  const rehearsal = steps.findIndex(
    (step) => step.name === "rehearse:goal019-activation-test-migration",
  );
  const durability = steps.findIndex(
    (step) => step.name === "test:ai-orchestrator-transport-durability",
  );
  assert.ok(rehearsal >= 0 && durability > rehearsal);
});

// Goal021: o ensaio da migration de lembretes roda em banco próprio, mas
// precisa estar antes da suíte de integração do Scheduling — é ele que prova,
// em banco de verdade, os invariantes de esquema que a suíte depois exercita
// por código.
test("runs the Goal021 reminder rehearsal before the Scheduling suite", () => {
  const target = resolveIntegrationTarget({ BFF_TEST_DATABASE_URL: validUrl });
  const steps = integrationSteps(target);

  const rehearsal = steps.findIndex(
    (step) => step.name === "rehearse:goal021-reminder-migration",
  );
  const suite = steps.findIndex(
    (step) => step.name === "test:scheduling-integration",
  );
  assert.ok(rehearsal >= 0 && suite > rehearsal);
});
