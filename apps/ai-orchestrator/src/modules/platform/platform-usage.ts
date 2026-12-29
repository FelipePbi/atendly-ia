import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { PLATFORM_USAGE_TENANT } from "./usage-recorder.js";

/** Contagens da area administrativa (D-245): nunca texto, nome ou telefone. */

export type UsageBucket = "hour" | "day" | "month";

export interface UsageQuery {
  from: Date;
  to: Date;
  bucket: UsageBucket;
  timeZone: string;
  tenantId?: string;
}

const BUCKET_FORMAT: Record<UsageBucket, string> = {
  hour: 'YYYY-MM-DD"T"HH24:00',
  day: "YYYY-MM-DD",
  month: "YYYY-MM",
};

/** Intervalo minimo entre duas contagens pedidas pela tela. */
const REFRESH_MIN_INTERVAL_MS = 30_000;
/** Reconta o que pode ter mudado: entrega que falhou depois, relogio atrasado. */
const REFRESH_OVERLAP_MS = 2 * 24 * 60 * 60_000;

export class PlatformUsageService {
  private refreshing: Promise<void> | null = null;
  private refreshedAt = 0;

  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Passa as mensagens recentes para a contagem por hora.
   *
   * A retencao apaga `Message`; a contagem nunca diminui (`GREATEST`), entao
   * recontar uma hora que ja perdeu mensagens nao apaga o historico.
   */
  async refresh(options: { force?: boolean } = {}): Promise<void> {
    if (this.refreshing) return this.refreshing;
    if (
      !options.force &&
      Date.now() - this.refreshedAt < REFRESH_MIN_INTERVAL_MS
    ) {
      return;
    }
    this.refreshing = this.count().finally(() => {
      this.refreshing = null;
    });
    await this.refreshing;
    this.refreshedAt = Date.now();
  }

  private async count(): Promise<void> {
    const last = await this.prisma.conversationUsageHour.aggregate({
      _max: { hour: true },
    });
    // Sem contagem nenhuma, a primeira passada le tudo o que ainda existe.
    const since = last._max.hour
      ? new Date(last._max.hour.getTime() - REFRESH_OVERLAP_MS)
      : new Date(0);
    await this.prisma.$executeRaw`
      INSERT INTO "ConversationUsageHour" AS u
        ("tenantId", "conversationId", "hour", "inbound", "aiReplies", "automated", "owner", "failed", "held")
      SELECT m."tenantId", m."conversationId", date_trunc('hour', m."createdAt"),
        count(*) FILTER (WHERE m."direction" = 'INBOUND'),
        count(*) FILTER (WHERE m."direction" = 'OUTBOUND' AND m."source" = 'AI'
          AND (m."correlationId" IS NULL OR m."correlationId" LIKE 'ai-%')),
        count(*) FILTER (WHERE m."direction" = 'OUTBOUND' AND m."source" = 'AI'
          AND m."correlationId" NOT LIKE 'ai-%'),
        count(*) FILTER (WHERE m."direction" = 'OUTBOUND' AND m."source" = 'OWNER'),
        count(*) FILTER (WHERE m."direction" = 'OUTBOUND' AND m."deliveryState" = 'FAILED'),
        count(*) FILTER (WHERE m."direction" = 'OUTBOUND' AND m."rawPayload" ? 'avenlySandbox')
      FROM "Message" m
      WHERE m."createdAt" >= date_trunc('hour', ${since}::timestamp)
      GROUP BY 1, 2, 3
      ON CONFLICT ("tenantId", "conversationId", "hour") DO UPDATE SET
        "inbound" = GREATEST(u."inbound", EXCLUDED."inbound"),
        "aiReplies" = GREATEST(u."aiReplies", EXCLUDED."aiReplies"),
        "automated" = GREATEST(u."automated", EXCLUDED."automated"),
        "owner" = GREATEST(u."owner", EXCLUDED."owner"),
        "failed" = GREATEST(u."failed", EXCLUDED."failed"),
        "held" = GREATEST(u."held", EXCLUDED."held")`;
  }

