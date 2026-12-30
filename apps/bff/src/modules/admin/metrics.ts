import type {
  AdminAiUsage,
  AdminAttention,
  AdminConnectionEvent,
  AdminFeatureList,
  AdminOverview,
  AdminPeriodTotals,
  AdminSeriesPoint,
  AdminUser,
  AdminUserDetail,
  AdminUserList,
  AdminUserSort,
  AdminUserStatus,
  AdminWhatsapp,
} from "@avenly-ia/public-api-contract";
import { ADMIN_CONDITIONS } from "@avenly-ia/public-api-contract";

import { AppError } from "../../lib/errors.js";
import { getPrisma } from "../../lib/prisma.js";
import { enabledByTenant, featureStates } from "../features/features.js";
import { listActions } from "./actions.js";
import { aiBalance } from "./balance.js";
import { conditionsOf, type PlatformMonitor } from "./monitor.js";
import {
  bucketKey,
  type Period,
  periodBuckets,
  periodDto,
  previousPeriod,
} from "./period.js";
import type {
  AiUsage,
  ConnectionEvent,
  PlatformSources,
  SchedulingUsage,
} from "./sources.js";

type Missing = AdminOverview["missing"];

const NO_USAGE = {
  inbound: 0,
  aiReplies: 0,
  automated: 0,
  owner: 0,
  failed: 0,
  held: 0,
  conversations: 0,
  aiConversations: 0,
  calls: 0,
  costUsd: 0,
  bookedByAi: 0,
  bookedByOwner: 0,
  completed: 0,
  customersServed: 0,
} satisfies AdminUser["usage"];

export async function overview(
  monitor: PlatformMonitor,
  period: Period,
): Promise<AdminOverview> {
  const { sources } = monitor;
  const before = previousPeriod(period);
  const missing = new MissingSources();
  const [ai, aiBefore, scheduling, schedulingBefore, aiBooked, people] =
    await Promise.all([
      missing.guard("ai", sources.aiUsage(period)),
      missing.guard("ai", sources.aiUsage(before)),
      missing.guard("scheduling", sources.schedulingUsage(period)),
      missing.guard("scheduling", sources.schedulingUsage(before)),
      missing.guard("scheduling", sources.aiBookedTenants()),
      loadPeople(sources, missing),
    ]);
  const [users, usersBefore, attention, balance] = await Promise.all([
    userActivity(period),
    userActivity(before),
    attentionList(monitor, people),
    aiBalance(sources),
  ]);
  const booked = new Set(aiBooked ?? []);
  const step = (test: (person: Person) => boolean) =>
    people.filter(test).length;

  return {
    period: periodDto(period),
    generatedAt: new Date().toISOString(),
    missing: missing.list(),
    totals: totalsOf(ai, scheduling, users),
    previous: totalsOf(aiBefore, schedulingBefore, usersBefore),
    accounts: {
      total: people.length,
      suspended: step((person) => person.status === "SUSPENDED"),
    },
    funnel: [
      { step: "REGISTERED", count: people.length },
      { step: "ONBOARDED", count: step((person) => person.onboarded) },
      {
        step: "WHATSAPP",
        count: step((person) => person.whatsapp === "CONNECTED"),
      },
      { step: "AI_ON", count: step((person) => person.aiEnabled) },
      { step: "AI_BOOKED", count: step((p) => booked.has(p.tenantId)) },
    ],
    series: seriesOf(period, ai, scheduling, users),
    topAccounts: topAccounts(ai, people),
    attention,
    balance,
    costTrackedSince: ai?.costTrackedSince ?? null,
  };
}

export async function aiUsageReport(
  sources: PlatformSources,
  period: Period,
): Promise<AdminAiUsage> {
  const missing = new MissingSources();
  const [ai, before, people, balance] = await Promise.all([
    missing.guard("ai", sources.aiUsage(period)),
    missing.guard("ai", sources.aiUsage(previousPeriod(period))),
    loadPeople(null),
    aiBalance(sources),
  ]);
  const totals = ai?.totals;
  return {
    period: periodDto(period),
    generatedAt: new Date().toISOString(),
    missing: missing.list(),
    totals: {
      calls: totals?.calls ?? 0,
      errors: totals?.errors ?? 0,
      unpriced: totals?.unpriced ?? 0,
      inputTokens: totals?.inputTokens ?? 0,
      cachedInputTokens: totals?.cachedInputTokens ?? 0,
      outputTokens: totals?.outputTokens ?? 0,
      audioSeconds: totals?.audioSeconds ?? 0,
      costUsd: totals?.costUsd ?? 0,
      latencyP50Ms: totals?.latencyP50Ms ?? 0,
      latencyP95Ms: totals?.latencyP95Ms ?? 0,
      aiReplies: totals?.aiReplies ?? 0,
      aiConversations: totals?.aiConversations ?? 0,
    },
    previous: {
      costUsd: before?.totals.costUsd ?? 0,
      calls: before?.totals.calls ?? 0,
      aiReplies: before?.totals.aiReplies ?? 0,
    },
    series: seriesOf(period, ai, null, null),
    byModel: ai?.byModel ?? [],
    byKind: ai?.byKind ?? [],
    topAccounts: topAccounts(ai, people),
    balance,
    costTrackedSince: ai?.costTrackedSince ?? null,
  };
}

