"use client";

import {
  type AdminFeatureChangeResult,
  type FeatureKey,
  FEATURES,
} from "@avenly-ia/public-api-contract";
import { useState } from "react";

import { changeFeature } from "@/lib/api";
import { plural } from "@/lib/format";
import { Dialog } from "@/ui/Dialog";

export interface FlagAccount {
  userId: string;
  businessName: string;
}

export interface FlagRequest {
  accounts: FlagAccount[];
  enabled: boolean;
  feature: FeatureKey;
}

const names = (accounts: FlagAccount[]) =>
  new Intl.ListFormat("pt-BR").format(
    accounts.map((account) => account.businessName),
  );

/** O que mudou e o que ficou como estava, com o nome de quem não mudou. */
export function flagOutcome(
  request: FlagRequest,
  result: AdminFeatureChangeResult,
): { failed: boolean; text: string } {
  const done = result.changed.length + result.unchanged.length;
  const verb = request.enabled ? "ligada" : "desligada";
  const failed = request.accounts.filter((account) =>
    result.failed.includes(account.userId),
  );
  const parts = [
    ...(done > 0
      ? [
          `${FEATURES[request.feature].name} ${verb} para ${plural(done, "usuário", "usuários")}.`,
        ]
      : []),
    ...(failed.length > 0
      ? [
          `Não mudou para ${names(failed)}: um serviço não respondeu. Tente de novo.`,
        ]
      : []),
  ];
  return { failed: failed.length > 0, text: parts.join(" ") };
}

/** Confirma, diz o efeito e muda. Vale para um usuário ou vários. */
export function FlagDialog({
  onClose,
  onDone,
  request,
}: {
  onClose: () => void;
  onDone: (outcome: { failed: boolean; text: string }) => void;
  request: FlagRequest;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { accounts, enabled, feature } = request;
  const { name } = FEATURES[feature];
  const who =
    accounts.length === 1
      ? accounts[0].businessName
      : plural(accounts.length, "usuário", "usuários");

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const result = await changeFeature(
        feature,
        accounts.map((account) => account.userId),
        enabled,
      );
      onDone(flagOutcome(request, result));
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Não foi possível concluir.",
      );
      setBusy(false);
    }
  }

  return (
    <Dialog
      onClose={onClose}
      title={`${enabled ? "Ligar" : "Desligar"} ${name} para ${who}?`}
    >
      <form
        className="adm-form"
        onSubmit={(event) => {
          event.preventDefault();
          void confirm();
        }}
      >
        <ul className="adm-consequences">
          {enabled ? (
            <li>A função aparece no app em até um minuto, sem sair e entrar.</li>
          ) : (
            <>
              <li>A função some do app em até um minuto.</li>
              <li>A IA e os lembretes param de falar dela com as clientes.</li>
              <li>Nada é apagado: ligar de novo devolve tudo como estava.</li>
            </>
          )}
          <li>
            {accounts.length === 1 ? "A pessoa recebe" : "Cada pessoa recebe"}{" "}
            um aviso nas notificações do app.
          </li>
        </ul>
        {error && (
          <p className="adm-check is-bad" role="alert">
            {error}
          </p>
        )}
        <div className="adm-actions">
          <button
            aria-busy={busy || undefined}
            className={enabled ? "btn btn-primary" : "btn btn-danger"}
            disabled={busy}
            type="submit"
          >
            {busy && <span aria-hidden="true" className="spinner" />}
            <span>{enabled ? "Ligar" : "Desligar"}</span>
          </button>
          <button className="btn btn-tertiary" onClick={onClose} type="button">
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}
