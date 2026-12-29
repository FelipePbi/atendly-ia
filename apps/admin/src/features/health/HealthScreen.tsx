"use client";

import type { AdminHealth, AdminService } from "@avenly-ia/public-api-contract";
import clsx from "clsx";
import type { ReactNode } from "react";

import {
  conditionCopy,
  SERVICE_NAMES,
  SERVICE_ROLES,
  WORKER_NAMES,
} from "@/lib/copy";
import {
  bucketLabel,
  formatBytes,
  formatCount,
  formatDateTime,
  formatDuration,
  formatMs,
  formatPercent,
  formatUptime,
  plural,
} from "@/lib/format";
import { usePeriod } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Badge, type BadgeTone } from "@/ui/Badge";
import { Empty, Page, Section } from "@/ui/Page";

const STATUS: Record<
  AdminService["status"],
  { label: string; tone: BadgeTone }
> = {
  UP: { label: "No ar", tone: "success" },
  DOWN: { label: "Fora do ar", tone: "danger" },
  UNKNOWN: { label: "Desconhecido", tone: "neutral" },
};

export function HealthScreen() {
  const { period } = usePeriod();
  const live = useLive<AdminHealth>("/v1/admin/health", period);
  return (
    <Page
      live={live}
      readAt={(data) => data.checkedAt}
      subtitle="Cada serviço agora e quanto tempo ficou no ar no período"
      title="Saúde"
    >
      {(data) => (
        <>
          {!data.monitorEnabled && (
            <div className="alert alert-info">
              <p className="alert-text">
                O vigia está desligado neste ambiente: a tela mostra o agora,
                sem histórico nem aviso por e-mail.
              </p>
            </div>
          )}
          <div className="adm-services">
            {data.services.map((service) => (
              <ServiceCard
                bucket={data.period.bucket}
                key={service.service}
                service={service}
              />
            ))}
          </div>
          <div className="adm-grid">
            <Section hint="Agora" title="Filas">
              <Facts
                rows={[
                  [
                    "Mensagens esperando a IA",
                    data.queues.inbox && formatCount(data.queues.inbox.pending),
                  ],
                  [
                    "Paradas há mais de 10 minutos",
                    data.queues.inbox && (
                      <Alarm value={data.queues.inbox.stuck} />
                    ),
                  ],
                  [
                    "Que a IA não conseguiu tratar em 24 h",
                    data.queues.inbox && (
                      <Alarm value={data.queues.inbox.failed24h} />
                    ),
                  ],
                  [
                    "Envios que falharam em 24 h",
                    data.queues.failedMessages24h !== null && (
                      <Alarm value={data.queues.failedMessages24h} />
                    ),
                  ],
                  [
                    "Lembretes das próximas 24 h",
                    data.queues.reminders &&
                      formatCount(data.queues.reminders.next24h),
                  ],
                  [
                    "Lembretes atrasados",
                    data.queues.reminders && (
                      <Alarm value={data.queues.reminders.late} />
                    ),
                  ],
                ]}
              />
            </Section>
            <Section hint="Agora" title="IA">
              {data.ai ? (
                <Facts
                  rows={[
                    ["Modelo da conversa", data.ai.model],
                    ["Modelo de áudio", data.ai.transcriptionModel],
                    [
                      "Modelo reserva",
                      data.ai.fallbackModel ?? "Nenhum: sem crédito, a IA para",
                    ],
                    [
                      "Última resposta certa",
                      data.ai.lastOkAt
                        ? formatDateTime(data.ai.lastOkAt)
                        : "Nenhuma medida ainda",
                    ],
                    [
                      "Último erro",
                      data.ai.lastErrorAt
                        ? `${formatDateTime(data.ai.lastErrorAt)} (${data.ai.lastErrorCode})`
                        : "Nenhum",
                    ],
                    [
                      "Quem recebe resposta",
                      data.ai.replyOnlyPhones > 0
                        ? `Só ${plural(data.ai.replyOnlyPhones, "número de teste", "números de teste")}`
                        : "Todas as clientes",
                    ],
                  ]}
                />
              ) : (
                <Empty>O serviço de IA não respondeu.</Empty>
              )}
            </Section>
            <Section hint="Agora" title="Servidor">
              <Facts rows={hostRows(data.host)} />
            </Section>
            <Section hint="O que roda sozinho" title="Rotinas">
              <Facts
                rows={data.workers.map((worker) => [
                  WORKER_NAMES[worker.key] ?? worker.key,
                  <Badge
                    key={worker.key}
                    label={worker.enabled ? "Ligada" : "Desligada"}
                    tone={worker.enabled ? "success" : "neutral"}
                  />,
                ])}
              />
            </Section>
            <Section
              hint={
                data.alertEmails
                  ? "Você recebe um e-mail quando um problema começa e outro quando termina."
                  : "O aviso por e-mail está desligado neste ambiente."
              }
              title="Problemas no período"
              wide
            >
              <Incidents items={data.incidents} />
            </Section>
          </div>
        </>
      )}
    </Page>
  );
}

