"use client";

import {
  ADMIN_FEATURE_ACCOUNTS_MAX,
  type AdminFeatureList,
  FEATURE_KEYS,
  type FeatureKey,
  FEATURES,
} from "@avenly-ia/public-api-contract";
import Link from "next/link";
import { useState } from "react";

import { USER_STATUS } from "@/lib/copy";
import { useHref } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Badge } from "@/ui/Badge";
import { Icon } from "@/ui/Icon";
import { Empty, Page, Section } from "@/ui/Page";

import { FlagDialog, type FlagRequest } from "./FlagDialog";

type Account = AdminFeatureList["accounts"][number];

const NO_FILTERS = {};
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** Quem vê cada função do app (D-248). */
export function FlagsScreen() {
  const live = useLive<AdminFeatureList>("/v1/admin/features", NO_FILTERS);
  return (
    <Page
      live={live}
      period={false}
      readAt={(data) => data.generatedAt}
      subtitle="Escolha quem vê cada função. A mudança chega ao app sozinha, e a área da cliente existe com qualquer uma ligada"
      title="Funções"
    >
      {(data) =>
        FEATURE_KEYS.map((feature) => (
          <FlagCard
            accounts={data.accounts}
            feature={feature}
            key={feature}
            onChanged={live.refresh}
          />
        ))
      }
    </Page>
  );
}

function FlagCard({
  accounts,
  feature,
  onChanged,
}: {
  accounts: Account[];
  feature: FeatureKey;
  onChanged: () => void;
}) {
  const href = useHref();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [request, setRequest] = useState<FlagRequest | null>(null);
  const [outcome, setOutcome] = useState<{
    failed: boolean;
    text: string;
  } | null>(null);
  const has = (account: Account) => account.enabled.includes(feature);
  const wanted = fold(search.trim());
  const shown = accounts.filter((account) =>
    fold(`${account.businessName} ${account.email}`).includes(wanted),
  );
  const chosen = accounts.filter((account) => selected.has(account.userId));
  const toTurnOn = chosen.filter((account) => !has(account));
  const toTurnOff = chosen.filter(has);
  const allShown =
    shown.length > 0 && shown.every((account) => selected.has(account.userId));
  const select = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const ask = (targets: Account[], enabled: boolean) => {
    setOutcome(null);
    // O servidor aceita até este tanto por vez; o resto continua marcado.
    setRequest({
      accounts: targets.slice(0, ADMIN_FEATURE_ACCOUNTS_MAX),
      enabled,
      feature,
    });
  };
  const { description, name } = FEATURES[feature];

  return (
    <Section
      action={
        <span className="adm-flag-count">
          {accounts.filter(has).length} de {accounts.length} com ela
        </span>
      }
      hint={description}
      title={name}
    >
      <div className="adm-flag-bar">
        <label className="adm-inline-field is-search">
          <span className="sr-only">Buscar usuário em {name}</span>
          <Icon name="search" />
          <input
            className="input"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por negócio ou e-mail"
            type="search"
            value={search}
          />
        </label>
        <button
          className="btn btn-primary"
          disabled={toTurnOn.length === 0}
          onClick={() => ask(toTurnOn, true)}
          type="button"
        >
          Ligar{toTurnOn.length > 0 ? ` (${toTurnOn.length})` : ""}
        </button>
        <button
          className="btn btn-secondary"
          disabled={toTurnOff.length === 0}
          onClick={() => ask(toTurnOff, false)}
          type="button"
        >
          Desligar{toTurnOff.length > 0 ? ` (${toTurnOff.length})` : ""}
        </button>
      </div>
      <p
        className={
          outcome
            ? `adm-check ${outcome.failed ? "is-bad" : "is-good"}`
            : "sr-only"
        }
        role="status"
      >
        {outcome?.text}
      </p>
      {shown.length === 0 ? (
        <Empty>
          {accounts.length === 0
            ? "Nenhum usuário cadastrado ainda."
            : "Nenhum usuário com essa busca."}
        </Empty>
      ) : (
        <div className="adm-table-scroll">
          <table className="adm-table adm-flag-table">
            <thead>
              <tr>
                <th scope="col">
                  <label className="adm-flag-check">
                    <input
                      aria-label={`Marcar todos em ${name}`}
                      checked={allShown}
                      onChange={(event) =>
                        select(
                          shown.map((account) => account.userId),
                          event.target.checked,
                        )
                      }
                      type="checkbox"
                    />
                  </label>
                </th>
                <th scope="col">Usuário</th>
                <th scope="col">Situação</th>
                <th scope="col">Função</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((account) => (
                <tr key={account.userId}>
                  <td>
                    <label className="adm-flag-check">
                      <input
                        aria-label={`Marcar ${account.businessName} em ${name}`}
                        checked={selected.has(account.userId)}
                        onChange={(event) =>
                          select([account.userId], event.target.checked)
                        }
                        type="checkbox"
                      />
                    </label>
                  </td>
                  <th scope="row">
                    <Link href={href(`/usuarios/${account.userId}`)}>
                      {account.businessName}
                    </Link>
                    <span className="adm-stat-hint">{account.email}</span>
                  </th>
                  <td>{USER_STATUS[account.status].label}</td>
                  <td>
                    <Badge
                      label={has(account) ? "Ligada" : "Desligada"}
                      tone={has(account) ? "success" : "neutral"}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {request && (
        <FlagDialog
          onClose={() => setRequest(null)}
          onDone={(result) => {
            setRequest(null);
            setOutcome(result);
            if (!result.failed) setSelected(new Set());
            onChanged();
          }}
          request={request}
        />
      )}
    </Section>
  );
}
