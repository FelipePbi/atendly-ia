#!/usr/bin/env node

// Ensaio da migration do Goal074 (WU-01) na IA: `HumanTakeover`, registro
// durável de cada passagem real de IA para humano.
//
// Banco descartavel proprio, derivado de BFF_TEST_DATABASE_URL, reconstruindo
// so o recorte de `ConversationSession` de que a migration depende. Nenhum
// banco de app real e tocado.
//
// O que o ensaio prova:
//   1. a migration e estritamente aditiva: a sessao legada que ja existia
//      continua byte a byte igual, e nenhuma coluna existente muda;
//   2. **nao ha backfill**: depois da migration, a sessao legada continua com
//      ZERO tomadas registradas — "nunca foi tomada por humano" e um estado
//      legitimo, nao "aconteceu mas nao foi contado";
//   3. `HumanTakeover.sessionId` exige uma `ConversationSession` real: a FK
//      recusa insercao para sessao inexistente, e apagar a sessao apaga a
//      tomada em cascata — o registro nunca sobrevive a sessao que descreve;
//   4. a mesma migration expande o banco de durabilidade da IA
//      (`AI_TEST_DATABASE_URL`, o `_goal004` deixado pelo ensaio do Goal004 e
//      expandido desde), sem o qual `SessionService.assumeHumanControl`
//      falha com "the table HumanTakeover does not exist" na suite de
//      persistencia — a falha que este ensaio existe para fechar.
//   5. ultimo ensaio antes da suite de persistencia, ele tambem leva o mesmo
//      banco ao rotulo `AVENLY` de `HumanControlSource` (Goal109). Sem isto
//      a suite grava `AVENLY` num enum que so conhece `ATENDLY` e falha com
//      "invalid input value for enum". O ensaio proprio daquele rename e a
//      prova 2 do Goal109, na propria suite de integracao da IA.
//
//   6. e o leva a coluna `ConversationSession.categoryOverride` (Goal115): a
//      decisao de categoria "so esta conversa". Sem isto a suite de
//      persistencia falha com "The column ConversationSession.categoryOverride
//      does not exist in the current database".
//
// Nenhuma credencial aparece na saida: so contagens e rotulos. Sondas
// (`probe-%`) nunca entram nas contagens de fixture.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { isMain } from "./lib/gate.mjs";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const require = createRequire(
  path.join(repositoryRoot, "apps", "bff", "package.json"),
);
const { Client } = require("pg");

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const DISPOSABLE_NAME = /(?:^|[_-])test(?:[_-]|$)/iu;

const MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20260929120000_goal074_human_takeover",
  "migration.sql",
);

const GOAL109_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261003120000_goal109_avenly_human_control_source",
  "migration.sql",
);

const GOAL115_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261004120000_goal115_session_category_override",
  "migration.sql",
);

const GOAL146_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261007120000_goal146_contact_last_scheduled_customer",
  "migration.sql",
);

const AI_REPLY_SPLIT_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261011120000_ai_reply_split_dispatch",
  "migration.sql",
);
const ACTIVITY_LOG_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261016120000_activity_log",
  "migration.sql",
);
const CONVERSATION_OWNER_READ_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261018120000_conversation_owner_read",
  "migration.sql",
);

const AI_SANDBOX_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261018150000_ai_sandbox_mode",
  "migration.sql",
);

const RETURN_INVITATION_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261018160000_return_invitation",
  "migration.sql",
);

const MESSAGE_PARTS_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261019120000_message_parts",
  "migration.sql",
);

const OWNER_QUESTION_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261227170000_owner_question",
  "migration.sql",
);

const PLATFORM_ADMIN_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261229120000_platform_admin",
  "migration.sql",
);

const TIME_BUTTONS_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20270101180000_time_buttons",
  "migration.sql",
);

const TENANT_ISOLATION_MIGRATION_SQL = path.join(
  repositoryRoot,
  "apps",
  "ai-orchestrator",
  "prisma",
  "migrations",
  "20261230120000_tenant_isolation",
  "migration.sql",
);

function refuse(message) {
  console.error(`goal074:human-takeover-migration-rehearsal REFUSED — ${message}`);
  process.exit(2);
}

