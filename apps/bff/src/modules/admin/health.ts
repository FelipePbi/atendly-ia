import type { AdminHealth } from "@avenly-ia/public-api-contract";

import { isEmailConfigured } from "../../clients/email.js";
import { env } from "../../config/env.js";
import { getPrisma } from "../../lib/prisma.js";
import type { PlatformMonitor } from "./monitor.js";
import {
  bucketKey,
  type Period,
  periodBuckets,
  periodDto,
} from "./period.js";

export async function healthReport(
  monitor: PlatformMonitor,
  period: Period,
): Promise<AdminHealth> {
  const [snapshot, hours, incidents] = await Promise.all([
    monitor.snapshot(),
    getPrisma().serviceHealthHour.findMany({
      where: { hour: { gte: period.from, lt: period.to } },
    }),
    getPrisma().platformIncident.findMany({
      where: {
        openedAt: { lt: period.to },
        OR: [{ closedAt: null }, { closedAt: { gte: period.from } }],
      },
      orderBy: { openedAt: "desc" },
      take: 100,
    }),
  ]);
  const buckets = periodBuckets(period);
  const memory = process.memoryUsage();
  const { ai, scheduling } = snapshot;

  return {
    period: periodDto(period),
    checkedAt: snapshot.checkedAt.toISOString(),
    monitorEnabled: env.ADMIN_MONITOR_ENABLED,
    alertEmails: env.ADMIN_ALERT_EMAILS_ENABLED && isEmailConfigured(),
    services: snapshot.probes.map((probe) => {
      const mine = hours.filter((row) => row.service === probe.service);
      const history = buckets.map((bucket) => ({
        bucket,
        ...sumHours(
          mine.filter((row) => bucketKey(row.hour, period.bucket) === bucket),
        ),
      }));
      const total = sumHours(mine);
      return {
        ...probe,
        process:
          probe.service === "bff"
            ? {
                uptimeSeconds: Math.round(process.uptime()),
                memoryBytes: memory.rss,
                nodeVersion: process.version,
                startedAt: new Date(
                  Date.now() - process.uptime() * 1_000,
                ).toISOString(),
              }
            : probe.service === "ai-orchestrator"
              ? (ai?.process ?? null)
              : probe.service === "scheduling-service"
                ? (scheduling?.process ?? null)
                : null,
        database:
          probe.service === "bff"
            ? snapshot.bffDatabase
            : probe.service === "ai-orchestrator"
              ? (ai?.database ?? null)
              : probe.service === "scheduling-service"
                ? (scheduling?.database ?? null)
                : null,
        uptime: total.checks > 0 ? 1 - total.failures / total.checks : null,
        averageLatencyMs:
          probe.latencyMs === null ? null : total.averageLatencyMs,
        history,
      };
    }),
    host: snapshot.host,
    queues: {
      inbox: ai
        ? {
            pending: ai.inbox.pending,
            stuck: ai.inbox.stuck,
            failed24h: ai.inbox.failed,
          }
        : null,
      failedMessages24h: ai?.failedMessages24h ?? null,
      reminders: scheduling?.reminders ?? null,
    },
    workers: [
      ...(ai
        ? [
            { key: "inbox", enabled: ai.workers.inbox },
            { key: "reminders", enabled: ai.workers.reminders },
            { key: "customerReturn", enabled: ai.workers.customerReturn },
          ]
        : []),
      { key: "retention", enabled: env.RETENTION_SWEEP_ENABLED },
      { key: "accountPurge", enabled: env.ACCOUNT_PURGE_ENABLED },
      { key: "monitor", enabled: env.ADMIN_MONITOR_ENABLED },
    ],
    ai: ai ? { ...ai.ai, replyOnlyPhones: ai.replyOnlyPhones } : null,
    incidents: incidents.map((incident) => ({
      id: incident.id,
      key: incident.key,
      detail: incident.detail,
      openedAt: incident.openedAt.toISOString(),
      closedAt: incident.closedAt?.toISOString() ?? null,
    })),
  };
}

function sumHours(
  rows: Array<{ checks: number; failures: number; latencyTotalMs: number }>,
) {
  const checks = rows.reduce((sum, row) => sum + row.checks, 0);
  return {
    checks,
    failures: rows.reduce((sum, row) => sum + row.failures, 0),
    averageLatencyMs: checks
      ? Math.round(
          rows.reduce((sum, row) => sum + row.latencyTotalMs, 0) / checks,
        )
      : null,
  };
}
