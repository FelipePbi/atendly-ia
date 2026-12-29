"use client";

import type { AdminOverview } from "@avenly-ia/public-api-contract";
import Link from "next/link";

import { conditionCopy, conditionHref } from "@/lib/copy";
import {
  formatAgo,
  formatCompact,
  formatCount,
  formatDateTime,
  formatPercent,
  formatUsd,
  formatUsdAxis,
  plural,
} from "@/lib/format";
import { useHref, usePeriod } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Chart, Ranking } from "@/ui/Chart";
import { Icon } from "@/ui/Icon";
import { Page, Section } from "@/ui/Page";
import { Stat } from "@/ui/Stat";

const FUNNEL: Record<AdminOverview["funnel"][number]["step"], string> = {
  REGISTERED: "Criaram a conta",
  ONBOARDED: "Terminaram o cadastro",
  WHATSAPP: "WhatsApp conectado agora",
  AI_ON: "IA ligada agora",
  AI_BOOKED: "Já tiveram horário marcado pela IA",
};

export function OverviewScreen() {
  const { period } = usePeriod();
  const href = useHref();
  const live = useLive<AdminOverview>("/v1/admin/overview", period);
  return (
    <Page
      live={live}
      readAt={(data) => data.generatedAt}
      subtitle="Como a Avenly está agora e o que mudou no período"
      title="Visão geral"
    >
      {(data) => {
        const { totals, previous } = data;
        const costPerConversation = totals.aiConversations
          ? totals.costUsd / totals.aiConversations
          : null;
        return (
          <>
            <Attention items={data.attention} />
            <div className="adm-stats">
              <Stat
                hint={
                  data.accounts.suspended > 0
                    ? plural(data.accounts.suspended, "inativo", "inativos")
                    : undefined
                }
                href={href("/usuarios")}
                label="Usuários cadastrados"
                text={formatCount(data.accounts.total)}
              />
              <Stat
                hint="Abriram o app no período"
                label="Usuários ativos"
                previous={previous.activeUsers}
                text={formatCount(totals.activeUsers)}
                value={totals.activeUsers}
              />
              <Stat
                hint={`Em ${plural(totals.aiConversations, "conversa", "conversas")}`}
                label="Mensagens da IA"
                previous={previous.aiReplies}
                text={formatCompact(totals.aiReplies)}
                value={totals.aiReplies}
              />
              <Stat
                goodWhen="none"
                hint={
                  costPerConversation === null
                    ? undefined
                    : `${formatUsd(costPerConversation)} por conversa`
                }
                href={href("/ia")}
                label="Custo da IA"
                previous={previous.costUsd}
                text={formatUsd(totals.costUsd)}
                value={totals.costUsd}
              />
              <Stat
                hint={`${formatCount(totals.bookedByOwner)} pela profissional`}
                label="Horários marcados pela IA"
                previous={previous.bookedByAi}
                text={formatCount(totals.bookedByAi)}
                value={totals.bookedByAi}
              />
              <Stat
                hint={plural(totals.completed, "atendimento", "atendimentos")}
                label="Clientes atendidas"
                previous={previous.customersServed}
                text={formatCount(totals.customersServed)}
                value={totals.customersServed}
              />
              <Stat
                label="Usuários novos"
                previous={previous.newUsers}
                text={formatCount(totals.newUsers)}
                value={totals.newUsers}
              />
              <Stat
                goodWhen="down"
                hint={undelivered(totals)}
                label="Mensagens que não saíram"
                previous={previous.failed + previous.held}
                text={formatCount(totals.failed + totals.held)}
                value={totals.failed + totals.held}
              />
            </div>
            <div className="adm-grid">
              <Section
                hint="Escritas pela IA, pela profissional e pelos lembretes"
                title="Mensagens para as clientes"
                wide
              >
                <Chart
                  bucket={data.period.bucket}
                  empty="Nenhuma mensagem no período."
                  points={data.series}
                  series={[
                    { key: "aiReplies", label: "IA" },
                    { key: "owner", label: "Profissional" },
                    { key: "automated", label: "Lembretes e avisos" },
                  ]}
                  title="Mensagens para as clientes"
                />
              </Section>
              <Section hint="Só o que a plataforma mediu" title="Custo da IA">
                <Chart
                  axisFormat={formatUsdAxis}
                  bucket={data.period.bucket}
                  empty={
                    data.costTrackedSince
                      ? "Nenhum gasto no período."
                      : "Nenhuma chamada medida ainda. O custo aparece a partir da primeira."
                  }
                  format={formatUsd}
                  points={data.series}
                  series={[{ key: "costUsd", label: "Custo" }]}
                  title="Custo da IA"
                />
              </Section>
              <Section
                hint="Abriram o app em cada ponto"
                title="Usuários ativos"
              >
                <Chart
                  bucket={data.period.bucket}
                  empty="Ninguém abriu o app no período."
                  points={data.series}
                  series={[{ key: "activeUsers", label: "Usuários ativos" }]}
                  title="Usuários ativos"
                />
              </Section>
              <Section title="Horários marcados">
                <Chart
                  bucket={data.period.bucket}
                  empty="Nenhum horário marcado no período."
                  points={data.series}
                  series={[
                    { key: "bookedByAi", label: "IA" },
                    { key: "bookedByOwner", label: "Profissional" },
                  ]}
                  title="Horários marcados"
                />
              </Section>
              <Section
                hint="Todos os usuários, hoje, e a parte dos cadastrados"
                title="Do cadastro ao uso"
              >
                <Ranking
                  empty="Nenhum usuário ainda."
                  items={data.funnel.map(({ step, count }) => ({
                    key: step,
                    label: FUNNEL[step],
                    value: count,
                    aside:
                      step === "REGISTERED" || data.accounts.total === 0
                        ? undefined
                        : formatPercent(count / data.accounts.total, 0),
                  }))}
                />
              </Section>
              <Section title="Quem mais consome a IA" wide>
                <Ranking
                  empty="Nenhum consumo no período."
                  format={formatUsd}
                  items={data.topAccounts.map((account) => ({
                    key: account.userId,
                    label: (
                      <Link href={href(`/usuarios/${account.userId}`)}>
                        {account.businessName}
                      </Link>
                    ),
                    value: account.costUsd,
                    detail: `${plural(account.aiReplies, "mensagem da IA", "mensagens da IA")} em ${plural(account.conversations, "conversa", "conversas")}`,
                  }))}
                />
              </Section>
            </div>
            {data.costTrackedSince && (
              <p className="adm-note">
                O custo é medido desde {formatDateTime(data.costTrackedSince)}.
                O que foi gasto antes não aparece.
              </p>
            )}
          </>
        );
      }}
    </Page>
  );
}

