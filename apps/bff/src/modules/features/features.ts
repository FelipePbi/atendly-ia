import {
  FEATURE_KEYS,
  type FeatureKey,
  featureKeySchema,
} from "@avenly-ia/public-api-contract";
import type { FastifyRequest } from "fastify";

import { AppError } from "../../lib/errors.js";
import { getPrisma } from "../../lib/prisma.js";
import { currentTenantContext } from "../../lib/tenant-context.js";
import { materialize } from "../notifications/index.js";

/**
 * Funções liberadas por conta, pela área administrativa (D-248). Sem linha, a
 * função está desligada: conta nova e função nova nascem sem ela.
 */

export interface FeatureState {
  feature: FeatureKey;
  enabled: boolean;
  changedAt: Date | null;
  changedBy: string | null;
}

export async function featureEnabled(
  tenantId: string,
  feature: FeatureKey,
): Promise<boolean> {
  const row = await getPrisma().tenantFeature.findUnique({
    where: { tenantId_feature: { tenantId, feature } },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

/** Basta uma ligada: é o que vale para prêmios e para a área da cliente. */
export async function anyFeatureEnabled(
  tenantId: string,
  anyOf: readonly FeatureKey[],
): Promise<boolean> {
  const on = await Promise.all(
    anyOf.map((feature) => featureEnabled(tenantId, feature)),
  );
  return on.includes(true);
}

/** Todas as funções conhecidas, com a situação desta conta. */
export async function featureStates(tenantId: string): Promise<FeatureState[]> {
  const rows = await getPrisma().tenantFeature.findMany({
    where: { tenantId },
  });
  return FEATURE_KEYS.map((feature) => {
    const row = rows.find((item) => item.feature === feature);
    return {
      feature,
      enabled: row?.enabled === true,
      changedAt: row?.changedAt ?? null,
      changedBy: row?.changedBy ?? null,
    };
  });
}

/** Quem tem o quê, por negócio. Só para a área administrativa. */
export async function enabledByTenant(): Promise<Map<string, FeatureKey[]>> {
  const rows = await getPrisma().tenantFeature.findMany({
    where: { enabled: true },
    select: { tenantId: true, feature: true },
  });
  const found = new Map<string, FeatureKey[]>();
  for (const row of rows) {
    const feature = featureKeySchema.safeParse(row.feature);
    if (!feature.success) continue;
    found.set(row.tenantId, [...(found.get(row.tenantId) ?? []), feature.data]);
  }
  return found;
}

/** A agenda responde com a conta travada: mais folga que o padrão de 5 s. */
const CHANGE_LIMITS = { maxWait: 15_000, timeout: 20_000 };

/**
 * Liga ou desliga uma função de uma conta. Quem mais precisa saber
 * (`project`) é avisado antes: se não responder, nada muda aqui, e a tela não
 * diz que mudou. A profissional recebe o aviso na mesma transação. Repetir o
 * que já vale não faz nada.
 */
export async function setFeature(input: {
  tenantId: string;
  userId: string;
  feature: FeatureKey;
  enabled: boolean;
  adminEmail: string;
  project: (tenantId: string, enabled: boolean) => Promise<void>;
}): Promise<"changed" | "unchanged"> {
  const { tenantId, feature, enabled } = input;
  return getPrisma().$transaction(async (transaction) => {
    // Uma mudança por vez nesta conta: "ligar" e "desligar" quase juntos, ou
    // dois toques, deixavam a agenda com um valor e o app com outro.
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${tenantId}:feature:${feature}`}))`;
    const current = await transaction.tenantFeature.findUnique({
      where: { tenantId_feature: { tenantId, feature } },
      select: { enabled: true },
    });
    if ((current?.enabled ?? false) === enabled) return "unchanged";
    await input.project(tenantId, enabled);
    const changedAt = new Date();
    const data = { enabled, changedAt, changedBy: input.adminEmail };
    await transaction.tenantFeature.upsert({
      where: { tenantId_feature: { tenantId, feature } },
      create: { tenantId, feature, ...data },
      update: data,
    });
    const action = await transaction.platformAdminAction.create({
      data: {
        adminEmail: input.adminEmail,
        action: enabled ? "feature.enabled" : "feature.disabled",
        targetUserId: input.userId,
        detail: feature,
      },
    });
    await materialize(transaction, tenantId, [
      {
        kind: enabled ? "FEATURE_ENABLED" : "FEATURE_DISABLED",
        dedupeKey: `FEATURE:change:${action.id}`,
        subjectId: null,
        occurredAt: changedAt,
        payload: { feature },
      },
    ]);
    return "changed";
  }, CHANGE_LIMITS);
}

/**
 * Guarda de rota: sem a função, a rota não existe. A recusa não conta que há
 * algo ali. Vem depois de `requireTenantContext`.
 */
export function requireFeature(...anyOf: [FeatureKey, ...FeatureKey[]]) {
  return async (request: FastifyRequest): Promise<void> => {
    const { tenantId } = currentTenantContext(request);
    if (!(await anyFeatureEnabled(tenantId, anyOf))) {
      throw new AppError("NOT_FOUND", "Route not found.", 404);
    }
  };
}
