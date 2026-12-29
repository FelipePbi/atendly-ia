"use client";

import {
  type AdminAction,
  type FeatureKey,
  FEATURES,
} from "@avenly-ia/public-api-contract";
import Link from "next/link";

import { ACTION_NAMES } from "@/lib/copy";
import { formatDateTime } from "@/lib/format";
import { useHref } from "@/lib/period";
import { Empty } from "@/ui/Page";

export function ActionList({
  empty,
  items,
  linked = false,
}: {
  empty: string;
  items: AdminAction[];
  linked?: boolean;
}) {
  const href = useHref();
  if (items.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="adm-timeline is-plain">
      {items.map((item) => (
        <li key={item.id}>
          <div>
            <strong>
              {ACTION_NAMES[item.action] ?? item.action}
              {linked && item.targetUserId && (
                <>
                  {": "}
                  {item.targetName ? (
                    <Link href={href(`/usuarios/${item.targetUserId}`)}>
                      {item.targetName}
                    </Link>
                  ) : (
                    "conta apagada"
                  )}
                </>
              )}
            </strong>
            {item.detail && <span>{actionDetail(item)}</span>}
            <span className="adm-stat-hint">
              {item.adminEmail} · {formatDateTime(item.createdAt)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function actionDetail({ action, detail }: AdminAction): string {
  if (action === "user.suspended") return `Motivo: ${detail}`;
  if (action === "ai.balance_informed") {
    return `US$ ${detail?.replace(".", ",")}`;
  }
  if (action.startsWith("feature.")) {
    return FEATURES[detail as FeatureKey]?.name ?? detail ?? "";
  }
  return action === "ai.checked" ? `Recusado: ${detail}` : (detail ?? "");
}
