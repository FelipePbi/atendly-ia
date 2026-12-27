"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Icon } from "@/shared/icons/Icon";
import { useLeaveGhost } from "@/shared/motion/leaveGhost";
import { useSwipeBack } from "@/shared/motion/swipeBack";

export type PushedBarMenuItem = {
  label: string;
  onSelect: () => void;
};

type PushedBarProps = {
  /** Sem ele não há voltar: só o `⋯` (painel do Dia ao lado da lista, D-165). */
  backHref?: string;
  backIcon?: "chevron-left" | "x";
  backLabel?: string;
  /** Esconde o voltar de 1024 px em diante, mesmo com título (N1): a lista já está ao lado. */
  hideBackWide?: boolean;
  /** `h2` quando outro cabeçalho da tela já é o `h1` (lista em painel na rota do hub). */
  headingLevel?: "h1" | "h2";
  /** Título centralizado da barra (CL4, S4); sem ele o voltar some de 1024 px em diante (CL5). */
  title?: string;
  /** Linha pequena sob o título, como "alterações não salvas" (S4). */
  subtitle?: string;
  menuItems?: PushedBarMenuItem[];
  menuLabel?: string;
  /**
   * Voltar arrastando da borda esquerda no celular e no tablet (D-198). Por
   * padrão só com o chevron: o `x` fecha um formulário, e um arrasto sem
   * querer não pode jogar fora o que a pessoa digitou.
   */
  swipeBack?: boolean;
};

/**
 * Barra própria da tela empurrada: voltar à esquerda e menu `⋯` à direita.
 * De 1024 px em diante a lista fica ao lado e o voltar some (continua
 * ocupando o lugar para o título não pular), como no quadro do protótipo.
 */
export function PushedBar({
  backHref,
  backIcon = "chevron-left",
  backLabel,
  headingLevel: Heading = "h1",
  hideBackWide = false,
  subtitle,
  title,
  menuItems,
  menuLabel = "Mais ações",
  swipeBack = backIcon === "chevron-left",
}: PushedBarProps) {
  const [open, setOpen] = useState(false);
  useSwipeBack({ enabled: swipeBack, href: backHref });
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useLeaveGhost(menuRef, open);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div className="pushed-bar">
      {backHref && (
        <Link
          aria-label={backLabel}
          className={clsx(
            "pushed-bar-back",
            title && "is-titled",
            hideBackWide && "is-hidden-wide",
          )}
          data-motion="back"
          href={backHref}
        >
          <Icon name={backIcon} />
        </Link>
      )}
      {title && (
        <div className="pushed-bar-title">
          <Heading>{title}</Heading>
          {subtitle && <span>{subtitle}</span>}
        </div>
      )}
      {title && !(menuItems && menuItems.length > 0) && (
        <span aria-hidden="true" className="pushed-bar-spacer" />
      )}
      {menuItems && menuItems.length > 0 && (
        <div
          className="dropdown pushed-bar-menu"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !open) return;
            event.preventDefault();
            setOpen(false);
            event.currentTarget
              .querySelector<HTMLButtonElement>(".pushed-bar-more")
              ?.focus();
          }}
          ref={rootRef}
        >
          <button
            aria-controls={open ? menuId : undefined}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label={menuLabel}
            className="pushed-bar-more"
            type="button"
            onClick={() => setOpen((value) => !value)}
          >
            <Icon name="dots" />
          </button>
          {open && (
            <div className="menu" id={menuId} ref={menuRef} role="menu">
              {menuItems.map((item) => (
                <button
                  className="menu-item"
                  key={item.label}
                  role="menuitem"
                  type="button"
                  onClick={(event) => {
                    // O item some com o menu: a janela que ele abre devolve o
                    // foco a quem o tinha, então quem fica com ele é o "⋯"
                    // (revisão de 2026-12-25: caía no início da página).
                    event.currentTarget
                      .closest(".pushed-bar-menu")
                      ?.querySelector<HTMLButtonElement>(".pushed-bar-more")
                      ?.focus();
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
