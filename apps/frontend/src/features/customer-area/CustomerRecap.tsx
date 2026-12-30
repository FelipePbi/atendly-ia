"use client";

import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import type { AreaDesign, CustomerArea } from "@/data";
import { sparkle } from "@/features/loyalty/design/shapes";
import { Icon } from "@/shared/icons/Icon";
import { cycleFocus } from "@/shared/ui/focusCycle";

import { areaStyle } from "./areaPalette";
import { whatsappUrl } from "./customerAreaCopy";
import { RecapColors, useRecapColor } from "./RecapColors";
import { firstBookingMessage, MONTHS, sinceLabel } from "./recapCopy";
import { StoryMaker } from "./StoryMaker";

type Recap = NonNullable<CustomerArea["recap"]>;

/**
 * A retrospectiva da cliente (D-267): o ano dela em telas cheias, uma por
 * toque. Não passa sozinha, para cada uma ler no próprio tempo. Tela sem dado
 * não existe, e nada aqui compara com o ano anterior.
 */
export function CustomerRecap({
  area,
  onClose,
  page,
  recap,
}: {
  area: CustomerArea;
  onClose: () => void;
  page: AreaDesign;
  recap: Recap;
}) {
  const [index, setIndex] = useState(0);
  const [making, setMaking] = useState(false);
  const root = useRef<HTMLElement>(null);
  const color = useRecapColor(page);
  const [painting, setPainting] = useState(false);
  const { design } = color.current;
  const style = useMemo(() => areaStyle(design), [design]);
  const slides = slidesOf(area, recap);
  const last = slides.length - 1;
  const go = (step: number) =>
    setIndex((now) => Math.min(last, Math.max(0, now + step)));

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (event.key === "Escape") {
        if (painting) setPainting(false);
        else if (making) setMaking(false);
        else onClose();
      }
      // Nas cores, a seta troca de cor, e não de tela.
      const picking = event.target instanceof HTMLInputElement;
      if (!making && !picking && event.key === "ArrowRight") go(1);
      if (!making && !picking && event.key === "ArrowLeft") go(-1);
      if (event.key === "Tab" && root.current) cycleFocus(root.current, event);
    };
  });
  useEffect(() => {
    const before =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    document.body.classList.add("has-overlay");
    const onKey = (event: KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("has-overlay");
      document.removeEventListener("keydown", onKey);
      before?.focus();
    };
  }, []);
  // Trocar de tela pode tirar da página o botão que tinha o foco.
  useEffect(() => {
    if (!root.current?.contains(document.activeElement)) root.current?.focus();
  }, [index, making]);

  return createPortal(
    <section
      aria-label={`Sua retrospectiva de ${recap.year}`}
      aria-modal="true"
      className="recap"
      data-tone={making ? "paper" : slides[index].tone}
      ref={root}
      role="dialog"
      style={style}
      tabIndex={-1}
    >
      <header className="recap-top">
        {making ? (
          <button
            className="recap-back"
            onClick={() => setMaking(false)}
            type="button"
          >
            <Icon name="chevron-left" />
            Voltar
          </button>
        ) : (
          <span
            aria-label={`Tela ${index + 1} de ${slides.length}`}
            className="recap-steps"
            role="img"
          >
            {slides.map((slide, order) => (
              <i data-done={order <= index} key={slide.name} />
            ))}
          </span>
        )}
        {!making && (
          <button
            aria-expanded={painting}
            aria-label="Mudar a cor"
            className="recap-close"
            onClick={() => setPainting((now) => !now)}
            type="button"
          >
            <Icon name="palette" />
          </button>
        )}
        <button
          aria-label="Fechar retrospectiva"
          className="recap-close"
          onClick={onClose}
          type="button"
        >
          <Icon name="x" />
        </button>
      </header>
      {painting && !making && (
        <div className="recap-tray">
          <RecapColors {...color} />
        </div>
      )}
      {making ? (
        <StoryMaker
          businessName={area.businessName}
          colors={<RecapColors {...color} />}
          page={design}
          recap={recap}
          referral={area.referral}
        />
      ) : (
        <>
          <Shapes />
          <div aria-live="polite" className="recap-slide" key={index}>
            {slides[index].body}
          </div>
          <footer className="recap-foot">
            {index === last && (
              <div className="recap-end">
                <button
                  className="recap-btn"
                  data-act="STORY"
                  onClick={() => {
                    setPainting(false);
                    setMaking(true);
                  }}
                  type="button"
                >
                  <Icon name="spark" />
                  Criar story
                </button>
                {area.whatsappNumber && (
                  <a
                    className="recap-btn is-quiet"
                    data-act="BOOK"
                    href={whatsappUrl(
                      area.whatsappNumber,
                      firstBookingMessage(area.businessName, recap.year + 1),
                    )}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Marcar o primeiro horário de {recap.year + 1}
                  </a>
                )}
              </div>
            )}
            <div className="recap-nav">
              <button
                disabled={index === 0}
                onClick={() => go(-1)}
                type="button"
              >
                Voltar
              </button>
              {index < last && (
                <button
                  className="recap-btn"
                  onClick={() => go(1)}
                  type="button"
                >
                  Continuar
                </button>
              )}
            </div>
          </footer>
        </>
      )}
    </section>,
    document.body,
  );
}