export async function whatsappReport(
  sources: PlatformSources,
  period: Period,
): Promise<AdminWhatsapp> {
  const missing = new MissingSources();
  const [platform, people, events] = await Promise.all([
    missing.guard("ai", sources.platformWhatsapp()),
    loadPeople(sources, missing),
    missing.guard("whatsapp", sources.connectionEvents(period.from)),
  ]);
  return {
    period: periodDto(period),
    checkedAt: new Date().toISOString(),
    missing: missing.list(),
    platform: {
      state: platform?.state ?? "UNAVAILABLE",
      expectedEnding: platform?.expectedEnding ?? null,
      connectedEnding: platform?.connectedEnding ?? null,
      qrcode: null,
    },
    accounts: people
      .filter((person) => person.whatsapp !== "NONE")
      .map((person) => ({
        userId: person.id,
        businessName: person.businessName,
        phoneEnding: person.phoneEnding,
        status: person.whatsapp,
        aiEnabled: person.aiEnabled,
        connectedAt: person.connectedAt?.toISOString() ?? null,
      }))
      // Quem precisa de atenção primeiro.
      .sort(
        (a, b) =>
          Number(a.status === "CONNECTED") - Number(b.status === "CONNECTED") ||
          a.businessName.localeCompare(b.businessName, "pt-BR"),
      ),
    events: eventsOf(
      events ?? [],
      people,
      platform?.instanceId ?? null,
      period,
    ),
  };
}

export interface UserListQuery {
  search?: string;
  status?: AdminUserStatus;
  sort: AdminUserSort;
  page: number;
  pageSize: number;
}

export async function listUsers(
  sources: PlatformSources,
  period: Period,
  query: UserListQuery,
): Promise<AdminUserList> {
  const missing = new MissingSources();
  const [ai, scheduling, people] = await Promise.all([
    missing.guard("ai", sources.aiUsage(period)),
    missing.guard("scheduling", sources.schedulingUsage(period)),
    loadPeople(sources, missing),
  ]);
  // Filtra e ordena em memória: o consumo vem de outros serviços e não há como
  // ordenar por ele no banco. Serve para milhares de contas.
  const search = foldText(query.search ?? "");
  const found = people.filter(
    (person) =>
      !search ||
      foldText(
        `${person.name ?? ""} ${person.email} ${person.businessName}`,
      ).includes(search),
  );
  const statusCounts = {
    ACTIVE: 0,
    ONBOARDING: 0,
    SUSPENDED: 0,
    DELETION_SCHEDULED: 0,
  };
  for (const person of found) statusCounts[person.status] += 1;

  const items = found
    .filter((person) => !query.status || person.status === query.status)
    .map((person) => userDto(person, ai, scheduling))
    .sort(USER_ORDER[query.sort]);
  const start = (query.page - 1) * query.pageSize;
  return {
    period: periodDto(period),
    generatedAt: new Date().toISOString(),
    missing: missing.list(),
    items: items.slice(start, start + query.pageSize),
    total: items.length,
    page: query.page,
    pageSize: query.pageSize,
    statusCounts,
  };
}

