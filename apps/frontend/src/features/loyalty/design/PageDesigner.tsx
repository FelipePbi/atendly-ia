"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";

import {
  AREA_THEMES,
  type AreaDesign,
  type CustomerArea,
  type LoyaltyAppearance,
} from "@/data";
import {
  AREA_COLORS,
  AREA_THEME_OPTIONS,
  areaStyle,
} from "@/features/customer-area/areaPalette";
import { CustomerAreaView } from "@/features/customer-area/CustomerAreaView";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

import { ImageField } from "../BusinessLogo";
import { prepareCover } from "../prepareLogo";
import { ChoiceTiles, ColorField } from "./ChoiceTiles";

const THEME_LABELS = Object.fromEntries(
  AREA_THEME_OPTIONS.map((option) => [option.value, option.label]),
) as Record<AreaDesign["theme"], string>;
const COLOR_NAMES = AREA_COLORS.map((color) => color.label);
const COLOR_LABELS = Object.fromEntries(COLOR_NAMES.map((name) => [name, name]));

/** Tema, cor e foto de capa da página da cliente (D-254). */
export function PageDesigner({
  cardColor,
  cover,
  customerLook,
  heroPhoto,
  onChange,
  onCover,
  onCustomerLook,
  onHeroPhoto,
  page,
}: {
  /** Cor do cartão, para a página combinar; nula sem cartão. */
  cardColor: string | null;
  cover: string | null;
  /** A cliente pode trocar modelo e cor da página dela (D-270). */
  customerLook: boolean;
  heroPhoto: LoyaltyAppearance["heroPhoto"];
  onChange: (values: Partial<AreaDesign>) => void;
  onCustomerLook: (allowed: boolean) => void;
  onHeroPhoto: (value: LoyaltyAppearance["heroPhoto"]) => void;
  onCover: (cover: string | null) => void;
  page: AreaDesign;
}) {
  // Com a foto da cliente, a do negócio não aparece no topo.
  const shown = heroPhoto === "business" ? cover : null;
  return (
    <div className="studio-panel">
      <ChoiceTiles
        label="Modelo da página"
        labels={THEME_LABELS}
        onChange={(theme) => onChange({ theme })}
        options={AREA_THEMES}
        render={(theme) => (
          <span
            className="studio-page"
            data-theme-area={theme}
            style={areaStyle({ color: page.color, theme })}
          >
            <span
              className={shown ? "area-window" : "area-window is-toned"}
              style={{
                backgroundImage: `url(${shown ?? `/loyalty/page-${theme}.webp`})`,
              }}
            />
            <b>Oi, Ana</b>
          </span>
        )}
        size="page"
        value={page.theme}
      />
      <p className="return-settings-help">
        {AREA_THEME_OPTIONS.find((option) => option.value === page.theme)?.detail}
        .
      </p>
      <ChoiceTiles
        label="Cor da página"
        labels={COLOR_LABELS}
        onChange={(name) => {
          const color = AREA_COLORS.find((item) => item.label === name);
          if (color) onChange({ color: color.hex });
        }}
        options={COLOR_NAMES}
        render={(name) => (
          <span
            className="studio-duo"
            style={{
              background: AREA_COLORS.find((item) => item.label === name)?.hex,
            }}
          />
        )}
        size="small"
        value={
          AREA_COLORS.find((color) => color.hex === page.color)?.label ?? null
        }
      />
      <div className="studio-colors">
        <ColorField
          label="Outra cor"
          onChange={(color) => onChange({ color })}
          value={page.color}
        />
        {cardColor && (
          <button
            className="studio-link"
            onClick={() => onChange({ color: cardColor })}
            type="button"
          >
            Usar a cor do cartão
          </button>
        )}
      </div>
      <label className={clsx("loyalty-option", customerLook && "is-checked")}>
        <input
          aria-describedby="studio-customer-look"
          checked={customerLook}
          onChange={(event) => onCustomerLook(event.target.checked)}
          type="checkbox"
        />
        <span>Cada cliente pode mudar o visual dela</span>
      </label>
      <p className="return-settings-help" id="studio-customer-look">
        {customerLook
          ? "Este visual é o ponto de partida. Quem não mudar nada acompanha você."
          : "Todas as clientes veem este visual, também quem já tinha mudado o dela. Cada uma só escolhe entre claro e escuro; sem escolher, a página é clara de dia e escura de noite."}
      </p>
      <div aria-label="Foto do topo" className="studio-align is-pair" role="group">
        <span className="label">Foto do topo</span>
        <div>
          {(
            [
              ["business", "Do negócio"],
              ["customer", "Da cliente"],
            ] as const
          ).map(([value, label]) => (
            <button
              aria-pressed={heroPhoto === value}
              className={clsx(heroPhoto === value && "is-checked")}
              key={value}
              onClick={() => onHeroPhoto(value)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {heroPhoto === "customer" ? (
        <p className="return-settings-help">
          Cada cliente vê a própria foto do WhatsApp, e pode trocar ou tirar
          pela página. Sem foto, aparece a imagem do modelo.
        </p>
      ) : (
      <ImageField
        help="Uma foto sua, do espaço ou de um trabalho, no lugar da nossa. Se aparecer uma cliente, peça a autorização dela. Vale na hora, sem precisar salvar."
        image={cover}
        name="Foto de capa"
        onRemove={async () => {
          await getProductServices().loyalty.removeCover();
          onCover(null);
        }}
        onSend={async (file) => {
          const saved = await getProductServices().loyalty.saveCover(
            await prepareCover(file),
          );
          onCover(saved.cover);
        }}
      >
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element -- vem dentro da resposta, sem endereço para otimizar.
          <img alt="" className="studio-cover" src={cover} />
        )}
      </ImageField>
      )}
    </div>
  );
}

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Uma cliente inventada, para a prévia ter o que mostrar. */
function sampleArea(
  appearance: LoyaltyAppearance,
  input: {
    businessLogo: string | null;
    businessName: string;
    hasCard: boolean;
    hasReferral: boolean;
  },
): CustomerArea {
  return {
    appearance,
    businessLogo: input.businessLogo,
    businessName: input.businessName,
    card: input.hasCard
      ? {
          expiresOn: inDays(320),
          expiringSoon: false,
          rewardName: "Seu prêmio",
          stamps: 6,
          stampsRequired: 10,
          visitsLeft: 2,
        }
      : null,
    businessPage: appearance.page,
    cardColor: appearance.card.base,
    cardEnabled: input.hasCard,
    customerName: "Ana",
    history: [
      { date: inDays(-19), person: null, services: ["Atendimento"], time: "15:00" },
      { date: inDays(-41), person: null, services: ["Atendimento"], time: "15:00" },
    ],
    recap: null,
    referral: input.hasReferral
      ? {
          came: 1,
          friendOffer: "Um mimo",
          inviteUrl: "https://avenly.com.br/i",
          referrerOffer: "Um mimo",
          shareCode: "ANA4821",
        }
      : null,
    rewards: [
      { expiresOn: inDays(60), name: "Seu prêmio", reservedFor: null },
    ],
    upcoming: [
      { date: inDays(3), person: null, services: ["Atendimento"], time: "17:30" },
    ],
    whatsappNumber: "5500000000000",
  };
}

/** Só o começo da página, pequeno e parado. */
export function AreaThumb({
  appearance,
  ...input
}: {
  appearance: LoyaltyAppearance;
  businessLogo: string | null;
  businessName: string;
  hasCard: boolean;
  hasReferral: boolean;
}) {
  return (
    <div className="area-thumb-screen" inert>
      <CustomerAreaView area={sampleArea(appearance, input)} preview />
    </div>
  );
}

/** A página inteira dentro de um celular, com rolagem e movimento. */
export function PagePreview({
  appearance,
  ...input
}: {
  appearance: LoyaltyAppearance;
  businessLogo: string | null;
  businessName: string;
  hasCard: boolean;
  hasReferral: boolean;
}) {
  const [run, setRun] = useState(0);
  const { businessLogo, businessName, hasCard, hasReferral } = input;
  const area = useMemo(
    () =>
      sampleArea(appearance, {
        businessLogo,
        businessName,
        hasCard,
        hasReferral,
      }),
    [appearance, businessLogo, businessName, hasCard, hasReferral],
  );
  return (
    <div className="studio-phone-wrap">
      <div className="studio-phone">
        <div
          aria-label="Prévia da página da cliente"
          className="studio-phone-screen"
          data-area-frame=""
          key={`${run}-${appearance.page.theme}`}
          role="region"
          tabIndex={0}
        >
          <div inert>
            <CustomerAreaView area={area} preview />
          </div>
        </div>
      </div>
      <button
        className="studio-link"
        onClick={() => setRun((value) => value + 1)}
        type="button"
      >
        <Icon name="refresh" />
        Ver a entrada de novo
      </button>
    </div>
  );
}
