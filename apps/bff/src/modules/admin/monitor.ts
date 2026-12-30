import { statfs } from "node:fs/promises";
import os from "node:os";

import {
  ADMIN_CONDITIONS,
  type AdminConditionKey,
  type AdminServiceKey,
} from "@avenly-ia/public-api-contract";

import { isEmailConfigured, sendEmail } from "../../clients/email.js";
import { env } from "../../config/env.js";
import { adminEmails } from "../../lib/admin-emails.js";
import {
  forgetExpiredAttempts,
  recentlyBlockedAccounts,
} from "../../lib/auth-throttle.js";
import { ALL_TENANTS, withDbScope } from "../../lib/db-scope.js";
import { toErrorMessage } from "../../lib/errors.js";
import { getPrisma } from "../../lib/prisma.js";
import { aiBalance } from "./balance.js";
import {
  type AiHealth,
  PlatformSources,
  type PlatformWhatsapp,
  type SchedulingHealth,
} from "./sources.js";

export interface ServiceProbe {
  service: AdminServiceKey;
  status: "UP" | "DOWN" | "UNKNOWN";
  latencyMs: number | null;
  detail: string | null;
}

export interface PlatformSnapshot {
  checkedAt: Date;
  probes: ServiceProbe[];
  bffDatabase: {
    latencyMs: number;
    sizeBytes: number;
    connections: number;
  } | null;
  ai: AiHealth | null;
  scheduling: SchedulingHealth | null;
  whatsapp: PlatformWhatsapp | null;
  host: {
    loadAverage: number;
    cpus: number;
    memoryTotalBytes: number;
    memoryFreeBytes: number;
    diskTotalBytes: number | null;
    diskFreeBytes: number | null;
  };
  lowBalance: string | null;
  /** Contas com login bloqueado por tentativas na última hora. */
  blockedAccounts: number;
}

export interface Condition {
  key: AdminConditionKey;
  detail: string | null;
}

interface MonitorLogger {
  warn(payload: Record<string, unknown>, message: string): void;
}

const SNAPSHOT_TTL_MS = 15_000;
/** Uma falha só pode ser um reinício; a segunda seguida abre o problema. */
const FAILURES_TO_OPEN = 2;
const DISK_FREE_ALERT = 0.1;
/** Uma pessoa que esqueceu a senha não é ataque; várias na mesma hora, sim. */
const BLOCKED_ACCOUNTS_ALERT = 3;
/** Sem conversa, ninguém provaria que a OpenAI voltou: o vigia testa. */
const AI_RECHECK_MS = 10 * 60_000;

/**
 * Vigia da plataforma (D-245): a cada minuto confere os serviços, soma o
 * resultado na hora corrente e abre ou fecha problemas, avisando por e-mail nas
 * duas pontas. A tela lê a mesma fotografia, com ou sem o laço ligado.
 */
export class PlatformMonitor {
  private timer: NodeJS.Timeout | null = null;
  private cycle: Promise<void> | null = null;
  private cached: PlatformSnapshot | null = null;
  private inFlight: Promise<PlatformSnapshot> | null = null;
  private readonly streaks = new Map<AdminConditionKey, number>();
  private lastAiCheckAt = 0;

  constructor(
    private readonly logger: MonitorLogger,
    readonly sources = new PlatformSources(),
  ) {}

  start(): void {
    if (this.timer) return;
    const tick = () => {
      this.cycle ??= withDbScope(ALL_TENANTS, () => this.run())
        .catch((error: unknown) =>
          this.logger.warn(
            { err: toErrorMessage(error) },
            "Platform monitor cycle failed",
          ),
        )
        .finally(() => {
          this.cycle = null;
        });
    };
    tick();
    this.timer = setInterval(tick, env.ADMIN_MONITOR_INTERVAL_SECONDS * 1_000);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.cycle;
  }

  async snapshot(options: { fresh?: boolean } = {}): Promise<PlatformSnapshot> {
    if (
      !options.fresh &&
      this.cached &&
      Date.now() - this.cached.checkedAt.getTime() < SNAPSHOT_TTL_MS
    ) {
      return this.cached;
    }
    this.inFlight ??= this.probe().finally(() => {
      this.inFlight = null;
    });
    this.cached = await this.inFlight;
    return this.cached;
  }

  /** Uma passada completa do vigia. */
  async run(): Promise<void> {
    const snapshot = await this.snapshot({ fresh: true });
    await this.record(snapshot);
    await this.settle(conditionsOf(snapshot));
    await forgetExpiredAttempts();
    const aiState = snapshot.ai?.ai.state;
    if (
      (aiState === "NO_CREDIT" || aiState === "FAILING") &&
      Date.now() - this.lastAiCheckAt >= AI_RECHECK_MS
    ) {
      this.lastAiCheckAt = Date.now();
      await this.sources.aiCheck().catch(() => undefined);
    }
  }

