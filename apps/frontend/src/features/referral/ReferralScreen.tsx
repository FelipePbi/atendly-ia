"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import type { Referral, ReferralOverview } from "@/data";
import { useReferralAccess } from "@/features/loyalty/loyaltyAccess";
import { dayMonth, plural } from "@/features/loyalty/loyaltyCopy";
import { formatMoney } from "@/features/revenue/revenueFormat";
import { Icon } from "@/shared/icons/Icon";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useLiveRefresh } from "@/shared/runtime/useLiveRefresh";
import { BrandLoader } from "@/shared/ui/Brand";
import { Button } from "@/shared/ui/Button";
import { StatePanel } from "@/shared/ui/States";
import { showToast } from "@/shared/ui/toastBus";

import { ChangeReferrerDialog } from "./ChangeReferrerDialog";
import {
  offerText,
  personName,
  referralAnnouncement,
  statusLabel,
} from "./referralCopy";
import { ReferralQuestions } from "./ReferralQuestions";

const SHOWN = 5;
const REWARD_HREF = "/fidelidade/indicacoes/recompensa";

/**
 * Indicações (D-249): o que precisa de resposta primeiro, depois quem mais
 * indicou e quem veio por quem.
 */
export function ReferralScreen() {
  const router = useRouter();
  const access = useReferralAccess();
  const [overview, setOverview] = useState<ReferralOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useLiveRefresh(refresh);

  useEffect(() => {
    if (access === false) router.replace("/fidelidade");
  }, [access, router]);

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    getProductServices()
      .loyalty.referrals(controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setOverview(next);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [access, reload]);

  useShellConfig({
    active: "retorno",
    loading: !overview && !failed,
    module: "directory",
    pushed: true,
    title: "Indique e ganhe",
  });
  const showLoader = useDeferredLoading(!overview && !failed);

  return (
    <div aria-busy={!overview && !failed} className="return-page">
      <PushedBar
        backHref="/fidelidade"
        backLabel="Voltar para a fidelidade"
        title="Indique e ganhe"
      />
      {overview ? (
        <Overview onChanged={refresh} overview={overview} />
      ) : failed ? (
        <div className="return-content">
          <StatePanel
            actionLabel="Tentar novamente"
            description="Tente novamente em instantes."
            icon="alert"
            onAction={() => {
              setFailed(false);
              refresh();
            }}
            title="Não foi possível carregar as indicações"
            tone="error"
          />
        </div>
      ) : (
        showLoader && <BrandLoader inline label="Carregando as indicações" />
      )}
    </div>
  );
}

