"use client";

import clsx from "clsx";
import { type ReactNode, useId } from "react";

import { Icon } from "@/shared/icons/Icon";

/** Uma escolha entre desenhos. O nome vai escrito embaixo de cada um. */
export function ChoiceTiles<T extends string>({
  label,
  labels,
  onChange,
  options,
  render,
  size,
  value,
}: {
  label: string;
  labels: Readonly<Record<T, string>>;
  onChange: (value: T) => void;
  options: readonly T[];
  render: (value: T) => ReactNode;
  size: "card" | "page" | "small";
  value: T | null;
}) {
  const name = useId();
  return (
    <fieldset className={`studio-choice is-${size}`}>
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label
            className={clsx("studio-tile", option === value && "is-checked")}
            key={option}
          >
            <input
              aria-label={labels[option]}
              checked={option === value}
              className="sr-only"
              name={name}
              onChange={() => onChange(option)}
              type="radio"
            />
            {/* O desenho só ilustra: quem não vê ouve o nome, e não o cartão. */}
            <span aria-hidden="true" className="studio-art">
              {render(option)}
            </span>
            <span aria-hidden="true" className="studio-tile-name">
              {option === value && <Icon name="check" />}
              {labels[option]}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Uma cor livre, com o seletor do próprio aparelho. */
export function ColorField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label className="studio-color">
      <input
        onChange={(event) => onChange(event.target.value)}
        type="color"
        value={value}
      />
      <span>{label}</span>
    </label>
  );
}