function undelivered({ failed, held }: AdminOverview["totals"]): string {
  if (failed + held === 0) return "Falha no envio ou modo sandbox";
  return [
    failed > 0 && `${formatCount(failed)} com falha`,
    held > 0 && `${formatCount(held)} no modo sandbox`,
  ]
    .filter(Boolean)
    .join(", ");
}

function Attention({ items }: { items: AdminOverview["attention"] }) {
  const href = useHref();
  if (items.length === 0) {
    return (
      <div className="alert alert-success adm-all-good" role="status">
        <Icon name="check" />
        <p className="alert-text">
          Tudo funcionando. Nada pede sua atenção agora.
        </p>
      </div>
    );
  }
  return (
    <ul aria-label="Precisa de atenção" className="adm-attention">
      {items.map((item) => {
        const copy = conditionCopy(item.key);
        return (
          <li key={item.key}>
            <Link
              className={`alert ${item.severity === "critical" ? "alert-error" : "adm-alert-warning"}`}
              href={href(conditionHref(item.key))}
            >
              <Icon name="alert" />
              <span>
                <strong className="alert-title">{copy.title}</strong>
                <span className="alert-text">
                  {item.detail ? `${item.detail} ` : ""}
                  {copy.advice}
                  {item.since ? ` Começou ${formatAgo(item.since)}.` : ""}
                </span>
              </span>
              <Icon name="chevron-right" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
