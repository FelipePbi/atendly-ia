import type { AreaDesign } from "@/data";

import { PLAIN_ART } from "./recapArt";
import type { StoryContent } from "./recapCopy";
import { storyFilm, storyStill } from "./storyFilm";

/** A imagem parada, para a profissional anunciar a retrospectiva (D-267). */
export async function storyImage(
  content: StoryContent,
  design: AreaDesign,
): Promise<Blob> {
  return storyStill(await storyFilm(content, design, PLAIN_ART));
}
