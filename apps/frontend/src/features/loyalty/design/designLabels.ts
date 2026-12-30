import type { CardDesign } from "@/data";

/** O nome de cada escolha do estúdio, como a profissional lê. */
export const FOIL_LABELS: Record<CardDesign["foil"], string> = {
  copper: "Cobre",
  gold: "Ouro",
  rose: "Rosé",
  silver: "Prata",
  tone: "Tom do cartão",
};
export const BACKDROP_LABELS: Record<CardDesign["backdrop"], string> = {
  aurora: "Aurora",
  deco: "Leques",
  facets: "Lapidado",
  ink: "Aquarela",
  marble: "Mármore",
  night: "Céu estrelado",
  petals: "Pétalas",
  plain: "Liso",
  rays: "Raios",
  shade: "Sombra de folhas",
  silk: "Seda",
  terrazzo: "Granilite",
  waves: "Ondas",
};
export const FRAME_LABELS: Record<CardDesign["frame"], string> = {
  arch: "Arco",
  botanical: "Folhagem",
  deco: "Art déco",
  filigree: "Arabesco",
  floral: "Peônias",
  lace: "Renda",
  line: "Filete duplo",
  none: "Sem moldura",
  pearls: "Pérolas",
  scallop: "Selo postal",
};
export const EMBLEM_LABELS: Record<CardDesign["emblem"], string> = {
  bloom: "Peônia",
  brow: "Sobrancelha",
  brush: "Pincel",
  butterfly: "Borboleta",
  crown: "Coroa",
  eye: "Olho",
  hair: "Cabelo",
  hand: "Mão",
  lashes: "Cílios",
  lipstick: "Batom",
  lotus: "Lótus",
  mirror: "Espelho",
  moon: "Lua",
  none: "Nenhuma",
  own: "Sua imagem",
  polish: "Esmalte",
  scissors: "Tesoura",
  sprig: "Louros",
};
export const SHAPE_LABELS: Record<CardDesign["stampShape"], string> = {
  arch: "Arco",
  bottle: "Vidrinho",
  circle: "Círculo",
  diamond: "Losango",
  flower: "Flor",
  heart: "Coração",
  hexagon: "Hexágono",
  pearl: "Pérolas",
  scallop: "Lacre",
};
export const MARK_LABELS: Record<CardDesign["stampMark"], string> = {
  butterfly: "Borboleta",
  check: "Certo",
  crown: "Coroa",
  drop: "Gota",
  flower: "Flor",
  heart: "Coração",
  lash: "Cílios",
  leaf: "Folha",
  monogram: "Suas iniciais",
  polish: "Esmalte",
  scissors: "Tesoura",
  sparkle: "Brilho",
  star: "Estrela",
};
export const EMPTY_LABELS: Record<CardDesign["stampEmpty"], string> = {
  blank: "Vazio",
  mark: "O desenho, mais claro",
  number: "O número",
};
export const LETTERING_LABELS: Record<CardDesign["lettering"], string> = {
  capitals: "Maiúsculas",
  classic: "Clássica",
  modern: "Moderna",
  refined: "Fina",
  script: "Cursiva",
};
export const LOGO_PLACE_LABELS: Record<CardDesign["logoPlace"], string> = {
  center: "No centro, no lugar da ilustração",
  hidden: "Não mostrar no cartão",
  left: "À esquerda",
  right: "À direita",
};
