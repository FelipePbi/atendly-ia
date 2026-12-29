"use client";

import type {
  AdminConnectionEvent,
  AdminPlatformWhatsapp,
  AdminWhatsapp,
} from "@avenly-ia/public-api-contract";
import Link from "next/link";
import { useState } from "react";

import { connectionEvent, WHATSAPP_STATUS } from "@/lib/copy";
import { formatDateTime } from "@/lib/format";
import { useHref, usePeriod } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Badge, type BadgeTone } from "@/ui/Badge";
import { Empty, Page, Section } from "@/ui/Page";

import { PlatformQrDialog } from "./PlatformQrDialog";

const PLATFORM: Record<
  AdminPlatformWhatsapp["state"],
  { label: string; tone: BadgeTone; text: string }
> = {
  CONNECTED: {
    label: "Conectado",
    tone: "success",
    text: "Usuários novos conseguem fazer o teste da IA.",
  },
  DISCONNECTED: {
    label: "Desconectado",
    tone: "danger",
    text: "Usuários novos não conseguem fazer o teste da IA. Leia o QR code para voltar.",
  },
  WRONG_NUMBER: {
    label: "Número errado",
    tone: "danger",
    text: "Outro celular leu o QR code. No WhatsApp dele, remova o aparelho conectado e leia de novo com o número certo.",
  },
  UNAVAILABLE: {
    label: "Sem resposta",
    tone: "warning",
    text: "Não deu para saber agora. Veja a conexão com o WhatsApp em Saúde.",
  },
  NOT_CONFIGURED: {
    label: "Não configurado",
    tone: "neutral",
    text: "Faltam as variáveis PLATFORM_WHATSAPP_* neste ambiente.",
  },
};

export function WhatsappScreen() {
  const { period } = usePeriod();
  const href = useHref();
  const live = useLive<AdminWhatsapp>("/v1/admin/whatsapp", period);
  const [connecting, setConnecting] = useState(false);
  return (
    <Page
      live={live}
      readAt={(data) => data.checkedAt}
      subtitle="O número oficial da Avenly e o de cada usuário"
      title="WhatsApp"
    >
      {(data) => {
        const platform = PLATFORM[data.platform.state];
        const canConnect = data.platform.state === "DISCONNECTED";
        return (
          <>
            <Section
              action={<Badge label={platform.label} tone={platform.tone} />}
              hint={
                data.platform.expectedEnding
                  ? `Final ${data.platform.expectedEnding}`
                  : undefined
              }
              title="Número oficial da Avenly"
            >
              <p className="adm-platform-text">{platform.text}</p>
              {canConnect && (
                <div className="adm-actions">
                  <button
                    className="btn btn-primary"
                    onClick={() => setConnecting(true)}
                    type="button"
                  >
                    Ler QR code
                  </button>
                </div>
              )}
            </Section>
            <div className="adm-grid">
              <Section hint="Agora" title="Número dos usuários" wide>
                {data.accounts.length === 0 ? (
                  <Empty>Nenhum usuário conectou o WhatsApp ainda.</Empty>
                ) : (
                  <div className="adm-table-scroll">
                    <table className="adm-table adm-stack">
                      <thead>
                        <tr>
                          <th scope="col">Negócio</th>
                          <th scope="col">Número</th>
                          <th scope="col">Conexão</th>
                          <th scope="col">IA</th>
                          <th scope="col">Vinculado em</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.accounts.map((account) => (
                          <tr key={account.userId}>
                            <th scope="row">
                              <Link href={href(`/usuarios/${account.userId}`)}>
                                {account.businessName}
                              </Link>
                            </th>
                            <td data-label="Número">
                              {account.phoneEnding
                                ? `Final ${account.phoneEnding}`
                                : "—"}
                            </td>
                            <td data-label="Conexão">
                              <Badge {...WHATSAPP_STATUS[account.status]} />
                            </td>
                            <td data-label="IA">
                              {account.aiEnabled ? "Ligada" : "Desligada"}
                            </td>
                            <td data-label="Vinculado em">
                              {account.connectedAt
                                ? formatDateTime(account.connectedAt)
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>
              <Section
                hint="Guardado por 90 dias"
                title="Quedas e voltas no período"
                wide
              >
                <ConnectionEvents events={data.events} />
              </Section>
            </div>
            {connecting && (
              <PlatformQrDialog
                ending={data.platform.expectedEnding}
                onClose={() => {
                  setConnecting(false);
                  live.refresh();
                }}
              />
            )}
          </>
        );
      }}
    </Page>
  );
}

export function ConnectionEvents({
  events,
}: {
  events: AdminConnectionEvent[];
}) {
  if (events.length === 0) return <Empty>Nenhuma mudança no período.</Empty>;
  return (
    <ul className="adm-timeline">
      {events.map((item) => {
        const { label, tone } = connectionEvent(item.event);
        return (
          <li key={item.id}>
            <Badge label={label} tone={tone} />
            <div>
              <strong>
                {item.platform ? "Número oficial da Avenly" : item.businessName}
              </strong>
              <span className="adm-stat-hint">
                {formatDateTime(item.createdAt)}
                {item.reason ? ` · ${item.reason.slice(0, 160)}` : ""}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
