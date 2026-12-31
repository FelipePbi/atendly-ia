"use client";

import clsx from "clsx";
import { type ReactNode, useId, useMemo, useRef, useState } from "react";

import {
  CARD_BACKDROPS,
  CARD_EMBLEMS,
  CARD_FOILS,
  CARD_FRAMES,
  CARD_LETTERINGS,
  CARD_SIZE_PARTS,
  CARD_TAGLINE_MAX_LENGTH,
  CARD_TITLE_MAX_LENGTH,
  type CardDesign,
  DEFAULT_APPEARANCE,
  LOGO_PLACES,
  STAMP_EMPTIES,
  STAMP_MARKS,
  STAMP_SHAPES,
} from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

import { type BusinessLogoState, ImageField, LogoField } from "../BusinessLogo";
import { businessInitials } from "../loyaltyCopy";
import { prepareArt } from "../prepareLogo";
import { FoilGradient, StampCard, useFoilId } from "../StampCard";
import { CardEmblem } from "./CardEmblem";
import { cardColors, cardStyle } from "./cardPalette";
import {
  CARD_PALETTES,
  CARD_TEMPLATES,
  type CardLook,
  matchingTemplate,
  surpriseLook,
} from "./cardTemplates";
import { ChoiceTiles, ColorField } from "./ChoiceTiles";
import {
  BACKDROP_LABELS,
  EMBLEM_LABELS,
  EMPTY_LABELS,
  FOIL_LABELS,
  FRAME_LABELS,
  LETTERING_LABELS,
  LOGO_PLACE_LABELS,
  MARK_LABELS,
  SHAPE_LABELS,
} from "./designLabels";
import { AlignField, MoveField, SizeField } from "./SizeFields";
import { Stamp } from "./Stamp";

const PARTS = [
  { id: "models", label: "Modelos" },
  { id: "colors", label: "Cores" },
  { id: "backdrop", label: "Fundo" },
  { id: "frame", label: "Moldura" },
  { id: "emblem", label: "Ilustração" },
  { id: "stamps", label: "Selos" },
  { id: "words", label: "Textos" },
  { id: "sizes", label: "Tamanhos" },
  { id: "logo", label: "Logo" },
] as const;
type Part = (typeof PARTS)[number]["id"];

const DRAWN_EMBLEMS = CARD_EMBLEMS.filter((emblem) => emblem !== "own");
const EMBLEMS_WITH_OWN = ["own", ...DRAWN_EMBLEMS] as const;
const SIZE_LABELS: Record<keyof CardDesign["sizes"], string> = {
  art: "Imagem do topo",
  count: "Contador de selos",
  logo: "Logo",
  mark: "Marca d'água",
  reward: "Prêmio",
  stamps: "Selos",
  tagline: "Frase",
  title: "Título",
};
const SHOWN = [
  { key: "showName", label: "Nome do negócio, em marca d'água" },
  { key: "showCount", label: "Quantos selos ela tem" },
  { key: "showReward", label: "O prêmio" },
] as const;

const TEMPLATE_NAMES = CARD_TEMPLATES.map((template) => template.name);
const TEMPLATE_LABELS = Object.fromEntries(
  TEMPLATE_NAMES.map((name) => [name, name]),
);
const PALETTE_NAMES = CARD_PALETTES.map((palette) => palette.name);
const PALETTE_LABELS = Object.fromEntries(
  PALETTE_NAMES.map((name) => [name, name]),
);

/**
 * Estúdio do cartão (D-254): escolher um modelo já resolve; quem quiser mexe em
 * uma parte por vez. Cada opção aparece como vai ficar no cartão dela.
 */
