"use client";

import type {
  AdminUser,
  AdminUserList,
  AdminUserSort,
  AdminUserStatus,
} from "@avenly-ia/public-api-contract";
import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { USER_STATUS, WHATSAPP_STATUS } from "@/lib/copy";
import { formatAgo, formatCount, formatUsd, plural } from "@/lib/format";
import { useHref, usePeriod } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Badge } from "@/ui/Badge";
import { Icon } from "@/ui/Icon";
import { Empty, Page } from "@/ui/Page";

const SORTS: ReadonlyArray<{ id: AdminUserSort; label: string }> = [
  { id: "cost", label: "Maior custo de IA" },
  { id: "aiReplies", label: "Mais mensagens da IA" },
  { id: "customersServed", label: "Mais clientes atendidas" },
  { id: "lastSeen", label: "Uso mais recente" },
  { id: "created", label: "Cadastro mais recente" },
  { id: "name", label: "Nome" },
];
const STATUSES = Object.keys(USER_STATUS) as AdminUserStatus[];

export function UsersScreen() {
  const { period } = usePeriod();
  const { filters, setFilter } = useUserFilters();
  const live = useLive<AdminUserList>("/v1/admin/users", {
    ...period,
    ...filters,
  });
  const all = live.data
    ? Object.values(live.data.statusCounts).reduce((sum, item) => sum + item, 0)
    : null;

  return (
    <Page
      filters={
        <div className="adm-user-filters">
          <SearchField
            onSearch={(value) => setFilter("search", value)}
            value={filters.search ?? ""}
          />
          <label className="adm-inline-field">
            <span className="sr-only">Situação</span>
            <select
              className="input"
              onChange={(event) => setFilter("status", event.target.value)}
              value={filters.status ?? ""}
            >
              <option value="">
                Todas as situações{all === null ? "" : ` (${all})`}
              </option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {USER_STATUS[status].label}
                  {live.data ? ` (${live.data.statusCounts[status]})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="adm-inline-field">
            <span className="sr-only">Ordenar por</span>
            <select
              className="input"
              onChange={(event) => setFilter("sort", event.target.value)}
              value={filters.sort}
            >
              {SORTS.map((sort) => (
                <option key={sort.id} value={sort.id}>
                  {sort.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      }
      live={live}
      readAt={(data) => data.generatedAt}
      subtitle="Quem usa a Avenly, quanto consome e quem atende"
      title="Usuários"
    >
      {(data) => (
        <section className="card adm-card">
          <header className="adm-card-head">
            <h2>{plural(data.total, "usuário", "usuários")}</h2>
          </header>
          {data.items.length === 0 ? (
            <Empty>
              {filters.search || filters.status
                ? "Nenhum usuário com esses filtros."
                : "Nenhum usuário cadastrado ainda."}
            </Empty>
          ) : (
            <UserTable items={data.items} />
          )}
          <Pages
            onChange={(page) => setFilter("page", String(page))}
            page={data.page}
            pages={Math.ceil(data.total / data.pageSize)}
          />
        </section>
      )}
    </Page>
  );
}

function UserTable({ items }: { items: AdminUser[] }) {
  const href = useHref();
  return (
    <div className="adm-table-scroll">
      <table className="adm-table adm-stack">
        <thead>
          <tr>
            <th scope="col">Usuário</th>
            <th scope="col">Situação</th>
            <th scope="col">WhatsApp</th>
            <th className="is-number" scope="col">
              Custo da IA
            </th>
            <th className="is-number" scope="col">
              Mensagens da IA
            </th>
            <th className="is-number" scope="col">
              Clientes atendidas
            </th>
            <th scope="col">Último uso</th>
          </tr>
        </thead>
        <tbody>
          {items.map((user) => (
            <tr key={user.id}>
              <th scope="row">
                <Link href={href(`/usuarios/${user.id}`)}>
                  {user.businessName}
                </Link>
                <span className="adm-stat-hint">{user.email}</span>
              </th>
              <td data-label="Situação">
                <Badge {...USER_STATUS[user.status]} />
              </td>
              <td data-label="WhatsApp">
                {WHATSAPP_STATUS[user.whatsapp].label}
              </td>
              <td className="is-number" data-label="Custo da IA">
                {formatUsd(user.usage.costUsd)}
              </td>
              <td className="is-number" data-label="Mensagens da IA">
                {formatCount(user.usage.aiReplies)}
              </td>
              <td className="is-number" data-label="Clientes atendidas">
                {formatCount(user.usage.customersServed)}
              </td>
              <td data-label="Último uso">
                {user.lastSeenAt ? formatAgo(user.lastSeenAt) : "Nunca"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pages({
  onChange,
  page,
  pages,
}: {
  onChange: (page: number) => void;
  page: number;
  pages: number;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Páginas" className="adm-pages">
      <button
        aria-label="Página anterior"
        className="icon-btn"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        type="button"
      >
        <Icon name="chevron-left" />
      </button>
      <span>
        {page} de {pages}
      </span>
      <button
        aria-label="Próxima página"
        className="icon-btn"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
        type="button"
      >
        <Icon name="chevron-right" />
      </button>
    </nav>
  );
}

/** Busca enquanto digita, com uma pausa curta para não pedir a cada letra. */
function SearchField({
  onSearch,
  value,
}: {
  onSearch: (value: string) => void;
  value: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = window.setTimeout(() => onSearch(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [onSearch, text, value]);
  return (
    <label className={clsx("adm-inline-field", "is-search")}>
      <span className="sr-only">Buscar usuário</span>
      <Icon name="search" />
      <input
        className="input"
        onChange={(event) => setText(event.target.value)}
        placeholder="Buscar por nome, negócio ou e-mail"
        type="search"
        value={text}
      />
    </label>
  );
}

const PARAMS = {
  search: "busca",
  status: "situacao",
  sort: "ordem",
  page: "pagina",
} as const;

function useUserFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const status = params.get(PARAMS.status);
  const sort = params.get(PARAMS.sort);
  const filters = {
    search: params.get(PARAMS.search) ?? undefined,
    status: STATUSES.find((item) => item === status),
    sort: SORTS.find((item) => item.id === sort)?.id ?? "cost",
    page: Number(params.get(PARAMS.page)) || 1,
  };
  const [setFilter] = useState(
    () => (key: keyof typeof PARAMS, value: string) => {
      const next = new URLSearchParams(window.location.search);
      if (value) next.set(PARAMS[key], value);
      else next.delete(PARAMS[key]);
      // Outro filtro começa da primeira página.
      if (key !== "page") next.delete(PARAMS.page);
      const search = next.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, {
        scroll: false,
      });
    },
  );
  return { filters, setFilter };
}
