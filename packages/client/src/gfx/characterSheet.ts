import type { HeroType } from "@moba/shared";

/**
 * Formato da folha de um personagem: quadros quadrados, uma coluna por direção (baixo, cima, esquerda, direita)
 * e uma linha por quadro de animação. O padrão é o do Ninja Adventure (16 px, 4 quadros de andar, pose de
 * ataque na linha 4). Folhas próprias podem ter quadro maior e mais quadros.
 */
export interface CharacterSheet {
  /** Lado do quadro em px. */
  frame: number;
  /** Linhas do andar (a primeira também é o quadro parado). */
  walk: { row: number; frames: number; fps: number };
  /** Linhas do ataque; sem ela o ataque vira um bote (monstros). */
  attack?: { row: number; frames: number };
  /**
   * Altura do quadro desenhado em relação ao quadro de 16 px do pacote (1 = igual), que no jogo sai com 32 px.
   * Para não borrar, o ideal é 1 px de folha por px do mundo: `size = frame / 32`.
   */
  size: number;
  /** Linhas vazias no topo do quadro (folga para animação): o nome e as barras ficam logo acima do desenho. */
  headroom?: number;
}

export const NINJA_SHEET: CharacterSheet = {
  frame: 16,
  walk: { row: 0, frames: 4, fps: 8 },
  attack: { row: 4, frames: 1 },
  size: 1,
};

/** Arte própria (feita por nós ou gerada), em `public/assets/proprios` (origem em CREDITOS.md de lá). */
export const OWN_ART_DIR = "assets/proprios";

/**
 * Heróis com arte própria no lugar da do pacote: folha em `proprios/heroes/<id>.png` e retrato 38×38 em
 * `proprios/heroes/<id>_face.png`.
 */
export const OWN_HERO_SHEETS: Partial<Record<HeroType, CharacterSheet>> = {
  // Naia (criatura do mar sentada na cauda, PixelLab): boneco de ~34 px em quadros de 44; anda quicando na cauda,
  // ataca girando o cajado. Para voltar ao sprite do pacote (ainda em ninja/heroes/guardia*.png), é só tirar esta linha.
  guardia: { frame: 44, walk: { row: 0, frames: 7, fps: 12 }, attack: { row: 7, frames: 4 }, size: 44 / 32, headroom: 6 },
  // Nyx (coruja, PixelLab): boneco de ~32 px em quadros de 48; anda aos pulinhos, ataca abrindo as asas.
  // Para voltar ao sprite do pacote (ainda em ninja/heroes/coruja*.png, que ataca com um bote), é só tirar esta linha.
  coruja: { frame: 48, walk: { row: 0, frames: 7, fps: 12 }, attack: { row: 7, frames: 4 }, size: 48 / 32, headroom: 12 },
  // Switch (cobrinha camuflada, PixelLab): boneco de ~34 px em quadros de 40; desliza balançando a cauda, ataca
  // cuspindo veneno. Para voltar ao sprite do pacote (ainda em ninja/heroes/envenenador*.png), é só tirar esta linha.
  envenenador: { frame: 40, walk: { row: 0, frames: 7, fps: 12 }, attack: { row: 7, frames: 4 }, size: 40 / 32, headroom: 4 },
};

export function ownHeroSheet(heroType: string): CharacterSheet | undefined {
  return OWN_HERO_SHEETS[heroType as HeroType];
}