export function CardDesigner({
  art,
  businessName,
  design,
  logo,
  onArt,
  onChange,
  rewardName,
}: {
  /** A imagem dela, que grava na hora. */
  art: string | null;
  businessName: string;
  design: CardDesign;
  logo: BusinessLogoState;
  onArt: (art: string | null) => void;
  onChange: (values: Partial<CardDesign>) => void;
  rewardName: string;
}) {
  const [part, setPart] = useState<Part>("models");
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const initials = businessInitials(businessName);
  const { base, foil, tint } = design;
  const foilId = useFoilId();
  const colors = useMemo(
    () => cardColors({ base, foil, tint }),
    [base, foil, tint],
  );
  const swatch = cardStyle(colors, foilId);
  const mini = (values: Partial<CardDesign>) => (
    <StampCard
      art={art}
      businessName={businessName}
      design={{ ...design, ...values }}
      logo={logo.logo}
      rewardName={rewardName}
      stamps={3}
      stampsRequired={10}
    />
  );
  const stamp = (values: Partial<CardDesign>, filled = true) => (
    <span className="studio-swatch" style={swatch}>
      <span className={clsx("stamp", filled && "is-on")}>
        <Stamp
          design={{ ...design, ...values }}
          filled={filled}
          initials={initials}
          last={false}
          number={4}
        />
      </span>
    </span>
  );

  // Trocar de modelo não tira a imagem que ela pôs.
  const applyLook = (values: CardLook) =>
    onChange(design.emblem === "own" ? { ...values, emblem: "own" } : values);
  // A logo no centro cobre a ilustração: escolher uma tira a logo dali.
  const chooseEmblem = (emblem: CardDesign["emblem"]) =>
    onChange({
      emblem,
      ...(logo.logo && design.logoPlace === "center"
        ? { logoPlace: "hidden" as const }
        : {}),
    });
  const logoOnTop = Boolean(logo.logo) && design.logoPlace === "center";
  const size = (part: keyof CardDesign["sizes"]) => (
    <SizeField
      key={part}
      label={SIZE_LABELS[part]}
      onChange={(sizes) => onChange({ sizes })}
      part={part}
      sizes={design.sizes}
    />
  );
  const artAlign = (
    <AlignField
      label="Posição da imagem do topo"
      onChange={(value) => onChange({ artAlign: value })}
      value={design.artAlign}
    />
  );

  function move(step: number) {
    const index = PARTS.findIndex((item) => item.id === part);
    const next = PARTS[(index + step + PARTS.length) % PARTS.length];
    setPart(next.id);
    tabs.current
      ?.querySelector<HTMLElement>(`[data-part="${next.id}"]`)
      ?.focus();
  }

  const panels: Record<Part, ReactNode> = {
    backdrop: (
      <ChoiceTiles
        label="Efeito do fundo"
        labels={BACKDROP_LABELS}
        onChange={(backdrop) => onChange({ backdrop })}
        options={CARD_BACKDROPS}
        render={(backdrop) => mini({ backdrop })}
        size="card"
        value={design.backdrop}
      />
    ),
    colors: (
      <>
        <ChoiceTiles
          label="Combinações prontas"
          labels={PALETTE_LABELS}
          onChange={(name) => {
            const palette = CARD_PALETTES.find((item) => item.name === name);
            if (palette) onChange({ base: palette.base, tint: palette.tint });
          }}
          options={PALETTE_NAMES}
          render={(name) => {
            const palette = CARD_PALETTES.find((item) => item.name === name);
            return (
              <span
                className="studio-duo"
                style={{
                  background: `linear-gradient(135deg, ${palette?.base} 50%, ${palette?.tint} 50%)`,
                }}
              />
            );
          }}
          size="small"
          value={
            CARD_PALETTES.find(
              (palette) => palette.base === base && palette.tint === tint,
            )?.name ?? null
          }
        />
        <div className="studio-colors">
          <ColorField
            label="Cor do cartão"
            onChange={(value) => onChange({ base: value })}
            value={base}
          />
          <ColorField
            label="Cor do efeito"
            onChange={(value) => onChange({ tint: value })}
            value={tint}
          />
        </div>
        <ChoiceTiles
          label="Metal das linhas e dos selos"
          labels={FOIL_LABELS}
          onChange={(value) => onChange({ foil: value })}
          options={CARD_FOILS}
          render={(value) => (
            <span
              className="studio-metal"
              style={{
                background: `linear-gradient(118deg, ${cardColors({ base, foil: value, tint }).foil.join(", ")})`,
              }}
            />
          )}
          size="small"
          value={foil}
        />
        <p className="return-settings-help">
          As letras clareiam ou escurecem sozinhas para ficarem legíveis.
        </p>
      </>
    ),
    emblem: (
      <>
        <ImageField
          help="Sua logo ou um desenho seu, no lugar da ilustração. Um PNG com fundo transparente fica melhor."
          image={art}
          name="Imagem"
          onRemove={async () => {
            await getProductServices().loyalty.removeArt();
            onArt(null);
            if (design.emblem === "own") onChange({ emblem: "bloom" });
          }}
          onSend={async (file) => {
            const saved = await getProductServices().loyalty.saveArt(
              await prepareArt(file),
            );
            onArt(saved.art);
            chooseEmblem("own");
          }}
        >
          {art && (
            // eslint-disable-next-line @next/next/no-img-element -- vem dentro da resposta, sem endereço para otimizar.
            <img alt="" className="studio-own" src={art} />
          )}
        </ImageField>
        {art && design.emblem === "own" && (
          <label
            className={clsx("loyalty-option", design.artTint && "is-checked")}
          >
            <input
              checked={design.artTint}
              onChange={(event) => onChange({ artTint: event.target.checked })}
              type="checkbox"
            />
            <span>Pintar com o metal do cartão</span>
          </label>
        )}
        <ChoiceTiles
          label="Ilustração do topo"
          labels={EMBLEM_LABELS}
          onChange={chooseEmblem}
          options={art ? EMBLEMS_WITH_OWN : DRAWN_EMBLEMS}
          render={(emblem) => (
            <span className="studio-swatch is-wide" style={swatch}>
              <CardEmblem art={art} kind={emblem} tint={design.artTint} />
            </span>
          )}
          size="small"
          value={design.emblem}
        />
        {artAlign}
        {size("art")}
      </>
    ),
    frame: (
      <ChoiceTiles
        label="Moldura"
        labels={FRAME_LABELS}
        onChange={(frame) => onChange({ frame })}
        options={CARD_FRAMES}
        render={(frame) => mini({ frame })}
        size="card"
        value={design.frame}
      />
    ),
    logo: (
      <>
        <LogoField state={logo} />
        {logo.logo && design.logoPlace !== "hidden" && (
          <div className="studio-moves">
            <SizeField
              label="Tamanho"
              onChange={(sizes) => onChange({ sizes })}
              part="logo"
              sizes={design.sizes}
            />
            <MoveField
              ends={["em cima", "embaixo"]}
              label="Descer"
              onChange={(logoDown) => onChange({ logoDown })}
              value={design.logoDown}
            />
            {logoOnTop && (
              <MoveField
                ends={["à esquerda", "à direita"]}
                label="Para os lados"
                onChange={(logoAcross) => onChange({ logoAcross })}
                value={design.logoAcross}
              />
            )}
            <button
              className="studio-link"
              onClick={() =>
                onChange({
                  logoAcross: 50,
                  logoDown: 0,
                  sizes: { ...design.sizes, logo: 100 },
                })
              }
              type="button"
            >
              <Icon name="refresh" />
              Voltar ao normal
            </button>
            <p className="return-settings-help">
              A logo cresce e se move só até onde cabe, sem encostar na moldura
              nem no título.
            </p>
          </div>
        )}
        {logo.logo && (
          <ChoiceTiles
            label="Onde ela fica no cartão"
            labels={LOGO_PLACE_LABELS}
            onChange={(logoPlace) => onChange({ logoPlace })}
            options={LOGO_PLACES}
            render={(logoPlace) => mini({ logoPlace })}
            size="card"
            value={design.logoPlace}
          />
        )}
      </>
    ),
    models: (
      <>
        <button
          className="studio-surprise"
          onClick={() => applyLook(surpriseLook())}
          type="button"
        >
          <Icon name="refresh" />
          Surpreenda-me
        </button>
        <ChoiceTiles
          label="Modelos"
          labels={TEMPLATE_LABELS}
          onChange={(name) => {
            const template = CARD_TEMPLATES.find((item) => item.name === name);
            if (template) applyLook(template.look);
          }}
          options={TEMPLATE_NAMES}
          render={(name) =>
            mini(CARD_TEMPLATES.find((item) => item.name === name)?.look ?? {})
          }
          size="card"
          value={matchingTemplate(design)}
        />
      </>
    ),
    stamps: (
      <>
        <ChoiceTiles
          label="Formato"
          labels={SHAPE_LABELS}
          onChange={(stampShape) => onChange({ stampShape })}
          options={STAMP_SHAPES}
          render={(stampShape) => stamp({ stampShape })}
          size="small"
          value={design.stampShape}
        />
        <ChoiceTiles
          label="Desenho de quem ganhou"
          labels={MARK_LABELS}
          onChange={(stampMark) => onChange({ stampMark })}
          options={STAMP_MARKS}
          render={(stampMark) => stamp({ stampMark })}
          size="small"
          value={design.stampMark}
        />
        <ChoiceTiles
          label="No selo que falta"
          labels={EMPTY_LABELS}
          onChange={(stampEmpty) => onChange({ stampEmpty })}
          options={STAMP_EMPTIES}
          render={(stampEmpty) => stamp({ stampEmpty }, false)}
          size="small"
          value={design.stampEmpty}
        />
      </>
    ),
    sizes: (
      <>
        {!logoOnTop && artAlign}
        <AlignField
          label="Posição dos textos"
          onChange={(textAlign) => onChange({ textAlign })}
          value={design.textAlign}
        />
        {CARD_SIZE_PARTS.filter(
          (item) =>
            !(
              (item === "logo" &&
                (!logo.logo || design.logoPlace === "hidden")) ||
              (item === "art" && logoOnTop) ||
              (item === "tagline" && !design.tagline) ||
              (item === "count" && !design.showCount) ||
              (item === "reward" && !design.showReward) ||
              (item === "mark" && !design.showName)
            ),
        ).map(size)}
        <button
          className="studio-link"
          onClick={() =>
            onChange({
              artAlign: "center",
              logoAcross: 50,
              logoDown: 0,
              sizes: DEFAULT_APPEARANCE.card.sizes,
              textAlign: "center",
            })
          }
          type="button"
        >
          <Icon name="refresh" />
          Voltar ao normal
        </button>
        <p className="return-settings-help">
          Cada parte cresce só até onde cabe, sem encostar na moldura.
        </p>
      </>
    ),
    words: (
      <>
        <fieldset className="loyalty-options">
          <legend className="rules-label">O que o cartão mostra</legend>
          {SHOWN.map(({ key, label }) => (
            <label
              className={clsx("loyalty-option", design[key] && "is-checked")}
              key={key}
            >
              <input
                checked={design[key]}
                onChange={(event) => onChange({ [key]: event.target.checked })}
                type="checkbox"
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span className="label">Título</span>
          <input
            className="input"
            maxLength={CARD_TITLE_MAX_LENGTH}
            onChange={(event) => onChange({ title: event.target.value })}
            value={design.title}
          />
        </label>
        <label className="field">
          <span className="label">Frase abaixo do título (opcional)</span>
          <input
            className="input"
            maxLength={CARD_TAGLINE_MAX_LENGTH}
            onChange={(event) => onChange({ tagline: event.target.value })}
            placeholder="Realce seu olhar"
            value={design.tagline}
          />
        </label>
        <ChoiceTiles
          label="Letra"
          labels={LETTERING_LABELS}
          onChange={(lettering) => onChange({ lettering })}
          options={CARD_LETTERINGS}
          render={(lettering) => mini({ lettering })}
          size="card"
          value={design.lettering}
        />
      </>
    ),
  };

  return (
    <div className="studio-designer">
      <FoilGradient foil={colors.foil} id={foilId} />
      <div
        aria-label="Partes do cartão"
        className="studio-tabs"
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") move(1);
          else if (event.key === "ArrowLeft") move(-1);
          else return;
          event.preventDefault();
        }}
        ref={tabs}
        role="tablist"
      >
        {PARTS.map((item) => (
          <button
            aria-controls={`${id}-panel`}
            aria-selected={item.id === part}
            data-part={item.id}
            id={`${id}-${item.id}`}
            key={item.id}
            onClick={(event) => {
              setPart(item.id);
              event.currentTarget.scrollIntoView?.({
                block: "nearest",
                inline: "center",
              });
            }}
            role="tab"
            tabIndex={item.id === part ? 0 : -1}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        aria-labelledby={`${id}-${part}`}
        className="studio-panel"
        id={`${id}-panel`}
        key={part}
        role="tabpanel"
      >
        {panels[part]}
      </div>
    </div>
  );
}
