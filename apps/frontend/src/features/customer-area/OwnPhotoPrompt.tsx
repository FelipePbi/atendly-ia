"use client";

import { type ReactNode, useRef } from "react";

import { Icon } from "@/shared/icons/Icon";

import type { OwnPhotos, OwnSlot } from "./recapArt";

export interface OwnPhotoControls {
  photos: OwnPhotos;
  pick: (slot: OwnSlot, file: File) => void;
  remove: (slot: OwnSlot) => void;
}

export const SLOT_COPY: Record<
  OwnSlot,
  { hint: string; name: (eyes: boolean) => string }
> = {
  look: {
    hint: "Deixe o melhor da foto acima da faixa.",
    name: (eyes) => (eyes ? "Seu olhar" : "Seu resultado"),
  },
  me: {
    hint: "Deixe seu rosto acima da faixa.",
    name: () => "Você",
  },
};

/** Abre a galeria do celular; escolher de novo a mesma foto também vale. */
function PickButton({
  children,
  className,
  onPick,
}: {
  children: ReactNode;
  className: string;
  onPick: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        className={className}
        onClick={() => input.current?.click()}
        type="button"
      >
        {children}
      </button>
      <input
        accept="image/*"
        aria-label="Arquivo da sua foto"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPick(file);
        }}
        ref={input}
        type="file"
      />
    </>
  );
}

/** O convite na própria tela em que a foto entra (D-274). */
export function OwnPhotoPrompt({
  controls: { photos, pick, remove },
  eyes,
  slot,
}: {
  controls: OwnPhotoControls;
  eyes: boolean;
  slot: OwnSlot;
}) {
  if (photos[slot]) {
    return (
      <div className="recap-own is-set">
        <PickButton
          className="recap-chip"
          onPick={(file) => pick(slot, file)}
        >
          <Icon name="camera" />
          Trocar foto
        </PickButton>
        <button
          className="recap-chip"
          onClick={() => remove(slot)}
          type="button"
        >
          Tirar a minha
        </button>
      </div>
    );
  }
  return (
    <PickButton className="recap-own" onPick={(file) => pick(slot, file)}>
      <span aria-hidden="true" className="recap-own-icon">
        <Icon name="camera" />
      </span>
      <span>
        <strong>
          {slot === "me"
            ? "Esta foto pode ser você!"
            : eyes
              ? "Este olhar pode ser o seu!"
              : "Aqui pode ser uma foto sua!"}
        </strong>
        <small>
          {slot === "me"
            ? "Toque e coloque uma foto sua que você ama"
            : eyes
              ? "Toque e coloque uma foto dos seus cílios ou sobrancelhas"
              : "Toque e coloque o resultado que você mais amou"}
        </small>
      </span>
    </PickButton>
  );
}

/** As duas fotos lado a lado, na tela do story. */
export function OwnPhotoBanner({
  controls: { photos, pick, remove },
  eyes,
}: {
  controls: OwnPhotoControls;
  eyes: boolean;
}) {
  const complete = Boolean(photos.look && photos.me);
  return (
    <section aria-labelledby="recap-own-title" className="recap-banner">
      <h3 id="recap-own-title">
        {complete ? "Seu story está com a sua cara" : "Coloque você no story"}
      </h3>
      <p>
        {complete
          ? "As fotos ficam só neste celular."
          : "Troque as fotos pelas suas: é o seu ano, e a estrela é você."}
      </p>
      <div>
        {(["look", "me"] as const).map((slot) => {
          const photo = photos[slot];
          const name = SLOT_COPY[slot].name(eyes);
          return (
            <div key={slot}>
              <PickButton
                className="recap-slot"
                onPick={(file) => pick(slot, file)}
              >
                <span
                  className="recap-slot-photo"
                  data-empty={!photo}
                  style={
                    photo ? { backgroundImage: `url(${photo})` } : undefined
                  }
                >
                  <Icon name="camera" />
                </span>
                <span>
                  {photo ? "Trocar: " : "Adicionar: "}
                  {name}
                </span>
              </PickButton>
              {photo && (
                <button
                  aria-label={`Tirar a foto: ${name}`}
                  className="recap-slot-remove"
                  onClick={() => remove(slot)}
                  type="button"
                >
                  <Icon name="x" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
