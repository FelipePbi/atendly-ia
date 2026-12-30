import { z } from "zod";

import { featureKeySchema } from "./features.js";
import { loyaltyMeasurementSchema } from "./loyalty.js";

/**
 * Contrato da área administrativa (D-245), entre o BFF e `apps/admin`.
 *
 * Só contagens, custos e estado de serviço. Nenhum campo daqui carrega texto de
 * conversa, nome ou telefone de cliente dos negócios.
 */

const count = z.number().int().nonnegative();
const usd = z.number();
const instant = z.string();

export const adminRangeKeySchema = z.enum(["1d", "7d", "30d", "365d", "custom"]);
export type AdminRangeKey = z.infer<typeof adminRangeKeySchema>;

/** O período pedido, já resolvido no fuso da plataforma. */
export const adminPeriodSchema = z.object({
  range: adminRangeKeySchema,
  from: instant,
  to: instant,
  bucket: z.enum(["hour", "day", "month"]),
});
export type AdminPeriod = z.infer<typeof adminPeriodSchema>;

export const adminSessionSchema = z.object({
  email: z.string(),
  expiresAt: instant,
});
export type AdminSession = z.infer<typeof adminSessionSchema>;

const messageCountsSchema = z.object({
  inbound: count,
  aiReplies: count,
  automated: count,
  owner: count,
  /** Não saíram: recusadas no envio, e retidas pelo modo sandbox. */
  failed: count,
  held: count,
  conversations: count,
  aiConversations: count,
});

const aiCallCountsSchema = z.object({
  calls: count,
  errors: count,
  /** Chamadas de modelo sem preço cadastrado: ficam fora do custo. */
  unpriced: count,
  inputTokens: z.number(),
  cachedInputTokens: z.number(),
  outputTokens: z.number(),
  audioSeconds: z.number(),
  costUsd: usd,
});

const bookingCountsSchema = z.object({
  bookedByAi: count,
  bookedByOwner: count,
  completed: count,
  customersServed: count,
});

/** Um ponto do gráfico. Período sem movimento vem zerado, nunca ausente. */
export const adminSeriesPointSchema = z.object({
  bucket: z.string(),
  inbound: count,
  aiReplies: count,
  automated: count,
  owner: count,
  calls: count,
  errors: count,
  costUsd: usd,
  bookedByAi: count,
  bookedByOwner: count,
  completed: count,
  customersServed: count,
  newUsers: count,
  activeUsers: count,
});
export type AdminSeriesPoint = z.infer<typeof adminSeriesPointSchema>;

export const adminAttentionSchema = z.object({
  key: z.string(),
  severity: z.enum(["critical", "warning"]),
  detail: z.string().nullable(),
  since: instant.nullable(),
});
export type AdminAttention = z.infer<typeof adminAttentionSchema>;

const periodTotalsSchema = messageCountsSchema
  .extend(bookingCountsSchema.shape)
  .extend({
    costUsd: usd,
    calls: count,
    newUsers: count,
    activeUsers: count,
    aiBusinesses: count,
  });
export type AdminPeriodTotals = z.infer<typeof periodTotalsSchema>;

/** Serviço que não respondeu: a tela mostra o resto e diz o que falta. */
const missingSchema = z.array(z.enum(["ai", "scheduling", "whatsapp"]));

