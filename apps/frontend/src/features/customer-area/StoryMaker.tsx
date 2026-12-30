"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";

import type { AreaDesign, CustomerArea } from "@/data";
import { Icon } from "@/shared/icons/Icon";

import {
  storyContent,
  storyOptions,
  type StoryPart,
} from "./recapCopy";
import { storyImage } from "./storyImage";

type Made = { failed: true } | { file: File; url: string };

/**
 * A imagem para postar (D-267). Ela escolhe o que entra e vê antes. O que sai
 * daqui nunca leva o link pessoal: só o do convite, que não mostra nada dela.
 */
export function StoryMaker({
  businessName,
  colors,
  page,
  recap,
  referral,
}: {
  businessName: string;
  /** A escolha de cor, que vale também para as telas. */
  colors: ReactNode;
  page: AreaDesign;
  recap: NonNullable<CustomerArea["recap"]>;
  referral: CustomerArea["referral"];
}) {
  const offer = referral?.friendOffer ?? null;
  const options = useMemo(() => storyOptions(recap, offer), [offer, recap]);
  const [shown, setShown] = useState<ReadonlySet<StoryPart>>(
    () => new Set(options.filter(({ on }) => on).map(({ part }) => part)),
  );
  const [made, setMade] = useState<Made | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let url = "";
    let gone = false;
    storyImage(storyContent(recap, businessName, offer, shown), page)
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        const file = new File([blob], `meu-${recap.year}.png`, {
          type: "image/png",
        });
        setMade({ file, url });
      })
      .catch(() => {
        if (!gone) setMade({ failed: true });
      });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [businessName, offer, page, recap, shown]);

  const ready = made && "file" in made ? made : null;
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
      // Ela fechou a folha: a imagem continua aqui.
    });
  }

  return (
    <div className="recap-maker">
      <h2>Seu story</h2>
      <div className="recap-preview" aria-busy={!made}>
        {ready && (
          // eslint-disable-next-line @next/next/no-img-element -- imagem criada agora, no aparelho.
          <img alt="Prévia da imagem do seu story" src={ready.url} />
        )}
        {made && "failed" in made && (
          <p role="alert">
            Não foi possível criar a imagem neste aparelho. Uma foto da tela
            também funciona.
          </p>
        )}
      </div>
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
      {ready && (
        <div className="recap-end">
          {canShare && (
            <button className="recap-btn" onClick={share} type="button">
              <Icon name="external" />
              Compartilhar
            </button>
          )}
          <a
            className={canShare ? "recap-btn is-quiet" : "recap-btn"}
            download={ready.file.name}
            href={ready.url}
          >
            Baixar imagem
          </a>
        </div>
      )}
      {referral && (
        <div className="recap-invite">
          <p>
            No Instagram, use a figurinha de link e cole o link do presente. A amiga
            vê só a oferta, nada da sua área.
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
