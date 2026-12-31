"use client";

import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import type { AreaDesign, CustomerArea } from "@/data";
import { seeded } from "@/features/loyalty/design/shapes";
import { Icon } from "@/shared/icons/Icon";
import { cycleFocus } from "@/shared/ui/focusCycle";

import { areaStyle } from "./areaPalette";
import { whatsappUrl } from "./customerAreaCopy";
import {
  OwnPhotoBanner,
  type OwnPhotoControls,
  OwnPhotoPrompt,
  SLOT_COPY,
} from "./OwnPhotoPrompt";
import { useOwnPhotos } from "./ownPhotos";
import { PhotoFramer } from "./PhotoFramer";
import {
  isNatural,
  type OwnSlot,
  recapArt,
  type RecapScene,
  SLOT_OF,
} from "./recapArt";
import { RecapColors, useRecapColor } from "./RecapColors";
import {
  firstBookingMessage,
  MONTHS,
  sinceLabel,
  visitsPhrase,
} from "./recapCopy";
import { StoryMaker } from "./StoryMaker";
import { noteAreaAction } from "./useAreaVisits";

type Recap = NonNullable<CustomerArea["recap"]>;

/**
 * A retrospectiva da cliente (D-267): o ano dela em telas cheias, uma por
 * toque. Não passa sozinha, para cada uma ler no próprio tempo. Tela sem dado
 * não existe, e nada aqui compara com o ano anterior.
 */