  private async probe(): Promise<PlatformSnapshot> {
    const [database, ai, scheduling, evolution, whatsapp, disk] =
      await Promise.all([
        timed(bffDatabase),
        timed(() => this.sources.aiHealth()),
        timed(() => this.sources.schedulingHealth()),
        timed(() => this.sources.evolutionHealth()),
        timed(() => this.sources.platformWhatsapp()),
        statfs("/").catch(() => null),
      ]);
    const aiHealth = ai.value;
    return {
      checkedAt: new Date(),
      probes: [
        probeOf("bff", database),
        probeOf("ai-orchestrator", ai),
        probeOf("scheduling-service", scheduling),
        probeOf("evolution-go", evolution),
        {
          service: "platform-whatsapp",
          status: whatsappStatus(whatsapp.value),
          latencyMs: null,
          detail: whatsapp.value?.state ?? null,
        },
        {
          service: "openai",
          status: openAiStatus(aiHealth),
          latencyMs: null,
          detail:
            aiHealth && aiHealth.ai.state !== "OK"
              ? aiHealth.ai.lastErrorCode
              : null,
        },
      ],
      bffDatabase: database.value,
      ai: aiHealth,
      scheduling: scheduling.value,
      whatsapp: whatsapp.value,
      host: {
        loadAverage: os.loadavg()[0] ?? 0,
        cpus: os.availableParallelism(),
        memoryTotalBytes: os.totalmem(),
        memoryFreeBytes: os.freemem(),
        diskTotalBytes: disk ? disk.blocks * disk.bsize : null,
        diskFreeBytes: disk ? disk.bavail * disk.bsize : null,
      },
      lowBalance: await this.lowBalance(),
      blockedAccounts: await recentlyBlockedAccounts().catch(() => 0),
    };
  }

  private async lowBalance(): Promise<string | null> {
    const balance = await aiBalance(this.sources).catch(() => null);
    if (!balance?.low || balance.estimatedUsd === null) return null;
    return `Restam cerca de US$ ${balance.estimatedUsd.toFixed(2).replace(".", ",")}.`;
  }

  private async record(snapshot: PlatformSnapshot): Promise<void> {
    const hour = new Date(snapshot.checkedAt);
    hour.setUTCMinutes(0, 0, 0);
    for (const probe of snapshot.probes) {
      if (probe.status === "UNKNOWN") continue;
      const failed = probe.status === "DOWN" ? 1 : 0;
      const latency = probe.latencyMs ?? 0;
      await getPrisma().$executeRaw`
        INSERT INTO "ServiceHealthHour" AS h
          ("service", "hour", "checks", "failures", "latencyTotalMs", "latencyMaxMs")
        VALUES (${probe.service}, ${hour}, 1, ${failed}, ${latency}, ${latency})
        ON CONFLICT ("service", "hour") DO UPDATE SET
          "checks" = h."checks" + 1,
          "failures" = h."failures" + EXCLUDED."failures",
          "latencyTotalMs" = h."latencyTotalMs" + EXCLUDED."latencyTotalMs",
          "latencyMaxMs" = GREATEST(h."latencyMaxMs", EXCLUDED."latencyMaxMs")`;
    }
  }

  private async settle(conditions: Condition[]): Promise<void> {
    const prisma = getPrisma();
    const current = new Map(conditions.map((item) => [item.key, item]));
    for (const key of this.streaks.keys()) {
      if (!current.has(key)) this.streaks.delete(key);
    }
    const open = await prisma.platformIncident.findMany({
      where: { closedAt: null },
    });
    const openKeys = new Set(open.map((incident) => incident.key));

    for (const { key, detail } of conditions) {
      const streak = (this.streaks.get(key) ?? 0) + 1;
      this.streaks.set(key, streak);
      if (openKeys.has(key) || streak < FAILURES_TO_OPEN) continue;
      const incident = await prisma.platformIncident.create({
        data: { key, detail },
      });
      await this.notify(incident.id, key, detail, "opened");
    }
    for (const incident of open) {
      if (current.has(incident.key as AdminConditionKey)) continue;
      await prisma.platformIncident.update({
        where: { id: incident.id },
        data: { closedAt: new Date() },
      });
      await this.notify(incident.id, incident.key, null, "closed");
    }
  }

  private async notify(
    incidentId: string,
    key: string,
    detail: string | null,
    moment: "opened" | "closed",
  ): Promise<void> {
    const condition = ADMIN_CONDITIONS[key as AdminConditionKey];
    this.logger.warn(
      { alert: key, moment, detail },
      "Platform condition changed",
    );
    const to = adminEmails();
    if (
      !condition ||
      !env.ADMIN_ALERT_EMAILS_ENABLED ||
      !isEmailConfigured() ||
      to.length === 0
    ) {
      return;
    }
    try {
      await sendEmail({
        ...incidentEmail(condition, detail, moment),
        to,
        idempotencyKey: `platform-incident/${incidentId}/${moment}`,
      });
    } catch (error) {
      this.logger.warn(
        { alert: key, err: toErrorMessage(error) },
        "Platform alert email failed",
      );
    }
  }
}

