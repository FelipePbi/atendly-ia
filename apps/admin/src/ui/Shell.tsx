"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";

import { ApiError, logout, session } from "@/lib/api";
import { useHref } from "@/lib/period";
import { toggleTheme } from "@/lib/theme";

import { BrandMark, Loading } from "./Brand";
import { Icon, type IconName } from "./Icon";

const DESTINATIONS: ReadonlyArray<{
  href: string;
  icon: IconName;
  label: string;
}> = [
  { href: "/", icon: "nav-home", label: "Visão geral" },
  { href: "/usuarios", icon: "users", label: "Usuários" },
  { href: "/funcoes", icon: "nav-sliders", label: "Funções" },
  { href: "/ia", icon: "spark", label: "Consumo da IA" },
  { href: "/saude", icon: "shield", label: "Saúde" },
  { href: "/whatsapp", icon: "nav-chat", label: "WhatsApp" },
  { href: "/registro", icon: "nav-list", label: "Registro" },
];

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const href = useHref();
  const [email, setEmail] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    session()
      .then((value) => current && setEmail(value.email))
      .catch((error: unknown) => {
        if (!current) return;
        // Sem sessão, ou com a área desligada, só a entrada tem o que dizer.
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 404)
        ) {
          router.replace("/login");
          return;
        }
        setFailed(
          error instanceof Error ? error.message : "Não foi possível abrir.",
        );
      });
    return () => {
      current = false;
    };
  }, [router]);

  if (failed) {
    return (
      <main className="adm-gate">
        <div className="error-state" role="alert">
          <div className="state-icon">
            <Icon name="alert" />
          </div>
          <h3>A administração não abriu</h3>
          <p>{failed}</p>
          <button
            className="btn btn-primary"
            onClick={() => window.location.reload()}
            type="button"
          >
            Tentar de novo
          </button>
        </div>
      </main>
    );
  }
  if (!email) {
    return (
      <main className="adm-gate">
        <Loading label="Abrindo a administração" />
      </main>
    );
  }

  const isActive = (target: string) =>
    target === "/" ? pathname === "/" : pathname.startsWith(target);
  const leave = () =>
    void logout()
      .catch(() => undefined)
      .then(() => router.replace("/login"));

  return (
    <div className="app-frame">
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <aside className="sidebar">
        <div className="sidebar-brand adm-brand">
          <Link
            aria-label="Avenly, visão geral"
            className="brand"
            href={href("/")}
          >
            <BrandMark />
            <span>Avenly</span>
          </Link>
          <span className="adm-tag">Admin</span>
        </div>
        <nav aria-label="Principal" className="nav">
          {DESTINATIONS.map((item) => (
            <Link
              aria-current={isActive(item.href) ? "page" : undefined}
              className={clsx("nav-item", isActive(item.href) && "is-active")}
              href={href(item.href)}
              key={item.href}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p className="adm-account">{email}</p>
          <AccountButtons onLeave={leave} />
        </div>
      </aside>
      <main id="conteudo" tabIndex={-1}>
        <div className="adm-topbar">
          <span className="brand">
            <BrandMark />
            <span>Avenly</span>
          </span>
          <span className="adm-tag">Admin</span>
          <AccountButtons compact onLeave={leave} />
        </div>
        {children}
      </main>
      <nav aria-label="Principal" className="bottom-nav adm-bottom-nav">
        {DESTINATIONS.map((item) => (
          <Link
            aria-current={isActive(item.href) ? "page" : undefined}
            className={clsx(
              "bottom-nav-item",
              isActive(item.href) && "is-active",
            )}
            href={href(item.href)}
            key={item.href}
          >
            <Icon name={item.icon} />
            <span>{SHORT_LABELS[item.href] ?? item.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

const SHORT_LABELS: Record<string, string> = { "/": "Geral", "/ia": "IA" };

function AccountButtons({
  compact = false,
  onLeave,
}: {
  compact?: boolean;
  onLeave: () => void;
}) {
  return (
    <div className="adm-account-buttons">
      <button
        aria-label="Trocar entre claro e escuro"
        className="icon-btn"
        onClick={toggleTheme}
        type="button"
      >
        <Icon className="adm-when-light" name="moon" />
        <Icon className="adm-when-dark" name="sun" />
      </button>
      <button
        aria-label="Sair"
        className={compact ? "icon-btn" : "btn btn-tertiary adm-leave"}
        onClick={onLeave}
        type="button"
      >
        <Icon name="logout" />
        {!compact && <span>Sair</span>}
      </button>
    </div>
  );
}