function ServiceCard({
  bucket,
  service,
}: {
  bucket: AdminHealth["period"]["bucket"];
  service: AdminService;
}) {
  const status = STATUS[service.status];
  const checked = service.history.some((point) => point.checks > 0);
  return (
    <section className="card adm-card adm-service">
      <header className="adm-card-head">
        <div>
          <h2>{SERVICE_NAMES[service.service]}</h2>
          <p>{SERVICE_ROLES[service.service]}</p>
        </div>
        <Badge label={status.label} tone={status.tone} />
      </header>
      {checked ? (
        <>
          <div
            aria-label={`Disponibilidade de ${SERVICE_NAMES[service.service]}: ${service.uptime === null ? "sem dados" : formatUptime(service.uptime)}`}
            className="adm-uptime"
            role="img"
          >
            {service.history.map((point) => (
              <span
                className={clsx(
                  point.checks === 0
                    ? "is-empty"
                    : point.failures === 0
                      ? "is-up"
                      : point.failures === point.checks
                        ? "is-down"
                        : "is-partial",
                )}
                key={point.bucket}
                title={`${bucketLabel(point.bucket, bucket, true)}: ${
                  point.checks === 0
                    ? "sem verificação"
                    : `${formatUptime(1 - point.failures / point.checks)} no ar`
                }`}
              />
            ))}
          </div>
          <p className="adm-stat-hint">
            {service.uptime !== null && `${formatUptime(service.uptime)} no ar`}
            {service.averageLatencyMs !== null &&
              ` · responde em ${formatMs(service.averageLatencyMs)}`}
          </p>
        </>
      ) : (
        <p className="adm-stat-hint">Sem histórico no período.</p>
      )}
      {(service.process || service.database) && (
        <Facts
          rows={[
            ...(service.latencyMs !== null
              ? [["Resposta agora", formatMs(service.latencyMs)] as Fact]
              : []),
            ...(service.process
              ? ([
                  ["Ligado há", formatDuration(service.process.uptimeSeconds)],
                  ["Memória", formatBytes(service.process.memoryBytes)],
                ] as Fact[])
              : []),
            ...(service.database
              ? ([
                  [
                    "Banco",
                    `${formatBytes(service.database.sizeBytes)}, ${plural(service.database.connections, "conexão", "conexões")}`,
                  ],
                ] as Fact[])
              : []),
          ]}
        />
      )}
    </section>
  );
}

type Fact = [label: string, value: ReactNode];

function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl className="adm-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value === null || value === false ? "Sem resposta" : value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Alarm({ value }: { value: number }) {
  return value === 0 ? (
    <>0</>
  ) : (
    <Badge label={formatCount(value)} tone="danger" />
  );
}

function hostRows(host: AdminHealth["host"]): Fact[] {
  const memoryUsed = 1 - host.memoryFreeBytes / host.memoryTotalBytes;
  const disk =
    host.diskTotalBytes && host.diskFreeBytes !== null
      ? `${formatBytes(host.diskFreeBytes)} livres de ${formatBytes(host.diskTotalBytes)}`
      : null;
  return [
    ["Disco", disk],
    [
      "Memória",
      `${formatPercent(memoryUsed, 0)} em uso de ${formatBytes(host.memoryTotalBytes)}`,
    ],
    [
      "Carga do processador",
      `${host.loadAverage.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} para ${plural(host.cpus, "núcleo", "núcleos")}`,
    ],
  ];
}

function Incidents({ items }: { items: AdminHealth["incidents"] }) {
  if (items.length === 0) return <Empty>Nenhum problema no período.</Empty>;
  return (
    <ul className="adm-timeline">
      {items.map((item) => (
        <li key={item.id}>
          <Badge
            label={item.closedAt ? "Resolvido" : "Aberto"}
            tone={item.closedAt ? "neutral" : "danger"}
          />
          <div>
            <strong>{conditionCopy(item.key).title}</strong>
            <span className="adm-stat-hint">
              {item.detail ? `${item.detail} ` : ""}
              Começou em {formatDateTime(item.openedAt)}
              {item.closedAt &&
                ` e durou ${formatDuration((Date.parse(item.closedAt) - Date.parse(item.openedAt)) / 1_000)}`}
              .
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