function Overview({
  onChanged,
  overview,
}: {
  onChanged: () => void;
  overview: ReferralOverview;
}) {
  const { items, program, totals } = overview;
  if (!program && items.length === 0) {
    return (
      <div className="return-content">
        <Intro />
      </div>
    );
  }
  return (
    <div className="return-content referral-content">
      <ReferralQuestions onChanged={onChanged} />
      {program && (
        <section aria-labelledby="referral-reward" className="return-card">
          <div>
            <h2 className="return-card-title" id="referral-reward">
              Recompensa
            </h2>
            {!program.enabled && (
              <p className="return-card-note" role="status">
                Desligado: nenhuma indicação nova entra. As registradas ainda
                premiam quem indicou.
              </p>
            )}
          </div>
          <dl className="referral-reward">
            <div>
              <dt>Quem indicou ganha</dt>
              <dd>{offerText(program.referrer)}</dd>
            </div>
            <div>
              <dt>A amiga ganha</dt>
              <dd>{offerText(program.friend)}</dd>
            </div>
          </dl>
          <Link
            className="return-link-button loyalty-start"
            href="/fidelidade/aparencia?parte=convite"
          >
            Personalizar o presente
          </Link>
          <Link className="return-link-button loyalty-start" href={REWARD_HREF}>
            {program.enabled ? "Mudar recompensa" : "Ligar de novo"}
          </Link>
        </section>
      )}
      <Ranking overview={overview} />
      <section aria-labelledby="referral-list" className="return-card">
        <div>
          <h2 className="return-card-title" id="referral-list">
            Quem veio por quem
          </h2>
          <p className="return-card-note">
            {items.length === 0
              ? "As indicações aparecem aqui: pelo presente, pela conversa ou anotadas por você."
              : [
                  plural(totals.came, "amiga veio", "amigas vieram"),
                  totals.waiting > 0
                    ? `${totals.waiting} ainda não ${totals.waiting === 1 ? "veio" : "vieram"}`
                    : "",
                  totals.revenue > 0
                    ? `${formatMoney(totals.revenue)} em atendimentos`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
        </div>
        <ReferralList items={items} onChanged={onChanged} />
      </section>
      {program?.enabled && (
        <Announcement
          text={referralAnnouncement({
            friendOffer: offerText(program.friend),
            referrerOffer: offerText(program.referrer),
          })}
        />
      )}
    </div>
  );
}

function Intro() {
  const steps = [
    "Cada cliente tem um link de presente só dela, na área da cliente e no perfil.",
    "A amiga abre, cai no seu WhatsApp e já usa o benefício na primeira visita.",
    "Quem indicou ganha depois que a amiga vier. Você escolhe o que cada uma ganha.",
  ];
  return (
    <section
      aria-labelledby="referral-intro"
      className="return-card return-how loyalty-intro"
    >
      <header className="return-value-head">
        <span aria-hidden="true" className="return-how-icon">
          <Icon name="users" />
        </span>
        <h2 className="return-card-title" id="referral-intro">
          Clientes que trazem clientes
        </h2>
      </header>
      <ol className="return-how-steps">
        {steps.map((step, index) => (
          <li key={step}>
            <span aria-hidden="true" className="return-how-number">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <Button href={REWARD_HREF}>Escolher a recompensa</Button>
    </section>
  );
}

function customerHref(id: string): string {
  return `/clientes/detalhes?id=${encodeURIComponent(id)}&voltar=${encodeURIComponent("/fidelidade/indicacoes")}`;
}

function Ranking({ overview }: { overview: ReferralOverview }) {
  const [all, setAll] = useState(false);
  const { ranking } = overview;
  if (ranking.length === 0) return null;
  return (
    <section aria-labelledby="referral-ranking" className="return-card">
      <h2 className="return-card-title" id="referral-ranking">
        Quem mais indicou
      </h2>
      <ol className="loyalty-list">
        {(all ? ranking : ranking.slice(0, SHOWN)).map((line) => (
          <li key={line.customerId}>
            <Link href={customerHref(line.customerId)}>
              <span className="loyalty-copy">
                <strong>{personName(line.name)}</strong>
                <span>
                  {line.came > 0
                    ? plural(line.came, "amiga veio", "amigas vieram")
                    : "Nenhuma veio ainda"}
                  {line.waiting > 0 ? ` · ${line.waiting} a caminho` : ""}
                </span>
              </span>
              {line.revenue > 0 && (
                <span className="loyalty-when">{formatMoney(line.revenue)}</span>
              )}
            </Link>
          </li>
        ))}
      </ol>
      {!all && ranking.length > SHOWN && (
        <button
          className="return-link-button"
          onClick={() => setAll(true)}
          type="button"
        >
          Ver todas ({ranking.length})
        </button>
      )}
    </section>
  );
}

function ReferralList({
  items,
  onChanged,
}: {
  items: Referral[];
  onChanged: () => void;
}) {
  const [all, setAll] = useState(false);
  const [changing, setChanging] = useState<Referral | null>(null);
  if (items.length === 0) return null;
  return (
    <>
      <ul className="loyalty-list">
        {(all ? items : items.slice(0, SHOWN)).map((item) => {
          const copy = (
            <>
              <span className="loyalty-copy">
                <strong>{personName(item.friendName)}</strong>
                <span>Indicada por {personName(item.referrerName)}</span>
              </span>
              <span className="loyalty-when">
                {item.cameOn
                  ? `Veio em ${dayMonth(item.cameOn)}`
                  : statusLabel(item)}
              </span>
            </>
          );
          return (
            <li key={item.id}>
              {item.friendCustomerId ? (
                <Link href={customerHref(item.friendCustomerId)}>{copy}</Link>
              ) : (
                // Abriu o convite e ainda não tem cadastro.
                <span className="referral-row">{copy}</span>
              )}
              <button
                aria-label={`Trocar quem indicou ${personName(item.friendName)}`}
                className="loyalty-call"
                onClick={() => setChanging(item)}
                type="button"
              >
                Trocar
              </button>
            </li>
          );
        })}
      </ul>
      {!all && items.length > SHOWN && (
        <button
          className="return-link-button loyalty-start"
          onClick={() => setAll(true)}
          type="button"
        >
          Ver todas ({items.length})
        </button>
      )}
      {changing && (
        <ChangeReferrerDialog
          onClose={() => setChanging(null)}
          onDone={() => {
            setChanging(null);
            onChanged();
          }}
          referral={changing}
        />
      )}
    </>
  );
}

function Announcement({ text }: { text: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Texto copiado.");
    } catch {
      showToast("Não foi possível copiar. Selecione o texto.", "danger");
    }
  }
  return (
    <section aria-labelledby="referral-post" className="return-card">
      <div>
        <h2 className="return-card-title" id="referral-post">
          Conte para as clientes
        </h2>
        <p className="return-card-note">
          Um texto pronto para o status ou o Instagram. A Avenly não manda
          mensagem para todas.
        </p>
      </div>
      <p className="loyalty-post">{text}</p>
      <button
        className="return-link-button loyalty-start"
        onClick={() => void copy()}
        type="button"
      >
        Copiar texto
      </button>
    </section>
  );
}
