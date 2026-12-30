"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { AreaDesign, CardDesign, LoyaltyAppearance } from "@/data";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import { useLeaveGuard } from "@/shared/runtime/useLeaveGuard";
import { BrandLoader } from "@/shared/ui/Brand";
import { Button } from "@/shared/ui/Button";
import { StatePanel } from "@/shared/ui/States";
import { showToast } from "@/shared/ui/toastBus";

import { useBusinessLogo } from "../BusinessLogo";
import {
  useCardAccess,
  useLoyaltyAccess,
  useReferralAccess,
} from "../loyaltyAccess";
import { loyaltyError } from "../loyaltyCopy";
import { StampCard } from "../StampCard";
import { CardDesigner } from "./CardDesigner";
import { PageDesigner, PagePreview } from "./PageDesigner";

const BACK = "/fidelidade";

/**
 * Visual do cartão e da página da cliente (D-254). Vale para as duas funções:
 * sem o cartão, sobra a página.
 */
export function AppearanceScreen() {
  const router = useRouter();
  const access = useLoyaltyAccess();
  const [saved, setSaved] = useState<LoyaltyAppearance | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (access === false) router.replace("/retorno");
  }, [access, router]);
  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    getProductServices()
      .loyalty.appearance(controller.signal)
      .then((appearance) => {
        if (controller.signal.aborted) return;
        setSaved(appearance);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [access, reload]);

  useShellConfig({
    active: "retorno",
    loading: !saved && !failed,
    module: "directory",
    pushed: true,
    title: "Visual",
  });
  const showLoader = useDeferredLoading(!saved && !failed);

  if (saved) return <Studio onSaved={setSaved} saved={saved} />;
  return (
    <div aria-busy={!failed} className="return-page">
      <PushedBar
        backHref={BACK}
        backLabel="Voltar para a fidelidade"
        title="Visual"
      />
      {failed ? (
        <div className="return-content">
          <StatePanel
            actionLabel="Tentar novamente"
            description="Tente novamente em instantes."
            icon="alert"
            onAction={() => {
              setFailed(false);
              setReload((value) => value + 1);
            }}
            title="Não foi possível carregar o visual"
            tone="error"
          />
        </div>
      ) : (
        showLoader && <BrandLoader inline label="Carregando o visual" />
      )}
    </div>
  );
}

function Studio({
  onSaved,
  saved,
}: {
  onSaved: (appearance: LoyaltyAppearance) => void;
  saved: LoyaltyAppearance;
}) {
  const { session } = useProductRuntime();
  const hasCard = useCardAccess() ?? false;
  const hasReferral = useReferralAccess() ?? false;
  const logo = useBusinessLogo();
  const [card, setCard] = useState<CardDesign>(saved.card);
  const [page, setPage] = useState<AreaDesign>(saved.page);
  const [cover, setCover] = useState(saved.cover);
  const [side, setSide] = useState<"card" | "page">(hasCard ? "card" : "page");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty =
    JSON.stringify([card, page]) !== JSON.stringify([saved.card, saved.page]);
  const { dialog } = useLeaveGuard(
    dirty,
    BACK,
    "O que você mudou no visual vai ser perdido.",
  );
  const businessName =
    session?.businessProfile?.businessName ||
    session?.tenant.name ||
    "Seu negócio";

  async function save() {
    if (!card.title.trim()) {
      setSide("card");
      setError("Escreva o título do cartão.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await getProductServices().loyalty.saveAppearance({
        card,
        page,
      });
      setCard(next.card);
      setPage(next.page);
      onSaved(next);
      showToast("Visual salvo. Suas clientes já veem assim.");
    } catch (caught) {
      setError(loyaltyError(caught, "Não foi possível salvar. Tente de novo."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="return-page">
      <PushedBar
        backHref={BACK}
        backLabel="Voltar para a fidelidade"
        subtitle={dirty ? "alterações não salvas" : undefined}
        swipeBack={!dirty}
        title="Visual"
      />
      <div className={clsx("studio", `is-${side}`)}>
        {hasCard && (
          <div aria-label="O que personalizar" className="studio-sides" role="group">
            {(
              [
                ["card", "Cartão"],
                ["page", "Página da cliente"],
              ] as const
            ).map(([value, label]) => (
              <button
                aria-pressed={side === value}
                key={value}
                onClick={() => setSide(value)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="studio-stage">
          {side === "card" ? (
            <StampCard
              animated
              businessName={businessName}
              design={card}
              logo={logo.logo}
              rewardName="Seu prêmio"
              stamps={4}
              stampsRequired={10}
            />
          ) : (
            <PagePreview
              appearance={{ card, cover, page }}
              businessLogo={logo.logo}
              businessName={businessName}
              hasCard={hasCard}
              hasReferral={hasReferral}
            />
          )}
        </div>
        <div className="studio-controls">
          {side === "card" ? (
            <CardDesigner
              businessName={businessName}
              design={card}
              logo={logo}
              onChange={(values) => {
                setError(null);
                setCard((current) => ({ ...current, ...values }));
              }}
              rewardName="Seu prêmio"
            />
          ) : (
            <PageDesigner
              cardColor={hasCard ? card.base : null}
              cover={cover}
              onChange={(values) =>
                setPage((current) => ({ ...current, ...values }))
              }
              onCover={(next) => {
                setCover(next);
                onSaved({ ...saved, cover: next });
              }}
              page={page}
            />
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="studio-save">
            <Button
              disabled={!dirty}
              loading={busy}
              onClick={() => void save()}
              type="button"
            >
              Salvar visual
            </Button>
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}
