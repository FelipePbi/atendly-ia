"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { Notification } from "@/data";
import { notificationCopy } from "@/features/notifications/notificationViews";
import { Icon, type IconName } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useLiveRefresh } from "@/shared/runtime/useLiveRefresh";

const KINDS: Partial<Record<Notification["kind"], IconName>> = {
  CUSTOMER_CANCELLED: "x",
  CUSTOMER_CONFIRMED: "check",
  CUSTOMER_RESCHEDULED: "calendar",
};
const SHOWN = 4;

/**
 * O que as clientes confirmaram, remarcaram ou cancelaram pela IA (D-238):
 * os avisos não lidos da central, à vista no Início. "Já vi"
 * é a mesma leitura de lá, então nada aparece como novo em dois lugares.
 */
export function CustomerNews({ onRead }: { onRead: () => void }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useLiveRefresh(refresh);

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() =>
        getProductServices().notifications.list(
          { limit: 50, unread: true },
          controller.signal,
        ),
      )
      .then((list) => {
        if (controller.signal.aborted) return;
        setItems(list.items.filter((item) => item.kind in KINDS));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [reload]);

  if (items.length === 0) return null;
  const hidden = items.length - SHOWN;

  async function markSeen() {
    setBusy(true);
    try {
      await getProductServices().notifications.markRead({
        ids: items.map((item) => item.id),
      });
      setItems([]);
      onRead();
    } catch {
      // Continua à vista; a próxima leitura diz a verdade.
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="customer-news-heading"
      className="card dashboard-card customer-news"
    >
      <header className="dashboard-card-head">
        <h2 id="customer-news-heading">Novidades das clientes</h2>
        <button
          className="customer-news-seen"
          disabled={busy}
          onClick={() => void markSeen()}
          type="button"
        >
          Já vi
        </button>
      </header>
      <ul>
        {items.slice(0, SHOWN).map((item) => {
          const copy = notificationCopy(item);
          return (
            <li key={item.id}>
              <Link
                className="customer-news-row"
                href={copy.href ?? "/notificacoes"}
              >
                <span
                  aria-hidden="true"
                  className={`customer-news-icon is-${item.kind.toLowerCase().replace("customer_", "")}`}
                >
                  <Icon name={KINDS[item.kind] ?? "check"} />
                </span>
                <span>{copy.description}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <Link className="dashboard-link" href="/notificacoes">
          Ver mais {hidden}
        </Link>
      )}
    </section>
  );
}
