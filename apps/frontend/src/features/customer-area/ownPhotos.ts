import { useState } from "react";

import type { OwnPhotos, OwnSlot } from "./recapArt";

/**
 * As fotos que a cliente põe na retrospectiva (D-274). Ficam só neste aparelho:
 * nem a Avenly nem a profissional as recebem. Cada link tem as suas, porque um
 * celular pode abrir a página da mãe e a da filha.
 */
const SLOTS: OwnSlot[] = ["look", "me"];

/** O código do link é pessoal, então a chave leva só um resumo dele. */
export function ownerKey(code: string): string {
  let hash = 0x811c9dc5;
  for (const letter of code)
    hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193);
  return (hash >>> 0).toString(36);
}

const keyOf = (owner: string, slot: OwnSlot) =>
  `avenly.recap-photo.${owner}.${slot}`;

function saved(owner: string): OwnPhotos {
  try {
    return Object.fromEntries(
      SLOTS.flatMap((slot) => {
        const photo = localStorage.getItem(keyOf(owner, slot));
        return photo?.startsWith("data:image/jpeg;base64,")
          ? [[slot, photo]]
          : [];
      }),
    );
  } catch {
    return {};
  }
}

export function useOwnPhotos(code: string) {
  const [owner] = useState(() => ownerKey(code));
  const [photos, setPhotos] = useState<OwnPhotos>(() => saved(owner));
  function put(slot: OwnSlot, photo: string | null) {
    setPhotos(({ [slot]: _old, ...rest }) =>
      photo ? { ...rest, [slot]: photo } : rest,
    );
    try {
      if (photo) localStorage.setItem(keyOf(owner, slot), photo);
      else localStorage.removeItem(keyOf(owner, slot));
    } catch {
      // Sem espaço ou em navegação privada: vale até fechar.
    }
  }
  return { photos, put };
}
