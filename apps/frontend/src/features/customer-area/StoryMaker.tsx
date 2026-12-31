"use client";

import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { AreaDesign, CustomerArea } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { prefersReducedMotion } from "@/shared/motion/reducedMotion";

import type { RecapArt } from "./recapArt";
import { storyContent, storyOptions, type StoryPart } from "./recapCopy";
import {
  STORY_HEIGHT,
  STORY_WIDTH,
  type StoryFilm,
  storyFilm,
  storyStill,
} from "./storyFilm";
import { canMakeVideo, storyVideo } from "./storyVideo";

type Kind = "image" | "video";
type Made = { file: File; url: string };

/**
 * O story para postar (D-267, D-272): vídeo ou imagem, montado no aparelho. Ela
 * escolhe o que entra e vê antes. O que sai daqui nunca leva o link pessoal: só
 * o do presente, que não mostra nada dela.
 */
export function StoryMaker({
  art,
  businessName,
  colors,
  own,
  page,
  recap,
  referral,
}: {
  art: RecapArt;
  businessName: string;
  /** A escolha de cor, que vale também para as telas. */
  colors: ReactNode;
  /** O convite para pôr as fotos dela. */
  own: ReactNode;
  page: AreaDesign;
  recap: NonNullable<CustomerArea["recap"]>;
  referral: CustomerArea["referral"];
}) {
  const offer = referral?.friendOffer ?? null;
  const options = useMemo(() => storyOptions(recap, offer), [offer, recap]);
  const [shown, setShown] = useState<ReadonlySet<StoryPart>>(
    () => new Set(options.filter(({ on }) => on).map(({ part }) => part)),
  );
  const [film, setFilm] = useState<StoryFilm | null>(null);
  const [failed, setFailed] = useState(false);
  // Só depois de perguntar ao aparelho se ele grava vídeo.
  const [kind, setKind] = useState<Kind | null>(null);
  const [videoWorks, setVideoWorks] = useState(false);
  const [progress, setProgress] = useState(0);
  const [made, setMade] = useState<(Made & { film: StoryFilm; kind: Kind }) | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let gone = false;
    void canMakeVideo()
      .catch(() => false)
      .then((works) => {
        if (gone) return;
        setVideoWorks(works);
        setKind(works ? "video" : "image");
      });
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    let gone = false;
    storyFilm(storyContent(recap, businessName, offer, shown), page, art)
      .then((next) => {
        if (!gone) setFilm(next);
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [art, businessName, offer, page, recap, shown]);

  useEffect(() => {
    if (!film || !kind) return;
    const control = new AbortController();
    let url = "";
    // Espera ela parar de mexer: gravar de novo a cada toque travaria a tela.
    const wait = setTimeout(
      () => {
        setProgress(0);
        const work =
          kind === "video"
            ? storyVideo(film, {
                onProgress: (part) => setProgress(Math.floor(part * 100)),
                signal: control.signal,
              })
            : storyStill(film);
        work
          .then((blob) => {
            if (control.signal.aborted) return;
            url = URL.createObjectURL(blob);
            const file = new File(
              [blob],
              `meu-${recap.year}.${kind === "video" ? "mp4" : "png"}`,
              { type: kind === "video" ? "video/mp4" : "image/png" },
            );
            setMade({ file, film, kind, url });
          })
          .catch(() => {
            if (control.signal.aborted) return;
            // Vídeo que não saiu ainda deixa a imagem.
            if (kind === "video") {
              setVideoWorks(false);
              setKind("image");
            } else setFailed(true);
          });
      },
      kind === "video" ? 700 : 0,
    );
    return () => {
      clearTimeout(wait);
      control.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [film, kind, recap.year]);

  // O que mudou depois de pronto deixa o arquivo velho para trás.
  const ready = made && made.film === film && made.kind === kind ? made : null;
  const canShare =
    ready !== null &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [ready.file] });

  function toggle(part: StoryPart) {
    setShown((now) => {
      const next = new Set(now);
      if (!next.delete(part)) next.add(part);
      return next;
    });
  }
  async function copy() {
    if (!referral) return;
    try {
      await navigator.clipboard.writeText(referral.inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  function share() {
    if (!ready) return;
    // Sem esperar: o toque só vale para uma ação que demora, e é a de abrir a
    // folha de compartilhar.
    void copy();
    navigator.share({ files: [ready.file] }).catch(() => {
      // Ela fechou a folha: o story continua aqui.
    });
  }

  const what = kind === "video" ? "vídeo" : "imagem";
  return (
    <div className="recap-maker">
      <div className="recap-pitch">
        <h2>Seu ano ficou lindo demais para guardar</h2>
        <p>
          Poste no seu story, marque quem cuidou de você e inspire uma amiga a
          se cuidar também.
        </p>
      </div>
      {own}
      <div aria-busy={!film && !failed} className="recap-preview">
        {film && !failed && (
          <StoryPreview film={film} moving={kind !== "image"} />
        )}
        {failed && (
          <p role="alert">
            Não foi possível criar o story neste aparelho. Uma foto da tela
            também funciona.
          </p>
        )}
      </div>
      {videoWorks && (
        <fieldset className="recap-kind">
          <legend className="sr-only">Formato</legend>
          {(["video", "image"] as const).map((value) => (
            <label key={value}>
              <input
                checked={kind === value}
                name="recap-kind"
                onChange={() => setKind(value)}
                type="radio"
              />
              <span>{value === "video" ? "Vídeo" : "Imagem"}</span>
            </label>
          ))}
        </fieldset>
      )}
      {!failed && (
        <div className="recap-end">
          {!ready && (
            <button className="recap-btn is-making" disabled type="button">
              <span
                aria-hidden="true"
                className="recap-making"
                style={{ transform: `scaleX(${progress / 100})` }}
              />
              <span>
                {kind === "video"
                  ? `Preparando o vídeo... ${progress}%`
                  : "Preparando a imagem..."}
              </span>
            </button>
          )}
          {canShare && (
            <button
              className="recap-btn"
              data-act="SHARE"
              onClick={share}
              type="button"
            >
              <Icon name="external" />
              Compartilhar no story
            </button>
          )}
          {ready && (
            <a
              className={canShare ? "recap-btn is-quiet" : "recap-btn"}
              data-act="SHARE"
              download={ready.file.name}
              href={ready.url}
            >
              Baixar {what}
            </a>
          )}
          <span className="sr-only" role="status">
            {ready ? `Seu story em ${what} está pronto.` : ""}
          </span>
        </div>
      )}
      {colors}
      <fieldset>
        <legend>O que aparece</legend>
        {options.map(({ label, part }) => (
          <label key={part}>
            <input
              checked={shown.has(part)}
              onChange={() => toggle(part)}
              type="checkbox"
            />
            {label}
          </label>
        ))}
      </fieldset>
      {referral && (
        <div className="recap-invite">
          <p>
            No Instagram, use a figurinha de link e cole o link do presente. A
            amiga vê só a oferta, nada da sua área.
          </p>
          <button
            className="recap-btn is-quiet"
            onClick={() => void copy()}
            type="button"
          >
            {copied && <Icon name="check" />}
            {copied ? "Link copiado" : "Copiar link do presente"}
          </button>
        </div>
      )}
    </div>
  );
}

/** O filme rodando, no tamanho da tela dela; parado, mostra o último quadro. */
function StoryPreview({ film, moving }: { film: StoryFilm; moving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.setTransform(0.5, 0, 0, 0.5, 0, 0);
    if (!moving || prefersReducedMotion()) {
      film.draw(context, film.duration);
      return;
    }
    let frame = 0;
    let started = 0;
    const tick = (now: number) => {
      started ||= now;
      // Segura o quadro final um instante antes de recomeçar.
      film.draw(context, ((now - started) / 1000) % (film.duration + 1.2));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [film, moving]);
  return (
    <canvas
      aria-label="Prévia do seu story"
      height={STORY_HEIGHT / 2}
      ref={canvas}
      role="img"
      width={STORY_WIDTH / 2}
    />
  );
}
