"use client";

import clsx from "clsx";
import { type ReactNode, useId, useMemo, useRef, useState } from "react";

import {
  CARD_BACKDROPS,
  CARD_EMBLEMS,
  CARD_FOILS,
  CARD_FRAMES,
  CARD_LETTERINGS,
  CARD_TAGLINE_MAX_LENGTH,
  CARD_TITLE_MAX_LENGTH,
  type CardDesign,
  LOGO_PLACES,
  STAMP_EMPTIES,
  STAMP_MARKS,
  STAMP_SHAPES,
} from "@/data";
import { Icon } from "@/shared/icons/Icon";

import { type BusinessLogoState, LogoField } from "../BusinessLogo";
import { businessInitials } from "../loyaltyCopy";
import { FoilGradient, StampCard, useFoilId } from "../StampCard";
import { CardEmblem } from "./CardEmblem";
import { cardColors, cardStyle } from "./cardPalette";
import {
  CARD_PALETTES,
  CARD_TEMPLATES,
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
import { Stamp } from "./Stamp";

const PARTS = [
  { id: "models", label: "Modelos" },
  { id: "colors", label: "Cores" },
  { id: "backdrop", label: "Fundo" },
  { id: "frame", label: "Moldura" },
  { id: "emblem", label: "Ilustração" },
  { id: "stamps", label: "Selos" },
  { id: "words", label: "Textos" },
  { id: "logo", label: "Logo" },
] as const;
type Part = (typeof PARTS)[number]["id"];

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
  businessName,
  design,
  logo,
  onChange,
  rewardName,
}: {
  businessName: string;
  design: CardDesign;
  logo: BusinessLogoState;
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
      <ChoiceTiles
        label="Ilustração do topo"
        labels={EMBLEM_LABELS}
        onChange={(emblem) => onChange({ emblem })}
        options={CARD_EMBLEMS}
        render={(emblem) => (
          <span className="studio-swatch is-wide" style={swatch}>
            <CardEmblem kind={emblem} />
          </span>
        )}
        size="small"
        value={design.emblem}
      />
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
          onClick={() => onChange(surpriseLook())}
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
            if (template) onChange(template.look);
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
    words: (
      <>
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
          <span className="label">Frase ao lado do seu nome (opcional)</span>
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