export function CustomerRecap({
  area,
  code,
  onClose,
  page,
  recap,
}: {
  area: CustomerArea;
  /** O do link dela: as fotos deste aparelho são por link. */
  code: string;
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
  const { photos, put } = useOwnPhotos(code);
  const [framing, setFraming] = useState<{ file: File; slot: OwnSlot } | null>(
    null,
  );
  const controls: OwnPhotoControls = {
    photos,
    pick: (slot, file) => {
      setPainting(false);
      setFraming({ file, slot });
    },
    remove: (slot) => put(slot, null),
  };
  const art = useMemo(() => recapArt(area, photos), [area, photos]);
  const slides = slidesOf(
    area,
    recap,
    art.eyes,
    design.theme === "nocturne",
  );
  const last = slides.length - 1;
  const slot = SLOT_OF[slides[index].name];
  const go = (step: number) =>
    setIndex((now) => Math.min(last, Math.max(0, now + step)));

  // A foto da próxima tela já vem vindo: ela abre pronta.
  const ahead = art.scenes[slides[Math.min(last, index + 1)].name];
  useEffect(() => {
    new Image().src = ahead;
  }, [ahead]);

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (event.key === "Escape") {
        if (framing) setFraming(null);
        else if (painting) setPainting(false);
        else if (making) setMaking(false);
        else onClose();
      }
      // Nas cores, a seta troca de cor, e não de tela.
      const picking = event.target instanceof HTMLInputElement;
      const still = making || framing || picking;
      if (!still && event.key === "ArrowRight") go(1);
      if (!still && event.key === "ArrowLeft") go(-1);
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
  }, [framing, index, making]);

  return createPortal(
    <section
      aria-label={`Sua retrospectiva de ${recap.year}`}
      aria-modal="true"
      className="recap"
      data-tone={making || framing ? "paper" : slides[index].tone}
      ref={root}
      role="dialog"
      style={style}
      tabIndex={-1}
    >
      <header className="recap-top">
        {making || framing ? (
          <button
            className="recap-back"
            onClick={() => (framing ? setFraming(null) : setMaking(false))}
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
        {!making && !framing && (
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
      {painting && !making && !framing && (
        <div className="recap-tray">
          <RecapColors {...color} />
        </div>
      )}
      {framing ? (
        <PhotoFramer
          file={framing.file}
          hint={SLOT_COPY[framing.slot].hint}
          onCancel={() => setFraming(null)}
          onDone={(photo) => {
            put(framing.slot, photo);
            noteAreaAction("OWN_PHOTO");
            setFraming(null);
          }}
        />
      ) : making ? (
        <StoryMaker
          own={<OwnPhotoBanner controls={controls} eyes={art.eyes} />}
          art={art}
          businessName={area.businessName}
          colors={<RecapColors {...color} />}
          page={design}
          recap={recap}
          referral={area.referral}
        />
      ) : (
        <>
          <Stage
            eyes={art.eyes}
            key={`${slides[index].name}-${art.scenes[slides[index].name].length}`}
            scene={slides[index].name}
            src={art.scenes[slides[index].name]}
          />
          <div
            aria-live="polite"
            className="recap-slide"
            data-scene={slides[index].name}
            key={index}
          >
            {slides[index].body}
          </div>
          <footer className="recap-foot">
            {slot && (
              <OwnPhotoPrompt controls={controls} eyes={art.eyes} slot={slot} />
            )}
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
                  Criar meu story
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
  name: RecapScene;
  tone: "accent" | "buddy" | "ink" | "paper";
}

function slidesOf(
  area: CustomerArea,
  recap: Recap,
  eyes: boolean,
  dark: boolean,
): Slide[] {
  const name = area.customerName;
  return [
    {
      name: "start",
      tone: "accent",
      body: (
        <>
          <p>{name ? `${name}, este foi o` : "Este foi o"}</p>
          <h2>
            <span className="recap-script">seu</span>{" "}
            <Big>{String(recap.year)}</Big>
          </h2>
          <Phrase text="Vem rever os seus melhores momentos." />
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
          <Phrase text={visitsPhrase(recap.visits)} />
        </>
      ),
    },
    ...(recap.favoriteService
      ? [
          {
            name: "favorite" as const,
            tone: "buddy" as const,
            body: (
              <>
                <p>O que você mais fez</p>
                <h2 className="is-name">{recap.favoriteService}</h2>
                <Phrase
                  text={
                    eyes
                      ? "Um detalhe que muda o jeito de se olhar no espelho."
                      : "Aquele cuidado que tem a sua cara."
                  }
                />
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
          <Phrase text="Confiança se constrói aos poucos. A sua é um presente." />
        </>
      ),
    },
    {
      name: "thanks",
      tone: "accent",
      body: (
        <>
          <p className="recap-script">Com carinho,</p>
          <h2 className="is-thanks">
            <Words text="cada visita sua deixou o nosso ano mais bonito." />
          </h2>
          <Phrase
            text={
              eyes
                ? "Agradecemos por confiar o seu olhar às nossas mãos."
                : "Agradecemos por se cuidar com a gente."
            }
          />
        </>
      ),
    },
    {
      name: "end",
      // O brilho pede fundo escuro, e no Noturno o escuro é o papel.
      tone: dark ? "paper" : "ink",
      body: (
        <>
          <p>{name ? `${name}, que venha` : "Que venha"}</p>
          <h2>
            <Big>{String(recap.year + 1)}</Big>
          </h2>
          <Phrase text="E que você continue se escolhendo." />
          <p className="recap-share">
            Seu ano merece ser visto. Poste no Instagram e marque quem cuidou
            de você.
          </p>
        </>
      ),
    },
  ];
}

/** Cada palavra chega no seu tempo; quem ouve a tela ouve a frase. */
function Words({ text }: { text: string }) {
  return text.split(" ").map((word, order) => (
    <Fragment key={order}>
      {order > 0 && " "}
      <span className="recap-word" style={{ "--order": order } as CSSProperties}>
        {word}
      </span>
    </Fragment>
  ));
}

function Phrase({ text }: { text: string }) {
  return (
    <p className="recap-phrase">
      <Words text={text} />
    </p>
  );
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

/** A foto da tela, na cor escolhida, e o que cai na frente dela. */
function Stage({ eyes, scene, src }: { eyes: boolean; scene: RecapScene; src: string }) {
  return (
    <span aria-hidden="true" className="recap-stage" data-scene={scene}>
      <span className="recap-photo" data-natural={isNatural(src)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- já no tamanho certo, e é fundo. */}
        <img alt="" decoding="async" src={src} />
      </span>
      {FALLING.map(({ kind, ...style }, index) => (
        <i data-kind={kind} key={index} style={style as CSSProperties} />
      ))}
      {/* Onde a foto já é um olho, o desenho sobraria. */}
      {eyes && LINED.has(scene) && <LashLine />}
    </span>
  );
}

/** Um olho fechado em traço: a linha corre, e os cílios crescem dela. */
function LashLine() {
  return (
    <svg className="recap-lashes" viewBox="0 0 120 62">
      <path d="M8 8Q60 52 112 8" pathLength={1} />
      {LASHES.map(([x, y, dx, dy], order) => (
        <path
          d={`M${x} ${y}q${dx * 0.35} ${dy * 0.8} ${dx} ${dy}`}
          key={order}
          pathLength={1}
          style={{ "--order": order } as CSSProperties}
        />
      ))}
    </svg>
  );
}
const LINED = new Set<RecapScene>(["end", "since", "visits"]);
const LASHES = Array.from({ length: 11 }, (_, index) => {
  const at = (index + 0.5) / 11;
  // Ponto na curva da pálpebra.
  const x = 8 * (1 - at) ** 2 + 120 * at * (1 - at) + 112 * at ** 2;
  const y = 8 * (1 - at) ** 2 + 104 * at * (1 - at) + 8 * at ** 2;
  return [x, y, (at - 0.5) * 34, 18 + 9 * Math.sin(at * Math.PI)].map(
    (value) => Math.round(value * 10) / 10,
  );
});
const FALLING = (() => {
  const next = seeded(77);
  return Array.from({ length: 20 }, (_, index) => ({
    "--delay": `${(-next() * 16).toFixed(1)}s`,
    "--size": `${(8 + next() * 14).toFixed(0)}px`,
    "--speed": `${(11 + next() * 10).toFixed(1)}s`,
    "--sway": `${(next() * 90 - 45).toFixed(0)}px`,
    kind: index % 5 === 0 ? "petal" : index % 2 === 0 ? "dot" : "glint",
    left: `${(next() * 100).toFixed(1)}%`,
  }));
})();