interface Slide {
  body: ReactNode;
  name: string;
  tone: "accent" | "buddy" | "ink" | "paper";
}

function slidesOf(area: CustomerArea, recap: Recap): Slide[] {
  const name = area.customerName;
  return [
    {
      name: "start",
      tone: "accent",
      body: (
        <>
          <p>{name ? `${name}, este foi o` : "Este foi o"}</p>
          <h2>
            seu <Big>{String(recap.year)}</Big>
          </h2>
          {area.businessName && <p>{area.businessName}</p>}
        </>
      ),
    },
    {
      name: "visits",
      tone: "paper",
      body: (
        <>
          <p>Você veio</p>
          <h2>
            <Big>{String(recap.visits)}</Big> vezes
          </h2>
          {recap.topMonth && (
            <>
              <ol aria-hidden="true" className="recap-months">
                {MONTHS.map((month, order) => (
                  <li
                    data-top={order + 1 === recap.topMonth}
                    key={month}
                    style={{ "--order": order } as CSSProperties}
                  >
                    {month[0].toUpperCase()}
                  </li>
                ))}
              </ol>
              <p>
                O mês em que você mais veio foi{" "}
                <strong>{MONTHS[recap.topMonth - 1]}</strong>.
              </p>
            </>
          )}
        </>
      ),
    },
    ...(recap.favoriteService
      ? [
          {
            name: "favorite",
            tone: "buddy" as const,
            body: (
              <>
                <p>O que você mais fez</p>
                <h2 className="is-name">{recap.favoriteService}</h2>
              </>
            ),
          },
        ]
      : []),
    {
      name: "since",
      tone: "ink",
      body: (
        <>
          <p>Cliente desde</p>
          <h2 className="is-name">{sinceLabel(recap.since)}</h2>
          <p>Que bom ter você por aqui.</p>
        </>
      ),
    },
    {
      name: "end",
      tone: "accent",
      body: (
        <>
          <p>{name ? `${name}, que venha` : "Que venha"}</p>
          <h2>
            <Big>{String(recap.year + 1)}</Big>
          </h2>
        </>
      ),
    },
  ];
}

/** Um algarismo de cada vez; quem ouve a tela ouve o número inteiro. */
function Big({ children }: { children: string }) {
  return (
    <span className="recap-big">
      <span className="sr-only">{children}</span>
      {[...children].map((digit, order) => (
        <span
          aria-hidden="true"
          key={order}
          style={{ "--order": order } as CSSProperties}
        >
          {digit}
        </span>
      ))}
    </span>
  );
}

function Shapes() {
  return (
    <span aria-hidden="true" className="recap-shapes">
      <i />
      <i />
      {[0, 1, 2].map((shape) => (
        <svg key={shape} viewBox="0 0 24 24">
          <path d={sparkle(12, 12, 12)} />
        </svg>
      ))}
    </span>
  );
}