export function incidentEmail(
  condition: { title: string; advice: string },
  detail: string | null,
  moment: "opened" | "closed",
): { subject: string; html: string; text: string } {
  const closed = moment === "closed";
  const subject = `${closed ? "Resolvido" : "Atenção"}: ${condition.title}`;
  const lines = closed
    ? ["Este problema terminou:", condition.title]
    : [condition.title, ...(detail ? [detail] : []), condition.advice];
  const url = `${env.ADMIN_ORIGIN.replace(/\/$/u, "")}/saude`;
  return {
    subject,
    text: [...lines, "", `Ver a saúde da plataforma: ${url}`].join("\n"),
    html: `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#f7f4ef;font-family:Arial,Helvetica,sans-serif;color:#221e1a">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px">
${lines.map((line) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5">${line}</p>`).join("\n")}
<p style="margin:8px 0 0"><a href="${url}" style="display:inline-block;padding:14px 24px;border-radius:999px;background:#0f5f63;color:#ffffff;font-weight:bold;text-decoration:none">Ver a saúde da plataforma</a></p>
</div>
</body>
</html>`,
  };
}

/** O que está errado agora, numa lista só para o vigia e para a tela. */
export function conditionsOf(snapshot: PlatformSnapshot): Condition[] {
  const conditions: Condition[] = [];
  const add = (key: AdminConditionKey, detail: string | null = null) =>
    conditions.push({ key, detail });

  for (const probe of snapshot.probes) {
    if (probe.status !== "DOWN") continue;
    if (probe.service === "openai") {
      add(
        snapshot.ai?.ai.state === "NO_CREDIT"
          ? "openai-credit"
          : "openai-failing",
      );
    } else {
      add(
        `service:${probe.service}`,
        probe.detail === "WRONG_NUMBER" ? "Conectou um número diferente." : null,
      );
    }
  }
  if (snapshot.blockedAccounts >= BLOCKED_ACCOUNTS_ALERT) {
    add(
      "login-attack",
      counted(snapshot.blockedAccounts, "conta bloqueada", "contas bloqueadas"),
    );
  }
  if (snapshot.lowBalance) add("openai-low-balance", snapshot.lowBalance);
  const stuck = snapshot.ai?.inbox.stuck ?? 0;
  if (stuck > 0) add("inbox-stuck", counted(stuck, "mensagem", "mensagens"));
  const late = snapshot.scheduling?.reminders.late ?? 0;
  if (late > 0) add("reminders-late", counted(late, "lembrete", "lembretes"));
  const { diskFreeBytes, diskTotalBytes } = snapshot.host;
  if (
    diskFreeBytes !== null &&
    diskTotalBytes &&
    diskFreeBytes / diskTotalBytes < DISK_FREE_ALERT
  ) {
    add(
      "disk-full",
      `${Math.round((diskFreeBytes / diskTotalBytes) * 100)}% livre.`,
    );
  }
  return conditions;
}

function counted(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}.`;
}

function whatsappStatus(status: PlatformWhatsapp | null) {
  switch (status?.state) {
    case "CONNECTED":
      return "UP";
    case "DISCONNECTED":
    case "WRONG_NUMBER":
      return "DOWN";
    default:
      return "UNKNOWN";
  }
}

function openAiStatus(health: AiHealth | null) {
  switch (health?.ai.state) {
    case "OK":
      return "UP";
    case "NO_CREDIT":
    case "FAILING":
      return "DOWN";
    default:
      return "UNKNOWN";
  }
}

interface Timed<T> {
  ok: boolean;
  value: T | null;
  latencyMs: number;
}

async function timed<T>(run: () => Promise<T>): Promise<Timed<T>> {
  const startedAt = Date.now();
  try {
    const value = await run();
    return { ok: true, value, latencyMs: Date.now() - startedAt };
  } catch {
    return { ok: false, value: null, latencyMs: Date.now() - startedAt };
  }
}

function probeOf(service: AdminServiceKey, result: Timed<unknown>): ServiceProbe {
  return {
    service,
    status: result.ok ? "UP" : "DOWN",
    latencyMs: result.latencyMs,
    detail: null,
  };
}

async function bffDatabase() {
  const startedAt = Date.now();
  const [row] = await getPrisma().$queryRaw<
    Array<{ sizeBytes: number; connections: number }>
  >`
    SELECT pg_database_size(current_database())::float8 AS "sizeBytes",
      (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS "connections"`;
  return {
    latencyMs: Date.now() - startedAt,
    sizeBytes: row?.sizeBytes ?? 0,
    connections: row?.connections ?? 0,
  };
}
