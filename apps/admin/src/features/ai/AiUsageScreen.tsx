"use client";

import type { AdminAiUsage } from "@avenly-ia/public-api-contract";
import Link from "next/link";
import { useState } from "react";

import { checkAi } from "@/lib/api";
import { USAGE_KINDS } from "@/lib/copy";
import {
  formatCompact,
  formatCount,
  formatDateTime,
  formatDuration,
  formatMs,
  formatPercent,
  formatUsd,
  formatUsdAxis,
  plural,
} from "@/lib/format";
import { useHref, usePeriod } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Chart, Ranking } from "@/ui/Chart";
import { Empty, Page, Section } from "@/ui/Page";
import { Stat } from "@/ui/Stat";

import { BalanceCard } from "./BalanceCard";

export function AiUsageScreen() {
  const { period } = usePeriod();
  const href = useHref();
  const live = useLive<AdminAiUsage>("/v1/admin/ai-usage", period);
  return (
    <Page
      live={live}
      readAt={(data) => data.generatedAt}
      subtitle="Quanto a IA responde, quanto custa e se há saldo para continuar"
      title="Consumo da IA"
    >
      {(data) => {
        const { totals, previous } = data;
        const tokens = totals.inputTokens + totals.outputTokens;
        return (
          <>
            <div className="adm-grid">
              <BalanceCard balance={data.balance} onChanged={live.refresh} />
              <ConnectionCheck onChecked={live.refresh} />
            </div>
            <div className="adm-stats is-six">
              <Stat
                goodWhen="none"
                label="Custo"
                previous={previous.costUsd}
                text={formatUsd(totals.costUsd)}
                value={totals.costUsd}
              />
              <Stat
                hint={`Em ${plural(totals.aiConversations, "conversa", "conversas")}`}
                label="Mensagens da IA"
                previous={previous.aiReplies}
                text={formatCompact(totals.aiReplies)}
                value={totals.aiReplies}
              />
              <Stat
                hint={`${plural(totals.calls, "chamada", "chamadas")} à OpenAI`}
                label="Custo por mensagem"
                text={
                  totals.aiReplies
                    ? formatUsd(totals.costUsd / totals.aiReplies)
                    : "—"
                }
              />
              <Stat
                hint={
                  totals.inputTokens
                    ? `${formatPercent(totals.cachedInputTokens / totals.inputTokens, 0)} da entrada veio do cache, mais barato`
                    : undefined
                }
                label="Tokens"
                text={formatCompact(tokens)}
              />
              <Stat
                hint={
                  totals.latencyP95Ms
                    ? `95% em até ${formatMs(totals.latencyP95Ms)}`
                    : undefined
                }
                label="Tempo do modelo"
                text={totals.latencyP50Ms ? formatMs(totals.latencyP50Ms) : "—"}
              />
              <Stat
                hint={
                  totals.calls
                    ? `${formatPercent(totals.errors / totals.calls)} das chamadas`
                    : undefined
                }
                label="Chamadas com erro"
                text={formatCount(totals.errors)}
              />
            </div>
            <div className="adm-grid">
              <Section title="Custo no período" wide>
                <Chart
                  axisFormat={formatUsdAxis}
                  bucket={data.period.bucket}
                  empty="Nenhum gasto no período."
                  format={formatUsd}
                  points={data.series}
                  series={[{ key: "costUsd", label: "Custo" }]}
                  title="Custo no período"
                />
              </Section>
              <Section title="Mensagens da IA">
                <Chart
                  bucket={data.period.bucket}
                  empty="A IA não respondeu no período."
                  points={data.series}
                  series={[{ key: "aiReplies", label: "Mensagens da IA" }]}
                  title="Mensagens da IA"
                />
              </Section>
              <Section title="Em que a IA gasta">
                <Ranking
                  empty="Nenhum consumo no período."
                  format={formatUsd}
                  items={data.byKind.map((row) => ({
                    key: row.kind,
                    label: USAGE_KINDS[row.kind] ?? row.kind,
                    value: row.costUsd,
                    detail:
                      row.kind === "AUDIO"
                        ? `${plural(row.calls, "áudio", "áudios")}, ${formatDuration(row.audioSeconds)}`
                        : plural(row.calls, "chamada", "chamadas"),
                  }))}
                />
              </Section>
              <Section title="Por modelo" wide>
                {data.byModel.length === 0 ? (
                  <Empty>Nenhuma chamada no período.</Empty>
                ) : (
                  <div className="adm-table-scroll" tabIndex={0}>
                    <table className="adm-table adm-stack">
                      <thead>
                        <tr>
                          <th scope="col">Modelo</th>
                          <th className="is-number" scope="col">
                            Chamadas
                          </th>
                          <th className="is-number" scope="col">
                            Erros
                          </th>
                          <th className="is-number" scope="col">
                            Tokens lidos
                          </th>
                          <th className="is-number" scope="col">
                            Tokens escritos
                          </th>
                          <th className="is-number" scope="col">
                            Custo
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.byModel.map((row) => (
                          <tr key={`${row.provider}/${row.model}`}>
                            <th scope="row">{row.model}</th>
                            <td className="is-number" data-label="Chamadas">
                              {formatCount(row.calls)}
                            </td>
                            <td className="is-number" data-label="Erros">
                              {formatCount(row.errors)}
                            </td>
                            <td className="is-number" data-label="Tokens lidos">
                              {formatCompact(row.inputTokens)}
                            </td>
                            <td
                              className="is-number"
                              data-label="Tokens escritos"
                            >
                              {formatCompact(row.outputTokens)}
                            </td>
                            <td className="is-number" data-label="Custo">
                              {row.unpriced > 0
                                ? "Sem preço"
                                : formatUsd(row.costUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>
              <Section title="Quem mais consome" wide>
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
                    detail: plural(
                      account.aiReplies,
                      "mensagem da IA",
                      "mensagens da IA",
                    ),
                  }))}
                />
              </Section>
            </div>
            <p className="adm-note">
              {data.costTrackedSince
                ? `Medido desde ${formatDateTime(data.costTrackedSince)}, com o preço de tabela da OpenAI no dia de cada chamada. `
                : "Nenhuma chamada medida ainda. "}
              {totals.unpriced > 0
                ? `${plural(totals.unpriced, "chamada ficou", "chamadas ficaram")} fora do custo: o modelo não tem preço cadastrado. `
                : ""}
              O valor cobrado de verdade está no painel da OpenAI.
            </p>
          </>
        );
      }}
    </Page>
  );
}

function ConnectionCheck({ onChecked }: { onChecked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const check = await checkAi();
      setResult(
        check.ok
          ? {
              ok: true,
              text: `${check.model} respondeu em ${formatMs(check.latencyMs)}. A chave vale e há crédito.`,
            }
          : { ok: false, text: checkFailure(check.errorCode) },
      );
      onChecked();
    } catch (error) {
      setResult({
        ok: false,
        text: error instanceof Error ? error.message : "O teste falhou.",
      });
    }
    setBusy(false);
  }
  return (
    <Section
      hint="Faz uma chamada mínima ao modelo de verdade. Custa menos de um centésimo de centavo."
      title="A OpenAI está respondendo?"
    >
      <button
        aria-busy={busy || undefined}
        className="btn btn-secondary"
        disabled={busy}
        onClick={() => void run()}
        type="button"
      >
        {busy && <span aria-hidden="true" className="spinner" />}
        <span>{busy ? "Testando…" : "Testar agora"}</span>
      </button>
      <p
        className={
          result ? `adm-check ${result.ok ? "is-good" : "is-bad"}` : "sr-only"
        }
        role="status"
      >
        {result?.text}
      </p>
    </Section>
  );
}

function checkFailure(code: string | null): string {
  if (
    code === "insufficient_quota" ||
    code === "credit_balance_exhausted" ||
    code === "billing_hard_limit_reached"
  ) {
    return "A OpenAI recusou por falta de crédito. A IA está parada até você adicionar saldo.";
  }
  if (code === "invalid_api_key" || code === "http_401") {
    return "A OpenAI recusou a chave. Confira OPENAI_API_KEY no servidor.";
  }
  return `A OpenAI não respondeu como esperado (${code ?? "sem código"}).`;
}
