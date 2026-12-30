"use client";

import { type RefObject, useEffect, useId, useRef, useState } from "react";

import { type Customer, type CustomerList } from "@/data";
import { initials } from "@/features/customers/initials";
import { Icon } from "@/shared/icons/Icon";
import { displayPhone, extractPhoneDigits } from "@/shared/phone";
import { matchesPerson, searchText } from "@/shared/searchText";
import { ContactPhoto, customerPhotoUrl } from "@/shared/ui/ContactPhoto";

import { parseDate } from "./occupancy";

/** Enche a grade em 1, 2, 3 ou 4 colunas. */
const SUGGESTED_CUSTOMERS = 12;

export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest}`;
}

export function weekdayShort(date: string): string {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
    .format(parseDate(date))
    .replace(".", "")
    .toLowerCase();
}

export function personLabel(customer: Customer): string {
  return (
    customer.name ??
    (customer.phone ? displayPhone(customer.phone, "") : null) ??
    "Cliente sem identificação"
  );
}

/**
 * Quem já está cadastrada com este mesmo nome. Digitar o nome inteiro sem
 * tocar na sugestão criava outra pessoa igual, sem telefone, e o atendimento
 * saía do histórico da cliente de verdade (revisão de 2026-12-25).
 */
export function sameNameCustomers(
  customers: CustomerList | null,
  name: string,
): Customer[] {
  const wanted = searchText(name);
  if (!wanted || !customers || customers.managedExternally) return [];
  return customers.items.filter(
    (item) => searchText(item.name ?? "") === wanted,
  );
}

/** Telefone começado e sem DDD ou incompleto; em branco é permitido. */
export function isPhoneIncomplete(phone: string): boolean {
  return phone.trim().length > 0 && extractPhoneDigits(phone).length < 10;
}

/** Serviços à vista antes de "Ver outros serviços" (D-170, D-258). */
export const MOST_USED_SERVICES = 11;

/**
 * Mais usados primeiro (D-170): `usageCount` decrescente, que é o número de
 * atendimentos não cancelados dos últimos 90 dias; empate, ou negócio sem
 * atendimentos, fica na ordem do catálogo (a ordenação é estável).
 */
export function servicesByUsage<T extends { usageCount?: number }>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (left, right) => (right.usageCount ?? 0) - (left.usageCount ?? 0),
  );
}

/** Quem foi atendida por último vem primeiro: é quem costuma voltar a marcar. */
function byLastVisit(left: Customer, right: Customer): number {
  return (right.lastAppointment?.date ?? "").localeCompare(
    left.lastAppointment?.date ?? "",
  );
}

/**
 * O passo "Cliente" (D-258): a busca e as pessoas, na tela inteira. Tocar em
 * alguém já leva ao serviço. Um nome que não existe vira cadastro ali mesmo, só
 * com o telefone a mais, e opcional.
 */
export function CustomerStep({
  customers,
  name,
  newCustomer,
  onChoose,
  onCommitName,
  onName,
  onPhone,
  phone,
  phoneIncomplete,
  sameName,
  selectedId,
  titleRef,
}: {
  customers: CustomerList | null;
  name: string;
  /** O nome digitado foi assumido como cliente nova. */
  newCustomer: boolean;
  onChoose: (customer: Customer) => void;
  onCommitName: () => void;
  onName: (value: string) => void;
  onPhone: (value: string) => void;
  phone: string;
  /** O telefone digitado não dá para usar: diz isso no próprio campo. */
  phoneIncomplete: boolean;
  /** Cadastradas com o nome digitado. */
  sameName: Customer[];
  selectedId: string | null;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const phoneErrorId = useId();
  const phoneRef = useRef<HTMLInputElement>(null);
  // O aviso do telefone espera a pessoa sair do campo: no meio da digitação
  // todo número está incompleto.
  const [phoneLeft, setPhoneLeft] = useState(false);
  const phoneWarning = phoneIncomplete && phoneLeft;
  const query = name.trim();
  const registered =
    customers && !customers.managedExternally ? customers.items : [];
  // Quem tem o mesmo nome vem primeiro: é por ela que a tela pergunta.
  const found = query
    ? [
        ...sameName,
        ...registered.filter(
          (item) => !sameName.includes(item) && matchesPerson(query, item),
        ),
      ]
    : [...registered].sort(byLastVisit);
  const matches = found.slice(0, SUGGESTED_CUSTOMERS);

  useEffect(() => {
    if (newCustomer) phoneRef.current?.focus();
  }, [newCustomer]);

  if (newCustomer) {
    return (
      <div className="booking-panel">
        <h2 ref={titleRef} tabIndex={-1}>
          Novo cliente
        </h2>
        <div className="booking-new-customer">
          <span aria-hidden="true" className="agenda-new-avatar">
            {initials(query)}
          </span>
          <strong>{query}</strong>
          <button
            className="booking-link"
            onClick={() => onName(name)}
            type="button"
          >
            Trocar
          </button>
        </div>
        <label className="field booking-phone">
          <span className="label">Telefone (opcional)</span>
          <input
            aria-describedby={phoneWarning ? phoneErrorId : undefined}
            aria-invalid={phoneWarning || undefined}
            className="input"
            inputMode="tel"
            onBlur={() => setPhoneLeft(true)}
            onChange={(event) => onPhone(event.target.value)}
            ref={phoneRef}
            value={phone}
          />
          {phoneWarning && (
            <span className="agenda-new-phone-hint" id={phoneErrorId}>
              Informe o número com DDD ou deixe em branco.
            </span>
          )}
        </label>
        <p className="booking-hint">
          Com o telefone, ela recebe lembrete e aviso pelo WhatsApp.
        </p>
      </div>
    );
  }

  return (
    <div className="booking-panel">
      <h2 ref={titleRef} tabIndex={-1}>
        Quem você vai atender?
      </h2>
      <div className="booking-search">
        <Icon name="search" />
        <input
          aria-label="Nome do cliente"
          autoComplete="off"
          className="input"
          onChange={(event) => onName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !query) return;
            event.preventDefault();
            // Enter fica com a única encontrada, ou cadastra quem não existe.
            if (found.length === 1 && found[0]) onChoose(found[0]);
            else if (found.length === 0) onCommitName();
          }}
          placeholder={
            registered.length > 0
              ? "Buscar ou cadastrar cliente"
              : "Nome do cliente"
          }
          value={name}
        />
      </div>
      {sameName.length > 0 && (
        <p className="agenda-new-same-name" role="status">
          {sameName.length === 1
            ? "Já existe um cadastro com este nome. Toque nele para agendar para a mesma pessoa."
            : `Já existem ${sameName.length} cadastros com este nome. Toque em um deles para agendar para a mesma pessoa.`}
        </p>
      )}
      <ul aria-label="Clientes" className="booking-tiles is-people">
        {matches.map((item) => (
          <li key={item.id}>
            <button
              className={
                item.id === selectedId
                  ? "booking-tile is-selected"
                  : "booking-tile"
              }
              onClick={() => onChoose(item)}
              type="button"
            >
              <span aria-hidden="true" className="agenda-new-avatar">
                {initials(personLabel(item))}
                <ContactPhoto src={customerPhotoUrl(item.id)} />
              </span>
              <span className="booking-tile-text">
                <strong>{personLabel(item)}</strong>
                {item.name && item.phone && (
                  <small>{displayPhone(item.phone, "")}</small>
                )}
              </span>
            </button>
          </li>
        ))}
        {query && (
          <li>
            <button
              className="booking-tile is-dashed"
              onClick={onCommitName}
              type="button"
            >
              <Icon name="plus" />
              <span className="booking-tile-text">
                <strong>
                  {sameName.length > 0
                    ? "É outra pessoa: cadastrar com o mesmo nome"
                    : `Cadastrar “${query}”`}
                </strong>
              </span>
            </button>
          </li>
        )}
      </ul>
      {found.length > matches.length && (
        <p className="booking-hint">
          {query
            ? `Mais ${found.length - matches.length} com este nome: continue digitando.`
            : `Você tem ${found.length} clientes: digite o nome para achar as outras.`}
        </p>
      )}
    </div>
  );
}