  async usage(query: UsageQuery) {
    await this.refresh();
    const hourRange = Prisma.sql`"hour" >= ${query.from} AND "hour" < ${query.to}`;
    const eventRange = Prisma.sql`"createdAt" >= ${query.from} AND "createdAt" < ${query.to}`;
    const tenant = query.tenantId
      ? Prisma.sql`AND "tenantId" = ${query.tenantId}`
      : Prisma.empty;
    const bucketOf = (column: string) =>
      Prisma.sql`to_char(date_trunc(${query.bucket}, (${Prisma.raw(`"${column}"`)} AT TIME ZONE 'UTC') AT TIME ZONE ${query.timeZone}), ${BUCKET_FORMAT[query.bucket]})`;

    const [
      messages,
      calls,
      messageSeries,
      callSeries,
      byModel,
      byKind,
      messageTenants,
      callTenants,
      handoffs,
      tracked,
    ] = await Promise.all([
      this.prisma.$queryRaw<MessageCounts[]>`
        SELECT ${MESSAGE_COUNTS} FROM "ConversationUsageHour"
        WHERE ${hourRange} ${tenant}`,
      this.prisma.$queryRaw<Array<CallCounts & Latency>>`
        SELECT ${CALL_COUNTS},
          COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs") FILTER (WHERE "kind" = 'REPLY' AND "status" = 'OK'), 0)::int AS "latencyP50Ms",
          COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY "latencyMs") FILTER (WHERE "kind" = 'REPLY' AND "status" = 'OK'), 0)::int AS "latencyP95Ms"
        FROM "AiUsageEvent" WHERE ${eventRange} ${tenant}`,
      this.prisma.$queryRaw<Array<MessageCounts & { bucket: string }>>`
        SELECT ${bucketOf("hour")} AS "bucket", ${MESSAGE_COUNTS}
        FROM "ConversationUsageHour" WHERE ${hourRange} ${tenant}
        GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<Array<CallCounts & { bucket: string }>>`
        SELECT ${bucketOf("createdAt")} AS "bucket", ${CALL_COUNTS}
        FROM "AiUsageEvent" WHERE ${eventRange} ${tenant}
        GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<
        Array<CallCounts & { provider: string; model: string }>
      >`
        SELECT "provider", "model", ${CALL_COUNTS}
        FROM "AiUsageEvent" WHERE ${eventRange} ${tenant}
        GROUP BY 1, 2 ORDER BY "costUsd" DESC, "calls" DESC`,
      this.prisma.$queryRaw<Array<CallCounts & { kind: string }>>`
        SELECT "kind", ${CALL_COUNTS}
        FROM "AiUsageEvent" WHERE ${eventRange} ${tenant}
        GROUP BY 1 ORDER BY "costUsd" DESC, "calls" DESC`,
      this.prisma.$queryRaw<
        Array<MessageCounts & { tenantId: string; lastMessageAt: Date }>
      >`
        SELECT "tenantId", max("hour") AS "lastMessageAt", ${MESSAGE_COUNTS}
        FROM "ConversationUsageHour" WHERE ${hourRange} ${tenant} GROUP BY 1`,
      this.prisma.$queryRaw<Array<CallCounts & { tenantId: string }>>`
        SELECT "tenantId", ${CALL_COUNTS} FROM "AiUsageEvent"
        WHERE ${eventRange} ${tenant} AND "tenantId" <> ${PLATFORM_USAGE_TENANT}
        GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ count: number }>>`
        SELECT count(*)::int AS "count" FROM "Handoff"
        WHERE ${eventRange} ${tenant}`,
      this.prisma.aiUsageEvent.aggregate({ _min: { createdAt: true } }),
    ]);

    return {
      totals: {
        ...(messages[0] ?? NO_MESSAGES),
        ...(calls[0] ?? { ...NO_CALLS, latencyP50Ms: 0, latencyP95Ms: 0 }),
        handoffs: handoffs[0]?.count ?? 0,
      },
      series: mergeBy("bucket", messageSeries, callSeries),
      byModel,
      byKind,
      tenants: mergeBy("tenantId", messageTenants, callTenants).map((row) => ({
        ...row,
        lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      })),
      /** Antes desta data o consumo nao era medido. */
      costTrackedSince: tracked._min.createdAt?.toISOString() ?? null,
    };
  }

  /** Custo total desde um instante, para o saldo estimado. */
  async costSince(since: Date): Promise<number> {
    const rows = await this.prisma.aiUsageEvent.aggregate({
      _sum: { costUsd: true },
      where: { createdAt: { gte: since } },
    });
    return Number(rows._sum.costUsd ?? 0);
  }
}

interface MessageCounts {
  inbound: number;
  aiReplies: number;
  automated: number;
  owner: number;
  failed: number;
  held: number;
  conversations: number;
  aiConversations: number;
}

interface CallCounts {
  calls: number;
  errors: number;
  unpriced: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  audioSeconds: number;
  costUsd: number;
}

interface Latency {
  latencyP50Ms: number;
  latencyP95Ms: number;
}

const NO_MESSAGES: MessageCounts = {
  inbound: 0,
  aiReplies: 0,
  automated: 0,
  owner: 0,
  failed: 0,
  held: 0,
  conversations: 0,
  aiConversations: 0,
};
const NO_CALLS: CallCounts = {
  calls: 0,
  errors: 0,
  unpriced: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  audioSeconds: 0,
  costUsd: 0,
};

const MESSAGE_COUNTS = Prisma.sql`
  COALESCE(sum("inbound"), 0)::int AS "inbound",
  COALESCE(sum("aiReplies"), 0)::int AS "aiReplies",
  COALESCE(sum("automated"), 0)::int AS "automated",
  COALESCE(sum("owner"), 0)::int AS "owner",
  COALESCE(sum("failed"), 0)::int AS "failed",
  COALESCE(sum("held"), 0)::int AS "held",
  count(DISTINCT "conversationId")::int AS "conversations",
  (count(DISTINCT "conversationId") FILTER (WHERE "aiReplies" > 0))::int AS "aiConversations"`;

const CALL_COUNTS = Prisma.sql`
  count(*)::int AS "calls",
  (count(*) FILTER (WHERE "status" = 'ERROR'))::int AS "errors",
  (count(*) FILTER (WHERE "costUsd" IS NULL))::int AS "unpriced",
  COALESCE(sum("inputTokens"), 0)::float8 AS "inputTokens",
  COALESCE(sum("cachedInputTokens"), 0)::float8 AS "cachedInputTokens",
  COALESCE(sum("outputTokens"), 0)::float8 AS "outputTokens",
  COALESCE(sum("audioSeconds"), 0)::float8 AS "audioSeconds",
  COALESCE(sum("costUsd"), 0)::float8 AS "costUsd"`;

/** Junta as duas contagens pela chave; o lado que falta entra zerado. */
function mergeBy<
  K extends string,
  M extends MessageCounts & Record<K, string>,
  C extends CallCounts & Record<K, string>,
>(key: K, messages: M[], calls: C[]) {
  const rows = new Map<string, Partial<M> & MessageCounts & CallCounts & Record<K, string>>();
  const row = (id: string) => {
    const current = rows.get(id) ?? {
      ...NO_MESSAGES,
      ...NO_CALLS,
      ...({ [key]: id } as Record<K, string>),
    };
    rows.set(id, current as Partial<M> & typeof current);
    return current;
  };
  for (const item of messages) Object.assign(row(item[key]), item);
  for (const item of calls) Object.assign(row(item[key]), item);
  return [...rows.values()].sort((a, b) => (a[key] < b[key] ? -1 : 1));
}
