"use client";

import clsx from "clsx";

import {
  CARD_ALIGNS,
  CARD_SIZE_MAX,
  CARD_SIZE_MIN,
  type CardDesign,
} from "@/data";

type Part = keyof CardDesign["sizes"];

const ALIGN_LABELS = {
  center: "No centro",
  left: "À esquerda",
  right: "À direita",
} as const;

/** De que lado fica uma parte do cartão. */
export function AlignField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: CardDesign["textAlign"]) => void;
  value: CardDesign["textAlign"];
}) {
  return (
    <div aria-label={label} className="studio-align" role="group">
      <span className="label">{label}</span>
      <div>
        {CARD_ALIGNS.map((align) => (
          <button
            aria-pressed={align === value}
            className={clsx(align === value && "is-checked")}
            key={align}
            onClick={() => onChange(align)}
            type="button"
          >
            {ALIGN_LABELS[align]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** O tamanho de uma parte, em porcentagem do normal. */
export function SizeField({
  label,
  onChange,
  part,
  sizes,
}: {
  label: string;
  onChange: (sizes: CardDesign["sizes"]) => void;
  part: Part;
  sizes: CardDesign["sizes"];
}) {
  return (
    <label className="studio-size">
      <span className="label">{label}</span>
      <input
        aria-valuetext={`${sizes[part]}%`}
        max={CARD_SIZE_MAX}
        min={CARD_SIZE_MIN}
        onChange={(event) =>
          onChange({ ...sizes, [part]: Number(event.target.value) })
        }
        step={5}
        type="range"
        value={sizes[part]}
      />
      <span aria-hidden="true" className="studio-size-value">
        {sizes[part]}%
      </span>
    </label>
  );
}