export function rehearsalTarget(environment = process.env) {
  const raw = environment.BFF_TEST_DATABASE_URL?.trim();
  if (!raw) refuse("BFF_TEST_DATABASE_URL is not set.");

  let url;
  try {
    url = new URL(raw);
  } catch {
    refuse("BFF_TEST_DATABASE_URL is not a valid URL.");
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (!LOOPBACK_HOSTS.has(host)) refuse(`Host "${host}" is not loopback.`);

  const database = decodeURIComponent(url.pathname.replace(/^\//u, ""));
  if (!DISPOSABLE_NAME.test(database)) {
    refuse(`Database "${database}" is not recognised as disposable.`);
  }

  const name = `${database}_goal074`;
  const rehearsal = new URL(raw);
  rehearsal.pathname = `/${name}`;
  return {
    rehearsal,
    maintenance: new URL(raw),
    name,
    label: `${host}:${url.port || "5432"}/${name}`,
  };
}

// Schema da IA reduzido ao que `HumanTakeover` referencia: uma sessao de
// conversa. `ConversationSession_tenantId_id_key` e a chave que a FK do
// Goal074 usa.
const LEGACY_SCHEMA = `
CREATE TYPE "HumanControlSource" AS ENUM ('WHATSAPP', 'ATENDLY', 'BACKFILL');

CREATE TABLE "ConversationSession" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "humanHandling" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConversationSession_tenantId_id_key" UNIQUE ("tenantId", "id")
);
`;

// Sessao legada, ja em atendimento humano antes deste Goal existir — exemplo
// exato do dado que a migration NAO pode reescrever nem contar retroativamente.
const FIXTURE = `
INSERT INTO "ConversationSession" ("id", "tenantId", "conversationId", "humanHandling")
VALUES ('session-legacy', 'tenant-legacy', 'conversation-legacy', true);
`;

function assert(condition, message) {
  if (!condition) {
    console.error(`goal074:human-takeover-migration-rehearsal FAILED — ${message}`);
    process.exitCode = 1;
    return false;
  }
  return true;
}

async function applyMigrationFile(client, filePath) {
  await client.query("BEGIN");
  try {
    await client.query(readFileSync(filePath, "utf8"));
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    return error;
  }
}

async function recreateDatabase(target) {
  const maintenance = new Client({ connectionString: target.maintenance.href });
  await maintenance.connect();
  try {
    await maintenance.query(`DROP DATABASE IF EXISTS "${target.name}"`);
    await maintenance.query(`CREATE DATABASE "${target.name}"`);
  } finally {
    await maintenance.end();
  }
}

async function sessionFingerprint(client) {
  const rows = await client.query(`
    SELECT "id", "tenantId", "conversationId", "humanHandling", "createdAt"::text AS "createdAt", "updatedAt"::text AS "updatedAt"
    FROM "ConversationSession" WHERE "id" NOT LIKE 'probe-%' ORDER BY "id"
  `);
  return rows.rows.map(
    (row) =>
      `${row.id}/${row.tenantId}/${row.conversationId}/${row.humanHandling}/${row.createdAt}/${row.updatedAt}`,
  );
}

async function takeoverCount(client) {
  const result = await client.query(
    `SELECT COUNT(*)::int AS total FROM "HumanTakeover" WHERE "id" NOT LIKE 'probe-%'`,
  );
  return result.rows[0].total;
}

async function rehearse(target) {
  console.log(`goal074:human-takeover-migration-rehearsal target: ${target.label}`);
  await recreateDatabase(target);

  const client = new Client({ connectionString: target.rehearsal.href });
  await client.connect();
  try {
    await client.query(LEGACY_SCHEMA);
    await client.query(FIXTURE);

    const fingerprintBefore = await sessionFingerprint(client);
    assert(
      fingerprintBefore.length === 1,
      `the fixture must contain one ConversationSession row, found ${fingerprintBefore.length}`,
    );

    // Aditividade — aplica a migration real, a mesma que roda em producao.
    const applied = await applyMigrationFile(client, MIGRATION_SQL);
    assert(applied === true, `the migration must apply cleanly: ${applied}`);

    assert(
      JSON.stringify(await sessionFingerprint(client)) ===
        JSON.stringify(fingerprintBefore),
      "the migration must not touch a single pre-existing ConversationSession column",
    );

    const tableExists = await client.query(
      `SELECT to_regclass('"HumanTakeover"') AS present`,
    );
    assert(
      tableExists.rows[0].present !== null,
      "the migration must create the HumanTakeover table",
    );

    // Sem backfill: a sessao legada, ja em atendimento humano, continua sem
    // nenhuma tomada registrada.
    assert(
      (await takeoverCount(client)) === 0,
      "the migration must not fabricate a HumanTakeover row for a pre-existing session",
    );

    // FK: sessao inexistente e recusada.
    await client.query("BEGIN");
    let missingSessionRejected = false;
    try {
      await client.query(`
        INSERT INTO "HumanTakeover" ("id", "tenantId", "sessionId", "conversationId", "source")
        VALUES ('probe-takeover-orphan', 'tenant-legacy', 'session-missing', 'conversation-legacy', 'WHATSAPP')
      `);
    } catch (error) {
      missingSessionRejected = error.code === "23503";
    } finally {
      await client.query("ROLLBACK");
    }
    assert(
      missingSessionRejected,
      "a HumanTakeover for a session that does not exist must be rejected by the foreign key",
    );

    // Cascata: apagar a sessao apaga a tomada junto — o registro nunca
    // sobrevive a sessao que descreve.
    await client.query("BEGIN");
    await client.query(`
      INSERT INTO "ConversationSession" ("id", "tenantId", "conversationId")
      VALUES ('probe-session-cascade', 'tenant-legacy', 'conversation-legacy')
    `);
    await client.query(`
      INSERT INTO "HumanTakeover" ("id", "tenantId", "sessionId", "conversationId", "source")
      VALUES ('probe-takeover-cascade', 'tenant-legacy', 'probe-session-cascade', 'conversation-legacy', 'ATENDLY')
    `);
    await client.query(`DELETE FROM "ConversationSession" WHERE "id" = 'probe-session-cascade'`);
    const afterCascade = await client.query(
      `SELECT COUNT(*)::int AS total FROM "HumanTakeover" WHERE "id" = 'probe-takeover-cascade'`,
    );
    assert(
      afterCascade.rows[0].total === 0,
      "deleting a ConversationSession must cascade-delete its HumanTakeover rows",
    );
    await client.query("ROLLBACK");

    assert(
      (await takeoverCount(client)) === 0,
      "probing the new table must leave no HumanTakeover row behind",
    );
  } finally {
    await client.end();
  }
}

/**
 * Expande o banco de durabilidade da IA (`AI_TEST_DATABASE_URL`, o `_goal004`
 * deixado pelo ensaio do Goal004 e expandido desde) com a migration deste
 * Goal. Sem este passo `SessionService.assumeHumanControl` falha na suite de
 * persistencia com "the table HumanTakeover does not exist" — a falha
 * diagnosticada nesta rodada de `validate:integration`.
 */
async function prepareAiDurabilityTarget(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the Goal074 schema expansion",
    );
    return;
  }
  try {
    const sessionTable = await client.query(
      `SELECT to_regclass('"ConversationSession"') AS present`,
    );
    if (!sessionTable.rows[0].present) {
      console.log(
        "durability target has no ConversationSession table yet — skipping the Goal074 schema expansion",
      );
      return;
    }
    const alreadyExpanded = await client.query(
      `SELECT to_regclass('"HumanTakeover"') AS present`,
    );
    if (alreadyExpanded.rows[0].present) {
      console.log("durability target already expanded — nothing to apply");
      return;
    }
    const applied = await applyMigrationFile(client, MIGRATION_SQL);
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target expansion failed applying ${MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target expanded with the Goal074 HumanTakeover migration: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA ao rotulo `AVENLY` (Goal109). A migration
 * daquele Goal so renomeia enquanto `ATENDLY` existe, entao reaplicar sobre
 * banco ja alinhado nao muda nada.
 */
async function alignAiDurabilityTargetWithGoal109(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the Goal109 enum rename",
    );
    return;
  }
  try {
    const enumType = await client.query(
      `SELECT to_regtype('"HumanControlSource"') AS present`,
    );
    if (!enumType.rows[0].present) {
      console.log(
        "durability target has no HumanControlSource type yet — skipping the Goal109 enum rename",
      );
      return;
    }
    const applied = await applyMigrationFile(client, GOAL109_MIGRATION_SQL);
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target rename failed applying ${GOAL109_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the Goal109 HumanControlSource rename: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA a coluna `categoryOverride` da sessao
 * (Goal115). A migration usa `ADD COLUMN IF NOT EXISTS`, entao reaplicar sobre
 * banco ja alinhado nao muda nada.
 */
async function alignAiDurabilityTargetWithGoal115(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the Goal115 column",
    );
    return;
  }
  try {
    const sessionTable = await client.query(
      `SELECT to_regclass('"ConversationSession"') AS present`,
    );
    if (!sessionTable.rows[0].present) {
      console.log(
        "durability target has no ConversationSession table yet — skipping the Goal115 column",
      );
      return;
    }
    const applied = await applyMigrationFile(client, GOAL115_MIGRATION_SQL);
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target column failed applying ${GOAL115_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the Goal115 ConversationSession.categoryOverride column: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA as colunas `lastScheduledCustomerId` e
 * `lastScheduledAt` do contato (Goal146). A `SessionService` le e escreve o
 * contato sem `select`, entao a coluna precisa existir em todo banco que a
 * suite usa. O DDL usa `ADD COLUMN IF NOT EXISTS` e o backfill so toca linhas
 * ainda nulas, entao reaplicar sobre banco ja alinhado nao muda nada.
 */
async function alignAiDurabilityTargetWithGoal146(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the Goal146 columns",
    );
    return;
  }
  try {
    const contactTable = await client.query(
      `SELECT to_regclass('"Contact"') AS present`,
    );
    if (!contactTable.rows[0].present) {
      console.log(
        "durability target has no Contact table yet — skipping the Goal146 columns",
      );
      return;
    }
    const applied = await applyMigrationFile(client, GOAL146_MIGRATION_SQL);
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target columns failed applying ${GOAL146_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the Goal146 Contact.lastScheduledCustomerId columns: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA a coluna `Message.deliveryPartsSent` (a
 * resposta da IA em varias partes, 2026-10-11). O `OutboxStore` le e grava a
 * mensagem com essa coluna, entao ela precisa existir em todo banco que a
 * suite usa. O DDL usa `ADD COLUMN IF NOT EXISTS`, entao reaplicar sobre banco
 * ja alinhado nao muda nada.
 */
async function alignAiDurabilityTargetWithAiReplySplit(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the AI reply split column",
    );
    return;
  }
  try {
    const messageTable = await client.query(
      `SELECT to_regclass('"Message"') AS present`,
    );
    if (!messageTable.rows[0].present) {
      console.log(
        "durability target has no Message table yet — skipping the AI reply split column",
      );
      return;
    }
    const applied = await applyMigrationFile(
      client,
      AI_REPLY_SPLIT_MIGRATION_SQL,
    );
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target columns failed applying ${AI_REPLY_SPLIT_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the AI reply split Message.deliveryPartsSent column: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA a tabela `ActivityLog` (registro de
 * atividade do negocio, D-176). A suite de integracao limpa e grava nessa
 * tabela. A migracao cria tabela, funcao e trigger sem `IF NOT EXISTS`, entao
 * banco que ja tem a tabela fica como esta.
 */
async function alignAiDurabilityTargetWithActivityLog(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the ActivityLog table",
    );
    return;
  }
  try {
    const activityTable = await client.query(
      `SELECT to_regclass('"ActivityLog"') AS present`,
    );
    if (activityTable.rows[0].present) {
      console.log(
        `durability target already has the ActivityLog table: ${database}_goal004`,
      );
      return;
    }
    const applied = await applyMigrationFile(
      client,
      ACTIVITY_LOG_MIGRATION_SQL,
    );
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target table failed applying ${ACTIVITY_LOG_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the ActivityLog table: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA a coluna `ownerReadAt` da conversa
 * (conversas nao lidas, D-195). O Prisma le a conversa sem `select`, entao a
 * coluna precisa existir em todo banco que a suite usa. O DDL usa
 * `ADD COLUMN IF NOT EXISTS` e o backfill so toca linha ainda nula, entao
 * reaplicar sobre banco ja alinhado nao muda nada.
 */
async function alignAiDurabilityTargetWithConversationOwnerRead(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the Conversation.ownerReadAt column",
    );
    return;
  }
  try {
    const conversationTable = await client.query(
      `SELECT to_regclass('"Conversation"') AS present`,
    );
    if (!conversationTable.rows[0].present) {
      console.log(
        "durability target has no Conversation table yet — skipping the Conversation.ownerReadAt column",
      );
      return;
    }
    const applied = await applyMigrationFile(
      client,
      CONVERSATION_OWNER_READ_MIGRATION_SQL,
    );
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target column failed applying ${CONVERSATION_OWNER_READ_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the Conversation.ownerReadAt column: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA as colunas do modo sandbox em
 * `AiTenantConfig` (D-199). O envio le o estado do sandbox a cada saida e,
 * sem as colunas, fecha na falha: a suite de persistencia veria saidas
 * `FAILED` em vez de `SENT`. O DDL usa `ADD COLUMN IF NOT EXISTS`, entao
 * reaplicar sobre banco ja alinhado nao muda nada.
 */
async function alignAiDurabilityTargetWithAiSandbox(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the AiTenantConfig sandbox columns",
    );
    return;
  }
  try {
    const configTable = await client.query(
      `SELECT to_regclass('"AiTenantConfig"') AS present`,
    );
    if (!configTable.rows[0].present) {
      console.log(
        "durability target has no AiTenantConfig table yet — skipping the sandbox columns",
      );
      return;
    }
    const applied = await applyMigrationFile(client, AI_SANDBOX_MIGRATION_SQL);
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target columns failed applying ${AI_SANDBOX_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the AiTenantConfig sandbox columns: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA a tabela `ReturnInvitation` (retorno de
 * clientes, D-206). O turno da IA le o convite recente da conversa antes de
 * montar o prompt; sem a tabela a leitura falha (e o turno segue sem a
 * secao), mas a suite de persistencia precisa ver o mesmo esquema da
 * producao. O DDL usa `IF NOT EXISTS`, entao reaplicar nao muda nada.
 */
async function alignAiDurabilityTargetWithReturnInvitation(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the ReturnInvitation table",
    );
    return;
  }
  try {
    const invitationTable = await client.query(
      `SELECT to_regclass('"ReturnInvitation"') AS present`,
    );
    if (invitationTable.rows[0].present) {
      console.log(
        `durability target already has the ReturnInvitation table: ${database}_goal004`,
      );
      return;
    }
    const applied = await applyMigrationFile(
      client,
      RETURN_INVITATION_MIGRATION_SQL,
    );
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target table failed applying ${RETURN_INVITATION_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the ReturnInvitation table: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Leva o banco de durabilidade da IA as colunas das mensagens em partes
 * (D-208): `AiTenantConfig.messageDelivery` e `Message.bodyParts`. O turno
 * da IA le o modo de envio e grava as partes da resposta; sem as colunas a
 * suite de persistencia nao veria o esquema da producao. O DDL e idempotente
 * (tipo criado so se faltar, `IF NOT EXISTS` em cada coluna).
 */
async function alignAiDurabilityTargetWithMessageParts(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the message parts columns",
    );
    return;
  }
  try {
    const configTable = await client.query(
      `SELECT to_regclass('"AiTenantConfig"') AS present`,
    );
    if (!configTable.rows[0].present) {
      console.log(
        "durability target has no AiTenantConfig table yet — skipping the message parts columns",
      );
      return;
    }
    const applied = await applyMigrationFile(
      client,
      MESSAGE_PARTS_MIGRATION_SQL,
    );
    if (applied !== true) {
      console.error(
        `goal074:human-takeover-migration-rehearsal FAILED — durability target columns failed applying ${MESSAGE_PARTS_MIGRATION_SQL}: ${applied}`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `durability target aligned with the message parts columns: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

// Pergunta à profissional (D-237): a purga de conta lê esta tabela no mesmo banco.
async function alignAiDurabilityTargetWithOwnerQuestion(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the owner question table",
    );
    return;
  }
  try {
    const configTable = await client.query(
      `SELECT to_regclass('"AiTenantConfig"') AS present`,
    );
    if (!configTable.rows[0].present) {
      console.log(
        "durability target has no AiTenantConfig table yet — skipping the owner question table",
      );
      return;
    }
    for (const file of [
      OWNER_QUESTION_MIGRATION_SQL,
      PLATFORM_ADMIN_MIGRATION_SQL,
      // Colunas dos horarios em botoes (D-284): toda leitura de `Message` as pede.
      TIME_BUTTONS_MIGRATION_SQL,
    ]) {
      const applied = await applyMigrationFile(client, file);
      if (applied !== true) {
        console.error(
          `goal074:human-takeover-migration-rehearsal FAILED — durability target table failed applying ${file}: ${applied}`,
        );
        process.exitCode = 1;
        return;
      }
    }
    console.log(
      `durability target aligned with the owner question, platform admin and time buttons changes: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

/**
 * Isolamento por negocio (D-246): o banco de durabilidade nao tem todas as
 * tabelas da IA, entao a migracao entra tabela a tabela, na que existir. A
 * suite roda como superusuario, que ignora RLS: isto confere que o SQL aplica,
 * e quem prova a recusa e `tenant-isolation-rehearsal`.
 */
async function alignAiDurabilityTargetWithTenantIsolation(target) {
  const database = decodeURIComponent(
    target.maintenance.pathname.replace(/^\//u, ""),
  );
  const durability = new URL(target.maintenance.href);
  durability.pathname = `/${database}_goal004`;

  const client = new Client({ connectionString: durability.href });
  try {
    await client.connect();
  } catch {
    console.log(
      "durability target not provisioned yet — skipping the tenant isolation policies",
    );
    return;
  }
  try {
    const blocks = readFileSync(TENANT_ISOLATION_MIGRATION_SQL, "utf8")
      .split(/(?=^ALTER TABLE "\w+" ENABLE ROW LEVEL SECURITY;)/mu)
      .slice(1);
    let applied = 0;
    for (const block of blocks) {
      const table = /^ALTER TABLE "(\w+)"/u.exec(block)[1];
      const { rows } = await client.query(
        `SELECT to_regclass($1) IS NOT NULL AS present,
                EXISTS (SELECT 1 FROM pg_policies WHERE tablename = $2) AS protected`,
        [`"${table}"`, table],
      );
      if (!rows[0].present || rows[0].protected) continue;
      await client.query(block);
      applied += 1;
    }
    console.log(
      `durability target aligned with the tenant isolation policies on ${applied} tables: ${database}_goal004`,
    );
  } finally {
    await client.end();
  }
}

export async function main() {
  const target = rehearsalTarget(process.env);

  await rehearse(target);
  await prepareAiDurabilityTarget(target);
  await alignAiDurabilityTargetWithGoal109(target);
  await alignAiDurabilityTargetWithGoal115(target);
  await alignAiDurabilityTargetWithGoal146(target);
  await alignAiDurabilityTargetWithAiReplySplit(target);
  await alignAiDurabilityTargetWithActivityLog(target);
  await alignAiDurabilityTargetWithConversationOwnerRead(target);
  await alignAiDurabilityTargetWithAiSandbox(target);
  await alignAiDurabilityTargetWithReturnInvitation(target);
  await alignAiDurabilityTargetWithMessageParts(target);
  await alignAiDurabilityTargetWithOwnerQuestion(target);
  await alignAiDurabilityTargetWithTenantIsolation(target);

  if (process.exitCode) {
    console.error(
      "goal074:human-takeover-migration-rehearsal FAILED — see the assertions above.",
    );
  } else {
    console.log(
      "goal074:human-takeover-migration-rehearsal PASSED — HumanTakeover is additive and backfill-free (a pre-existing " +
        "session stays with zero recorded takeovers), the foreign key rejects an orphan sessionId, deleting a session " +
        "cascade-deletes its takeovers, and the AI durability target is expanded for the persistence suite.",
    );
  }
}

if (isMain(import.meta.url)) await main();
