"use client";

import {
  type AdminUserFeature,
  customerAreaEnabled,
  FEATURES,
} from "@avenly-ia/public-api-contract";
import { useState } from "react";

import { formatDateTime } from "@/lib/format";
import { Badge } from "@/ui/Badge";

import { type FlagAccount, FlagDialog, type FlagRequest } from "./FlagDialog";

/** Funções de um usuário, no detalhe dele: ver e mudar ali mesmo (D-248). */
export function UserFlags({
  account,
  features,
  onChanged,
}: {
  account: FlagAccount;
  features: AdminUserFeature[];
  onChanged: () => void;
}) {
  const [request, setRequest] = useState<FlagRequest | null>(null);
  const [outcome, setOutcome] = useState<{
    failed: boolean;
    text: string;
  } | null>(null);
  const areaOn = customerAreaEnabled(
    features.filter((item) => item.enabled).map((item) => item.feature),
  );
  return (
    <>
      <ul className="adm-flag-list">
        {features.map(({ changedAt, changedBy, enabled, feature }) => {
          const { description, name } = FEATURES[feature];
          return (
            <li key={feature}>
              <div>
                <strong>{name}</strong>
                <span>{description}</span>
                <span className="adm-stat-hint">
                  {changedAt
                    ? `${enabled ? "Ligada" : "Desligada"} por ${changedBy} em ${formatDateTime(changedAt)}`
                    : "Nunca foi ligada"}
                </span>
              </div>
              <Badge
                label={enabled ? "Ligada" : "Desligada"}
                tone={enabled ? "success" : "neutral"}
              />
              <button
                aria-label={`${enabled ? "Desligar" : "Ligar"} ${name}`}
                className={enabled ? "btn btn-secondary" : "btn btn-primary"}
                onClick={() => {
                  setOutcome(null);
                  setRequest({
                    accounts: [account],
                    enabled: !enabled,
                    feature,
                  });
                }}
                type="button"
              >
                {enabled ? "Desligar" : "Ligar"}
              </button>
            </li>
          );
        })}
        <li>
          <div>
            <strong>Área da cliente</strong>
            <span>
              Automática: existe com o cartão ou a indicação ligados, e some sem
              nenhum dos dois.
            </span>
          </div>
          <Badge
            label={areaOn ? "Ligada" : "Desligada"}
            tone={areaOn ? "success" : "neutral"}
          />
        </li>
      </ul>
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
      {request && (
        <FlagDialog
          onClose={() => setRequest(null)}
          onDone={(result) => {
            setRequest(null);
            setOutcome(result);
            onChanged();
          }}
          request={request}
        />
      )}
    </>
  );
}
