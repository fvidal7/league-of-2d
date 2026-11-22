// Imagens das telas em HTML (pasta `public/assets/ninja`, origem em CREDITOS.md).
import type { ItemId, SkillSlot } from "@moba/shared";

const NINJA_DIR = "assets/ninja";
const UI_DIR = `${NINJA_DIR}/ui`;

/** Moeda de ouro (7×7, ampliada pelo CSS). */
export const COIN_ICON = `${UI_DIR}/coin.png`;

/** Ícone 24×24 da poção de vida (consumível). */
export const POTION_ICON = `${UI_DIR}/items/pocao.png`;

/** Ícone 24×24 do item (`ui/items/<id>.png`). */
export function itemIcon(id: ItemId): string {
  return `${UI_DIR}/items/${id}.png`;
}

/** Ícone 24×24 da habilidade (`ui/skills/<herói>_<Q|W|R>.png`). */
export function skillIcon(heroType: string, slot: SkillSlot): string {
  return `${UI_DIR}/skills/${heroType}_${slot}.png`;
}

/** Selo 11×11 da função do herói (`ui/roles/<classe>.png`, nas cores das abas da loja). */
export function roleIcon(category: string): string {
  return `${UI_DIR}/roles/${category}.png`;
}

/** Retrato 38×38 do herói. */
export function heroFace(heroType: string): string {
  return `${NINJA_DIR}/heroes/${heroType}_face.png`;
}

/** Folha de animação do herói (colunas de 16 px: baixo, cima, esquerda, direita; linhas 0–3 = andar). */
export function heroSheet(heroType: string): string {
  return `${NINJA_DIR}/heroes/${heroType}.png`;
}
