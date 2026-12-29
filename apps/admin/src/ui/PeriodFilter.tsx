"use client";

import clsx from "clsx";
import { type FormEvent, useState } from "react";

import { formText } from "@/lib/form";
import { todayInput } from "@/lib/format";
import { RANGE_OPTIONS, usePeriod } from "@/lib/period";

export function PeriodFilter() {
  const { period, setPeriod } = usePeriod();
  const [open, setOpen] = useState(period.range === "custom");
  const [invalid, setInvalid] = useState(false);
  const custom = open || period.range === "custom";
  const today = todayInput();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const from = formText(event.currentTarget, "from");
    const to = formText(event.currentTarget, "to");
    const valid = Boolean(from && to) && from <= to && from <= today;
    setInvalid(!valid);
    if (valid) setPeriod({ range: "custom", from, to });
  }

  return (
    <div className="adm-period">
      <div aria-label="Período" className="adm-segmented" role="group">
        {RANGE_OPTIONS.map((option) => {
          const active =
            option.id === "custom"
              ? custom
              : !custom && period.range === option.id;
          return (
            <button
              aria-pressed={active}
              className={clsx("adm-segment", active && "is-active")}
              key={option.id}
              onClick={() => {
                setInvalid(false);
                setOpen(option.id === "custom");
                if (option.id !== "custom") setPeriod({ range: option.id });
              }}
              type="button"
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {custom && (
        <form className="adm-period-custom" noValidate onSubmit={apply}>
          <label>
            <span>De</span>
            <input
              className="input"
              defaultValue={period.from}
              max={today}
              name="from"
              type="date"
            />
          </label>
          <label>
            <span>Até</span>
            <input
              className="input"
              defaultValue={period.to ?? today}
              max={today}
              name="to"
              type="date"
            />
          </label>
          <button className="btn btn-primary" type="submit">
            Aplicar
          </button>
          {invalid && (
            <p className="adm-period-error" role="alert">
              Escolha as duas datas, com a primeira antes da segunda.
            </p>
          )}
        </form>
      )}
    </div>
  );
}
