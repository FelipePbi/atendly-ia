"use client";

import type { AdminUserDetail } from "@avenly-ia/public-api-contract";
import Link from "next/link";

import { USAGE_KINDS, USER_STATUS, WHATSAPP_STATUS } from "@/lib/copy";
import {
  formatAgo,
  formatCount,
  formatDateTime,
  formatDay,
  formatUsd,
  formatUsdAxis,
  plural,
} from "@/lib/format";
import { useHref, usePeriod } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Badge } from "@/ui/Badge";
import { Chart, Ranking } from "@/ui/Chart";
import { Icon } from "@/ui/Icon";
import { Page, Section } from "@/ui/Page";
import { Stat } from "@/ui/Stat";

import { ActionList } from "../actions/ActionList";
import { UserFlags } from "../flags/UserFlags";
import { ConnectionEvents } from "../whatsapp/WhatsappScreen";
import { LoyaltyTest } from "./LoyaltyTest";
import { UserActions } from "./UserActions";

export function UserScreen({ id }: { id: string }) {
  const { period } = usePeriod();
  const href = useHref();
  const live = useLive<AdminUserDetail>("/v1/admin/users/:id", period, id);
  const user = live.data?.user;
  return (
    <Page
      back={
        <Link className="adm-back" href={href("/usuarios")}>
          <Icon name="chevron-left" /> Usuários
        </Link>
      }
      live={live}
      readAt={(data) => data.generatedAt}
      subtitle={
        user ? [user.name, user.email].filter(Boolean).join(" · ") : "Usuário"
      }
      title={user?.businessName ?? "Usuário"}
    >
      {(data) => {
        const { usage } = data.user;
        return (
          <>
            <section className="card adm-card adm-user-card">
              <dl className="adm-user-facts">
                <div>
                  <dt>Situação</dt>
                  <dd>
                    <Badge {...USER_STATUS[data.user.status]} />
                  </dd>
                </div>
                <div>
                  <dt>WhatsApp</dt>
                  <dd>
                    <Badge {...WHATSAPP_STATUS[data.user.whatsapp]} />
                  </dd>
                </div>
                <div>
                  <dt>IA</dt>
                  <dd>{data.user.aiEnabled ? "Ligada" : "Desligada"}</dd>
                </div>
                <div>
                  <dt>Cadastro</dt>
                  <dd>{formatDay(data.user.createdAt)}</dd>
                </div>
                <div>
                  <dt>Último uso</dt>
                  <dd>
                    {data.user.lastSeenAt
                      ? formatAgo(data.user.lastSeenAt)
                      : "Nunca"}
                  </dd>
                </div>
                <div>
                  <dt>Clientes cadastradas</dt>
                  <dd>{formatCount(data.user.customers)}</dd>
                </div>
              </dl>
              {data.user.suspendedAt && (
                <p className="adm-check is-bad">
                  Inativo desde {formatDateTime(data.user.suspendedAt)}. Motivo:{" "}
                  {data.user.suspendedReason}
                </p>
              )}
              {data.deletionDueAt && (
                <p className="adm-check is-bad">
                  A própria pessoa pediu para excluir a conta. Ela some de vez
                  em {formatDateTime(data.deletionDueAt)}.
                </p>
              )}
              <UserActions
                activeSessions={data.activeSessions}
                onChanged={live.refresh}
                user={data.user}
              />
            </section>
            <Section
              hint="O que aparece no app desta pessoa. Mudar aqui avisa ela"
              title="Funções"
            >
              <UserFlags
                account={{
                  businessName: data.user.businessName,
                  userId: data.user.id,
                }}
                features={data.features}
                onChanged={live.refresh}
              />
            </Section>
            {data.loyalty && <LoyaltyTest data={data.loyalty} />}
            <div className="adm-stats is-six">
              <Stat
                hint={plural(
                  usage.calls,
                  "chamada à OpenAI",
                  "chamadas à OpenAI",
                )}
                label="Custo da IA"
                text={formatUsd(usage.costUsd)}
              />
              <Stat
                hint={`Em ${plural(usage.aiConversations, "conversa", "conversas")}`}
                label="Mensagens da IA"
                text={formatCount(usage.aiReplies)}
              />
              <Stat
                hint={`${formatCount(usage.owner)} da profissional, ${formatCount(usage.automated)} automáticas`}
                label="Mensagens para as clientes"
                text={formatCount(
                  usage.aiReplies + usage.owner + usage.automated,
                )}
              />
              <Stat
                hint={`De ${plural(usage.conversations, "conversa", "conversas")}`}
                label="Mensagens recebidas"
                text={formatCount(usage.inbound)}
              />
              <Stat
                hint={plural(usage.completed, "atendimento", "atendimentos")}
                label="Clientes atendidas"
                text={formatCount(usage.customersServed)}
              />
              <Stat
                hint={`${formatCount(usage.bookedByOwner)} pela profissional`}
                label="Horários marcados pela IA"
                text={formatCount(usage.bookedByAi)}
              />
            </div>
            <div className="adm-grid">
              <Section title="Mensagens para as clientes" wide>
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
              <Section title="Custo da IA">
                <Chart
                  axisFormat={formatUsdAxis}
                  bucket={data.period.bucket}
                  empty="Nenhum gasto no período."
                  format={formatUsd}
                  points={data.series}
                  series={[{ key: "costUsd", label: "Custo" }]}
                  title="Custo da IA"
                />
              </Section>
              <Section title="Clientes atendidas">
                <Chart
                  bucket={data.period.bucket}
                  empty="Nenhum atendimento no período."
                  points={data.series}
                  series={[
                    { key: "customersServed", label: "Clientes atendidas" },
                  ]}
                  title="Clientes atendidas"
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
                    detail: plural(row.calls, "chamada", "chamadas"),
                  }))}
                />
              </Section>
              <Section title="Conexão do WhatsApp">
                <ConnectionEvents events={data.events} />
              </Section>
              <Section
                hint="As últimas 20, em qualquer período"
                title="O que a administração fez"
                wide
              >
                <ActionList
                  empty="Nenhuma ação neste usuário."
                  items={data.actions}
                />
              </Section>
            </div>
          </>
        );
      }}
    </Page>
  );
}