export async function userDetail(
  sources: PlatformSources,
  period: Period,
  userId: string,
): Promise<AdminUserDetail> {
  const missing = new MissingSources();
  const [person] = await loadPeople(sources, missing, userId);
  if (!person) throw new AppError("NOT_FOUND", "Account was not found.", 404);
  const [
    ai,
    scheduling,
    events,
    activeSessions,
    activity,
    actions,
    features,
    loyalty,
  ] = await Promise.all([
      missing.guard("ai", sources.aiUsage(period, person.tenantId)),
      missing.guard(
        "scheduling",
        sources.schedulingUsage(period, person.tenantId),
      ),
      missing.guard("whatsapp", sources.connectionEvents(period.from)),
      getPrisma().userSession.count({
        where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
      userActivity(period, userId),
      listActions({ targetUserId: userId, limit: 20 }),
      featureStates(person.tenantId),
      missing.guard("scheduling", sources.loyaltyMeasurement(person.tenantId)),
    ]);
  return {
    period: periodDto(period),
    generatedAt: new Date().toISOString(),
    missing: missing.list(),
    user: userDto(person, ai, scheduling),
    activeSessions,
    deletionDueAt: person.deletionDueAt?.toISOString() ?? null,
    series: seriesOf(period, ai, scheduling, activity),
    byKind: ai?.byKind ?? [],
    events: eventsOf(events ?? [], [person], null, period),
    actions,
    features: features.map((state) => ({
      ...state,
      changedAt: state.changedAt?.toISOString() ?? null,
    })),
    loyalty: loyalty?.startedOn ? loyalty : null,
  };
}

/** Todas as contas, com as funções ligadas em cada uma (D-248). */
export async function featureAccounts(): Promise<AdminFeatureList> {
  const [people, enabled] = await Promise.all([
    loadPeople(null),
    enabledByTenant(),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    accounts: people
      .map((person) => ({
        userId: person.id,
        businessName: person.businessName,
        email: person.email,
        status: person.status,
        enabled: enabled.get(person.tenantId) ?? [],
      }))
      .sort((left, right) =>
        left.businessName.localeCompare(right.businessName, "pt-BR"),
      ),
  };
}

/** O que precisa de ação agora: o que o vigia vê, mais as contas paradas. */
async function attentionList(
  monitor: PlatformMonitor,
  people: Person[],
): Promise<AdminAttention[]> {
  const [snapshot, open] = await Promise.all([
    monitor.snapshot(),
    getPrisma().platformIncident.findMany({ where: { closedAt: null } }),
  ]);
  const since = new Map(open.map((item) => [item.key, item.openedAt]));
  const offline = people.filter(
    (person) =>
      person.aiEnabled &&
      person.whatsapp === "DISCONNECTED" &&
      person.status === "ACTIVE",
  ).length;
  return [
    ...conditionsOf(snapshot),
    ...(offline > 0
      ? [
          {
            key: "accounts-offline" as const,
            detail: `${offline} ${offline === 1 ? "usuário" : "usuários"}.`,
          },
        ]
      : []),
  ]
    .map(({ key, detail }) => ({
      key,
      severity: ADMIN_CONDITIONS[key].severity,
      detail,
      since: since.get(key)?.toISOString() ?? null,
    }))
    .sort((a, b) => a.severity.localeCompare(b.severity));
}

interface Person {
  id: string;
  tenantId: string;
  name: string | null;
  email: string;
  businessName: string;
  category: string | null;
  createdAt: Date;
  lastSeenAt: Date | null;
  status: AdminUserStatus;
  suspendedAt: Date | null;
  suspendedReason: string | null;
  onboarded: boolean;
  aiEnabled: boolean;
  whatsapp: AdminUser["whatsapp"];
  phoneEnding: string | null;
  connectedAt: Date | null;
  instanceId: string | null;
  deletionDueAt: Date | null;
}

/**
 * As contas, com o estado de hoje. Com `sources`, o WhatsApp vem da Evolution,
 * ao vivo; a linha do BFF só é conferida quando a profissional abre o app.
 */
async function loadPeople(
  sources: PlatformSources | null,
  missing?: MissingSources,
  userId?: string,
): Promise<Person[]> {
  const prisma = getPrisma();
  const [users, deletions, connected] = await Promise.all([
    prisma.user.findMany({
      where: userId ? { id: userId } : undefined,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        suspendedAt: true,
        suspendedReason: true,
        sessions: {
          where: { lastUsedAt: { not: null } },
          orderBy: { lastUsedAt: "desc" },
          take: 1,
          select: { lastUsedAt: true },
        },
        whatsappInstance: {
          select: {
            evolutionInstanceId: true,
            phoneNumber: true,
            status: true,
            connectedAt: true,
          },
        },
        tenantMemberships: {
          take: 1,
          select: {
            tenantId: true,
            tenant: {
              select: {
                name: true,
                aiSettings: { select: { enabled: true } },
                businessProfile: {
                  select: {
                    businessName: true,
                    category: true,
                    onboardingCompletedAt: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.accountDeletion.findMany({
      where: { status: "SCHEDULED" },
      select: { tenantId: true, dueAt: true },
    }),
    sources && missing
      ? missing.guard("whatsapp", sources.connectedInstances())
      : null,
  ]);
  const dueAt = new Map(deletions.map((row) => [row.tenantId, row.dueAt]));

  return users.map((user) => {
    const membership = user.tenantMemberships[0];
    const profile = membership?.tenant.businessProfile;
    const instance = user.whatsappInstance;
    const online = connected
      ? Boolean(
          instance?.evolutionInstanceId &&
            connected.has(instance.evolutionInstanceId),
        )
      : instance?.status === "CONNECTED";
    const deletionDueAt = dueAt.get(membership?.tenantId ?? "") ?? null;
    const onboarded = Boolean(profile?.onboardingCompletedAt);
    return {
      id: user.id,
      tenantId: membership?.tenantId ?? "",
      name: user.name,
      email: user.email,
      businessName: profile?.businessName || user.name || user.email,
      category: profile?.category ?? null,
      createdAt: user.createdAt,
      lastSeenAt: user.sessions[0]?.lastUsedAt ?? null,
      status: user.suspendedAt
        ? "SUSPENDED"
        : deletionDueAt
          ? "DELETION_SCHEDULED"
          : onboarded
            ? "ACTIVE"
            : "ONBOARDING",
      suspendedAt: user.suspendedAt,
      suspendedReason: user.suspendedReason,
      onboarded,
      aiEnabled:
        !user.suspendedAt && Boolean(membership?.tenant.aiSettings?.enabled),
      // Vínculo que nunca chegou a conectar não é queda.
      whatsapp: online
        ? "CONNECTED"
        : instance?.connectedAt
          ? "DISCONNECTED"
          : "NONE",
      phoneEnding: instance?.phoneNumber?.slice(-4) || null,
      connectedAt: instance?.connectedAt ?? null,
      instanceId: instance?.evolutionInstanceId ?? null,
      deletionDueAt,
    };
  });
}

function userDto(
  person: Person,
  ai: AiUsage | null,
  scheduling: SchedulingUsage | null,
): AdminUser {
  const mine = <T extends { tenantId: string }>(rows: T[] | undefined) =>
    rows?.find((row) => row.tenantId === person.tenantId);
  const messages = mine(ai?.tenants);
  const bookings = mine(scheduling?.bookingTenants);
  const served = mine(scheduling?.servedTenants);
  return {
    id: person.id,
    name: person.name,
    email: person.email,
    businessName: person.businessName,
    category: person.category,
    createdAt: person.createdAt.toISOString(),
    lastSeenAt: person.lastSeenAt?.toISOString() ?? null,
    status: person.status,
    suspendedAt: person.suspendedAt?.toISOString() ?? null,
    suspendedReason: person.suspendedReason,
    whatsapp: person.whatsapp,
    aiEnabled: person.aiEnabled,
    customers: mine(scheduling?.customerTenants)?.customers ?? 0,
    usage: pickUsage({ ...messages, ...bookings, ...served }),
  };
}

function pickUsage(
  source: Partial<Record<keyof AdminUser["usage"], number>>,
): AdminUser["usage"] {
  const usage: AdminUser["usage"] = { ...NO_USAGE };
  for (const key of Object.keys(NO_USAGE) as Array<keyof typeof NO_USAGE>) {
    usage[key] = source[key] ?? 0;
  }
  return usage;
}

const byNumber =
  (value: (user: AdminUser) => number) => (a: AdminUser, b: AdminUser) =>
    value(b) - value(a) || USER_ORDER.name(a, b);

const USER_ORDER: Record<
  AdminUserSort,
  (a: AdminUser, b: AdminUser) => number
> = {
  name: (a, b) => a.businessName.localeCompare(b.businessName, "pt-BR"),
  cost: byNumber((user) => user.usage.costUsd),
  aiReplies: byNumber((user) => user.usage.aiReplies),
  customersServed: byNumber((user) => user.usage.customersServed),
  lastSeen: byNumber((user) => Date.parse(user.lastSeenAt ?? "") || 0),
  created: byNumber((user) => Date.parse(user.createdAt)),
};

interface UserActivity {
  newUsers: number;
  activeUsers: number;
  newByBucket: Map<string, number>;
  activeByBucket: Map<string, number>;
}

/** Contas novas e contas que abriram o app no período. */
async function userActivity(
  period: Period,
  userId?: string,
): Promise<UserActivity> {
  const range = { gte: period.from, lt: period.to };
  const [created, hours] = await Promise.all([
    getPrisma().user.findMany({
      where: { id: userId, createdAt: range },
      select: { createdAt: true },
    }),
    getPrisma().userActivityHour.findMany({
      where: { userId, hour: range },
      select: { userId: true, hour: true },
    }),
  ]);
  const newByBucket = new Map<string, number>();
  for (const { createdAt } of created) {
    const key = bucketKey(createdAt, period.bucket);
    newByBucket.set(key, (newByBucket.get(key) ?? 0) + 1);
  }
  const seen = new Map<string, Set<string>>();
  for (const row of hours) {
    const key = bucketKey(row.hour, period.bucket);
    seen.set(key, (seen.get(key) ?? new Set()).add(row.userId));
  }
  return {
    newUsers: created.length,
    activeUsers: new Set(hours.map((row) => row.userId)).size,
    newByBucket,
    activeByBucket: new Map([...seen].map(([key, ids]) => [key, ids.size])),
  };
}

function totalsOf(
  ai: AiUsage | null,
  scheduling: SchedulingUsage | null,
  users: UserActivity,
): AdminPeriodTotals {
  return {
    ...pickUsage({ ...ai?.totals, ...scheduling?.totals }),
    newUsers: users.newUsers,
    activeUsers: users.activeUsers,
    aiBusinesses:
      ai?.tenants.filter((tenant) => tenant.aiReplies > 0).length ?? 0,
  };
}

function seriesOf(
  period: Period,
  ai: AiUsage | null,
  scheduling: SchedulingUsage | null,
  users: UserActivity | null,
): AdminSeriesPoint[] {
  const by = <T extends { bucket: string }>(rows: T[] | undefined) =>
    new Map((rows ?? []).map((row) => [row.bucket, row]));
  const aiRows = by(ai?.series);
  const bookingRows = by(scheduling?.bookingSeries);
  const servedRows = by(scheduling?.servedSeries);
  return periodBuckets(period).map((bucket) => {
    const messages = aiRows.get(bucket);
    const bookings = bookingRows.get(bucket);
    const served = servedRows.get(bucket);
    return {
      bucket,
      inbound: messages?.inbound ?? 0,
      aiReplies: messages?.aiReplies ?? 0,
      automated: messages?.automated ?? 0,
      owner: messages?.owner ?? 0,
      calls: messages?.calls ?? 0,
      errors: messages?.errors ?? 0,
      costUsd: messages?.costUsd ?? 0,
      bookedByAi: bookings?.bookedByAi ?? 0,
      bookedByOwner: bookings?.bookedByOwner ?? 0,
      completed: served?.completed ?? 0,
      customersServed: served?.customersServed ?? 0,
      newUsers: users?.newByBucket.get(bucket) ?? 0,
      activeUsers: users?.activeByBucket.get(bucket) ?? 0,
    };
  });
}

function topAccounts(
  ai: AiUsage | null,
  people: Person[],
): AdminOverview["topAccounts"] {
  const byTenant = new Map(people.map((person) => [person.tenantId, person]));
  return (ai?.tenants ?? [])
    .flatMap((tenant) => {
      const person = byTenant.get(tenant.tenantId);
      if (!person || (tenant.costUsd === 0 && tenant.aiReplies === 0)) {
        return [];
      }
      return [
        {
          userId: person.id,
          businessName: person.businessName,
          costUsd: tenant.costUsd,
          aiReplies: tenant.aiReplies,
          conversations: tenant.conversations,
        },
      ];
    })
    .sort((a, b) => b.costUsd - a.costUsd || b.aiReplies - a.aiReplies)
    .slice(0, 5);
}

function eventsOf(
  events: ConnectionEvent[],
  people: Person[],
  platformInstanceId: string | null,
  period: Period,
): AdminConnectionEvent[] {
  const owners = new Map(
    people
      .filter((person) => person.instanceId)
      .map((person) => [person.instanceId, person]),
  );
  return events.flatMap((event) => {
    const owner = owners.get(event.instanceId);
    const platform = event.instanceId === platformInstanceId;
    if (
      (!owner && !platform) ||
      Date.parse(event.createdAt) >= period.to.getTime()
    ) {
      return [];
    }
    return [
      {
        id: String(event.id),
        userId: owner?.id ?? null,
        businessName: owner?.businessName ?? null,
        platform,
        event: event.event,
        reason: event.reason,
        createdAt: event.createdAt,
      },
    ];
  });
}

/** Serviço fora do ar tira só a parte dele da tela, e a tela diz qual. */
class MissingSources {
  private readonly names = new Set<Missing[number]>();

  async guard<T>(name: Missing[number], value: Promise<T>): Promise<T | null> {
    try {
      return await value;
    } catch {
      this.names.add(name);
      return null;
    }
  }

  list(): Missing {
    return [...this.names];
  }
}

function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();
}
