// Imagens das telas em HTML (pasta `public/assets/ninja`, origem em CREDITOS.md; arte própria em `proprios`).
import type { ItemId, SkillSlot } from "@moba/shared";
import { OWN_ART_DIR, ownHeroSheet } from "../gfx/characterSheet";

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

/** Pasta do herói: a da arte própria, se ele tem, senão a do pacote. */
function heroDir(heroType: string): string {
  return ownHeroSheet(heroType) ? `${OWN_ART_DIR}/heroes` : `${NINJA_DIR}/heroes`;
}

/** Retrato 38×38 do herói. */
export function heroFace(heroType: string): string {
  return `${heroDir(heroType)}/${heroType}_face.png`;
}

/**
 * Folha de animação do herói (4 colunas: baixo, cima, esquerda, direita; uma linha por quadro, o andar
 * primeiro). O quadro é de 16 px no pacote; a arte própria diz o dela em `OWN_HERO_SHEETS`.
 */
export function heroSheet(heroType: string): string {
  return `${heroDir(heroType)}/${heroType}.png`;
}

/**
 * Variáveis CSS do boneco andando no lobby (`.hero-sprite`): quantos quadros tem o andar e quanto ampliar a
 * arte própria, que tem folga no topo do quadro, para o desenho sair da altura dos do pacote.
 */
export function heroSpriteVars(heroType: string): string {
  const sheet = ownHeroSheet(heroType);
  if (!sheet) return "--frames:4";
  const zoom = Math.min(1.25, sheet.frame / (sheet.frame - (sheet.headroom ?? 0)));
  return `--frames:${sheet.walk.frames};--zoom:${zoom.toFixed(3)}`;
}