export const adminOverviewSchema = z.object({
  period: adminPeriodSchema,
  generatedAt: instant,
  missing: missingSchema,
  totals: periodTotalsSchema,
  /** O período de mesma duração logo antes. */
  previous: periodTotalsSchema,
  accounts: z.object({ total: count, suspended: count }),
  /** Contas de hoje em cada passo; não depende do período. */
  funnel: z.array(
    z.object({
      step: z.enum([
        "REGISTERED",
        "ONBOARDED",
        "WHATSAPP",
        "AI_ON",
        "AI_BOOKED",
      ]),
      count,
    }),
  ),
  series: z.array(adminSeriesPointSchema),
  topAccounts: z.array(
    z.object({
      userId: z.string(),
      businessName: z.string(),
      costUsd: usd,
      aiReplies: count,
      conversations: count,
    }),
  ),
  attention: z.array(adminAttentionSchema),
  balance: z.lazy(() => adminBalanceSchema),
  costTrackedSince: instant.nullable(),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;

export const adminBalanceSchema = z.object({
  /** Última leitura digitada; nula enquanto ninguém informou. */
  reading: z
    .object({ amountUsd: usd, readAt: instant, createdBy: z.string() })
    .nullable(),
  spentSinceUsd: usd.nullable(),
  estimatedUsd: usd.nullable(),
  dailyAverageUsd: usd.nullable(),
  daysLeft: z.number().nullable(),
  low: z.boolean(),
});
export type AdminBalance = z.infer<typeof adminBalanceSchema>;

export const adminAiUsageSchema = z.object({
  period: adminPeriodSchema,
  generatedAt: instant,
  missing: missingSchema,
  totals: aiCallCountsSchema.extend({
    latencyP50Ms: count,
    latencyP95Ms: count,
    aiReplies: count,
    aiConversations: count,
  }),
  previous: z.object({ costUsd: usd, calls: count, aiReplies: count }),
  series: z.array(adminSeriesPointSchema),
  byModel: z.array(
    aiCallCountsSchema.extend({ provider: z.string(), model: z.string() }),
  ),
  byKind: z.array(aiCallCountsSchema.extend({ kind: z.string() })),
  topAccounts: adminOverviewSchema.shape.topAccounts,
  balance: adminBalanceSchema,
  costTrackedSince: instant.nullable(),
});
export type AdminAiUsage = z.infer<typeof adminAiUsageSchema>;

export const adminAiCheckSchema = z.object({
  ok: z.boolean(),
  model: z.string(),
  latencyMs: count,
  errorCode: z.string().nullable(),
});
export type AdminAiCheck = z.infer<typeof adminAiCheckSchema>;

export const adminServiceKeySchema = z.enum([
  "bff",
  "ai-orchestrator",
  "scheduling-service",
  "evolution-go",
  "platform-whatsapp",
  "openai",
]);
export type AdminServiceKey = z.infer<typeof adminServiceKeySchema>;

const processSchema = z.object({
  uptimeSeconds: count,
  memoryBytes: z.number(),
  nodeVersion: z.string(),
  startedAt: instant,
});
const databaseSchema = z.object({
  latencyMs: count,
  sizeBytes: z.number(),
  connections: count,
});

export const adminServiceSchema = z.object({
  service: adminServiceKeySchema,
  status: z.enum(["UP", "DOWN", "UNKNOWN"]),
  latencyMs: count.nullable(),
  detail: z.string().nullable(),
  process: processSchema.nullable(),
  database: databaseSchema.nullable(),
  /** Parte das verificações do período que passaram; nula sem verificação. */
  uptime: z.number().nullable(),
  averageLatencyMs: count.nullable(),
  history: z.array(
    z.object({
      bucket: z.string(),
      checks: count,
      failures: count,
      averageLatencyMs: count.nullable(),
    }),
  ),
});
export type AdminService = z.infer<typeof adminServiceSchema>;

export const adminIncidentSchema = z.object({
  id: z.string(),
  key: z.string(),
  detail: z.string().nullable(),
  openedAt: instant,
  closedAt: instant.nullable(),
});
export type AdminIncident = z.infer<typeof adminIncidentSchema>;

export const adminHealthSchema = z.object({
  period: adminPeriodSchema,
  checkedAt: instant,
  /** O vigia grava histórico e avisa por e-mail; desligado, só há o agora. */
  monitorEnabled: z.boolean(),
  alertEmails: z.boolean(),
  services: z.array(adminServiceSchema),
  host: z.object({
    loadAverage: z.number(),
    cpus: count,
    memoryTotalBytes: z.number(),
    memoryFreeBytes: z.number(),
    diskTotalBytes: z.number().nullable(),
    diskFreeBytes: z.number().nullable(),
  }),
  queues: z.object({
    inbox: z
      .object({ pending: count, stuck: count, failed24h: count })
      .nullable(),
    failedMessages24h: count.nullable(),
    reminders: z
      .object({ late: count, failed24h: count, next24h: count })
      .nullable(),
  }),
  workers: z.array(z.object({ key: z.string(), enabled: z.boolean() })),
  ai: z
    .object({
      model: z.string(),
      transcriptionModel: z.string(),
      embeddingModel: z.string(),
      fallbackModel: z.string().nullable(),
      keyConfigured: z.boolean(),
      state: z.enum(["OK", "NO_CREDIT", "FAILING", "UNKNOWN"]),
      lastOkAt: instant.nullable(),
      lastErrorAt: instant.nullable(),
      lastErrorCode: z.string().nullable(),
      /** Zero: a IA responde a todos. */
      replyOnlyPhones: count,
    })
    .nullable(),
  incidents: z.array(adminIncidentSchema),
});
export type AdminHealth = z.infer<typeof adminHealthSchema>;

export const adminPlatformWhatsappSchema = z.object({
  state: z.enum([
    "NOT_CONFIGURED",
    "UNAVAILABLE",
    "CONNECTED",
    "WRONG_NUMBER",
    "DISCONNECTED",
  ]),
  expectedEnding: z.string().nullable(),
  connectedEnding: z.string().nullable(),
  /** Imagem do QR code; só quando pedida e enquanto não há sessão. */
  qrcode: z.string().nullable(),
});
export type AdminPlatformWhatsapp = z.infer<typeof adminPlatformWhatsappSchema>;

const connectionEventSchema = z.object({
  id: z.string(),
  /** Nulo no número oficial, que não é de conta nenhuma. */
  userId: z.string().nullable(),
  businessName: z.string().nullable(),
  platform: z.boolean(),
  event: z.string(),
  reason: z.string(),
  createdAt: instant,
});
export type AdminConnectionEvent = z.infer<typeof connectionEventSchema>;

export const adminWhatsappStatusSchema = z.enum([
  "CONNECTED",
  "DISCONNECTED",
  "NONE",
]);
export type AdminWhatsappStatus = z.infer<typeof adminWhatsappStatusSchema>;

export const adminWhatsappSchema = z.object({
  period: adminPeriodSchema,
  checkedAt: instant,
  missing: missingSchema,
  platform: adminPlatformWhatsappSchema,
  accounts: z.array(
    z.object({
      userId: z.string(),
      businessName: z.string(),
      phoneEnding: z.string().nullable(),
      status: adminWhatsappStatusSchema,
      aiEnabled: z.boolean(),
      connectedAt: instant.nullable(),
    }),
  ),
  events: z.array(connectionEventSchema),
});
export type AdminWhatsapp = z.infer<typeof adminWhatsappSchema>;

export const adminUserStatusSchema = z.enum([
  "ACTIVE",
  "ONBOARDING",
  "SUSPENDED",
  "DELETION_SCHEDULED",
]);
export type AdminUserStatus = z.infer<typeof adminUserStatusSchema>;

export const adminUserSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string(),
  businessName: z.string(),
  category: z.string().nullable(),
  createdAt: instant,
  lastSeenAt: instant.nullable(),
  status: adminUserStatusSchema,
  suspendedAt: instant.nullable(),
  suspendedReason: z.string().nullable(),
  whatsapp: adminWhatsappStatusSchema,
  aiEnabled: z.boolean(),
  /** Clientes cadastradas hoje; não depende do período. */
  customers: count,
  usage: messageCountsSchema
    .extend(bookingCountsSchema.shape)
    .extend({ costUsd: usd, calls: count }),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUserSortSchema = z.enum([
  "cost",
  "aiReplies",
  "customersServed",
  "lastSeen",
  "created",
  "name",
]);
export type AdminUserSort = z.infer<typeof adminUserSortSchema>;

export const adminUserListSchema = z.object({
  period: adminPeriodSchema,
  generatedAt: instant,
  missing: missingSchema,
  items: z.array(adminUserSchema),
  total: count,
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  statusCounts: z.record(adminUserStatusSchema, count),
});
export type AdminUserList = z.infer<typeof adminUserListSchema>;

export const adminActionSchema = z.object({
  id: z.string(),
  adminEmail: z.string(),
  action: z.string(),
  targetUserId: z.string().nullable(),
  /** Nome atual da conta; nulo quando ela já foi apagada. */
  targetName: z.string().nullable(),
  detail: z.string().nullable(),
  createdAt: instant,
});
export type AdminAction = z.infer<typeof adminActionSchema>;

/** Função de uma conta, com quem mudou por último (D-248). */
export const adminUserFeatureSchema = z.object({
  feature: featureKeySchema,
  enabled: z.boolean(),
  changedAt: instant.nullable(),
  changedBy: z.string().nullable(),
});
export type AdminUserFeature = z.infer<typeof adminUserFeatureSchema>;

export const adminFeatureListSchema = z.object({
  generatedAt: instant,
  accounts: z.array(
    z.object({
      userId: z.string(),
      businessName: z.string(),
      email: z.string(),
      status: adminUserStatusSchema,
      enabled: z.array(featureKeySchema),
    }),
  ),
});
export type AdminFeatureList = z.infer<typeof adminFeatureListSchema>;

export const ADMIN_FEATURE_ACCOUNTS_MAX = 200;
export const adminFeatureChangeSchema = z
  .object({
    userIds: z
      .array(z.string().min(1).max(128))
      .min(1)
      .max(ADMIN_FEATURE_ACCOUNTS_MAX),
    enabled: z.boolean(),
  })
  .strict();

/** O que aconteceu com cada conta: uma que falha não desfaz as outras. */
export const adminFeatureChangeResultSchema = z.object({
  changed: z.array(z.string()),
  unchanged: z.array(z.string()),
  failed: z.array(z.string()),
});
export type AdminFeatureChangeResult = z.infer<
  typeof adminFeatureChangeResultSchema
>;

export const adminUserDetailSchema = z.object({
  period: adminPeriodSchema,
  generatedAt: instant,
  missing: missingSchema,
  user: adminUserSchema,
  activeSessions: count,
  deletionDueAt: instant.nullable(),
  series: z.array(adminSeriesPointSchema),
  byKind: adminAiUsageSchema.shape.byKind,
  events: z.array(connectionEventSchema),
  actions: z.array(adminActionSchema),
  features: z.array(adminUserFeatureSchema),
  /** Medição do teste da Fidelidade; nula antes de ligar o cartão. */
  loyalty: loyaltyMeasurementSchema.nullable(),
});
export type AdminUserDetail = z.infer<typeof adminUserDetailSchema>;

export const adminActionListSchema = z.object({
  period: adminPeriodSchema,
  items: z.array(adminActionSchema),
});
export type AdminActionList = z.infer<typeof adminActionListSchema>;

const ok = z.object({ ok: z.literal(true) });

/**
 * O que o vigia acusa. O texto é um só para a tela e para o e-mail de alerta.
 */
export const ADMIN_CONDITIONS = {
  "service:bff": {
    severity: "critical",
    title: "O BFF não respondeu",
    advice: "Sem ele, ninguém usa o app. Veja os registros do serviço.",
  },
  "service:ai-orchestrator": {
    severity: "critical",
    title: "O serviço de IA está fora do ar",
    advice:
      "Nenhuma cliente recebe resposta. As mensagens esperam na fila e são respondidas quando ele voltar.",
  },
  "service:scheduling-service": {
    severity: "critical",
    title: "O serviço de agenda está fora do ar",
    advice: "A agenda não abre e a IA não consegue marcar horário.",
  },
  "service:evolution-go": {
    severity: "critical",
    title: "A conexão com o WhatsApp está fora do ar",
    advice: "Nenhuma mensagem entra nem sai, de usuário nenhum.",
  },
  "service:platform-whatsapp": {
    severity: "critical",
    title: "O número oficial da Avenly está desconectado",
    advice:
      "Usuários novos não conseguem fazer o teste da IA. Leia o QR code na área WhatsApp.",
  },
  "openai-credit": {
    severity: "critical",
    title: "O crédito da OpenAI acabou",
    advice:
      "A IA parou de responder. Adicione crédito no painel da OpenAI e teste a conexão em Consumo da IA.",
  },
  "openai-failing": {
    severity: "critical",
    title: "A OpenAI está recusando as chamadas",
    advice: "Confira a chave e o estado do serviço da OpenAI.",
  },
  "openai-low-balance": {
    severity: "warning",
    title: "O saldo da OpenAI está acabando",
    advice: "Adicione crédito e informe o novo saldo em Consumo da IA.",
  },
  "login-attack": {
    severity: "warning",
    title: "Muitas tentativas de senha errada em várias contas",
    advice:
      "As contas ficam bloqueadas por alguns minutos sozinhas. Se continuar, alguém pode estar testando senhas.",
  },
  "inbox-stuck": {
    severity: "critical",
    title: "Há mensagens de clientes paradas na fila",
    advice: "Elas chegaram há mais de 10 minutos e ainda não foram tratadas.",
  },
  "reminders-late": {
    severity: "warning",
    title: "Há lembretes atrasados",
    advice: "Venceram há mais de 10 minutos e ainda não saíram.",
  },
  "disk-full": {
    severity: "critical",
    title: "O disco do servidor está quase cheio",
    advice: "Libere espaço: com o disco cheio, o banco para.",
  },
  "accounts-offline": {
    severity: "warning",
    title: "Usuários com a IA ligada e o WhatsApp desconectado",
    advice: "A IA deles não atende ninguém até lerem o QR code de novo.",
  },
} as const satisfies Record<
  string,
  { severity: "critical" | "warning"; title: string; advice: string }
>;
export type AdminConditionKey = keyof typeof ADMIN_CONDITIONS;

/** Senha temporária para entrar numa conta (D-259). Só aparece uma vez. */
export const adminSupportPasswordSchema = z.object({
  email: z.string(),
  password: z.string().min(1),
  /** Até quando dá para entrar com ela. */
  expiresAt: instant,
  /** Quanto dura a sessão depois de entrar. */
  sessionMinutes: z.number().int().positive(),
  loginUrl: z.url(),
});
export type AdminSupportPassword = z.infer<typeof adminSupportPasswordSchema>;

export const adminApiRoutes = [
  { method: "POST", pathPattern: "/v1/admin/auth/login", schema: adminSessionSchema },
  { method: "POST", pathPattern: "/v1/admin/auth/logout", schema: ok },
  { method: "GET", pathPattern: "/v1/admin/auth/session", schema: adminSessionSchema },
  { method: "POST", pathPattern: "/v1/admin/auth/request-access", schema: ok },
  { method: "POST", pathPattern: "/v1/admin/auth/set-password", schema: adminSessionSchema },
  { method: "GET", pathPattern: "/v1/admin/overview", schema: adminOverviewSchema },
  { method: "GET", pathPattern: "/v1/admin/ai-usage", schema: adminAiUsageSchema },
  { method: "POST", pathPattern: "/v1/admin/ai-check", schema: adminAiCheckSchema },
  { method: "POST", pathPattern: "/v1/admin/ai-balance", schema: adminBalanceSchema },
  { method: "GET", pathPattern: "/v1/admin/health", schema: adminHealthSchema },
  { method: "GET", pathPattern: "/v1/admin/whatsapp", schema: adminWhatsappSchema },
  { method: "POST", pathPattern: "/v1/admin/whatsapp/platform/qr", schema: adminPlatformWhatsappSchema },
  { method: "GET", pathPattern: "/v1/admin/users", schema: adminUserListSchema },
  { method: "GET", pathPattern: "/v1/admin/users/:id", schema: adminUserDetailSchema },
  { method: "POST", pathPattern: "/v1/admin/users/:id/suspend", schema: ok },
  { method: "POST", pathPattern: "/v1/admin/users/:id/reactivate", schema: ok },
  { method: "POST", pathPattern: "/v1/admin/users/:id/sign-out", schema: ok },
  { method: "POST", pathPattern: "/v1/admin/users/:id/support-password", schema: adminSupportPasswordSchema },
  { method: "GET", pathPattern: "/v1/admin/features", schema: adminFeatureListSchema },
  { method: "POST", pathPattern: "/v1/admin/features/:id", schema: adminFeatureChangeResultSchema },
  { method: "GET", pathPattern: "/v1/admin/actions", schema: adminActionListSchema },
] as const;
