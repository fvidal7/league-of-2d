import { Tile } from "@moba/shared";

// Contas do minimapa sem Phaser (para testar no Node): onde ele fica na tela, conversão entre
// tela e mundo e a cor de cada tile.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A moldura de madeira passa um pouco por fora do minimapa (borda de 10 px, 2 px por cima do mapa). */
export const MINIMAP_FRAME_OUT = 8;

/** Largura máxima do minimapa em px de tela. */
export const MINIMAP_MAX_WIDTH = 300;
/** Abaixo disso, não cabe no canto de baixo e ele sobe para o canto de cima. */
const MINIMAP_MIN_WIDTH = 160;
const MARGIN = 12;
/** Metade da largura da barra do placar, no topo e no centro. */
const TOP_BAR_HALF = 170;

/** No toque, largura do minimapa em relação à tela (com limites). */
const TOUCH_WIDTH_FRACTION = 0.2;
const TOUCH_MIN_WIDTH = 130;
const TOUCH_MAX_WIDTH = 200;

/**
 * Onde o minimapa fica. No mouse, no canto inferior direito, ao lado do painel do herói; se não
 * couber, no canto superior direito, sem encostar na barra do placar. No toque, no canto superior
 * esquerdo (o direito tem os botões), depois da margem do aparelho (`insetLeft`, entalhe).
 */
export function minimapRect(
  screen: { width: number; height: number },
  world: { width: number; height: number },
  options: { touch: boolean; panelWidth: number; insetLeft?: number; insetTop?: number },
): Rect & { corner: "top" | "bottom" | "topLeft" } {
  const aspect = world.height / world.width;
  if (options.touch) {
    const width = Math.round(Math.min(TOUCH_MAX_WIDTH, Math.max(TOUCH_MIN_WIDTH, screen.width * TOUCH_WIDTH_FRACTION)));
    const height = Math.round(width * aspect);
    return { corner: "topLeft", x: MARGIN + (options.insetLeft ?? 0), y: Math.max(MARGIN, options.insetTop ?? 0), width, height };
  }
  const bottomRoom = screen.width - options.panelWidth - MARGIN * 3;
  if (bottomRoom >= MINIMAP_MIN_WIDTH) {
    const width = Math.min(MINIMAP_MAX_WIDTH, bottomRoom);
    const height = Math.round(width * aspect);
    return { corner: "bottom", x: screen.width - MARGIN - width, y: screen.height - MARGIN - height, width, height };
  }
  const topRoom = screen.width / 2 - TOP_BAR_HALF - MARGIN * 2;
  const width = Math.max(100, Math.min(MINIMAP_MAX_WIDTH, topRoom));
  const height = Math.round(width * aspect);
  return { corner: "top", x: screen.width - MARGIN - width, y: MARGIN, width, height };
}

/** Ponto do mundo para o ponto na tela, dentro do retângulo do minimapa. */
export function worldToMinimap(p: { x: number; y: number }, rect: Rect, world: { width: number; height: number }) {
  return { x: rect.x + (p.x / world.width) * rect.width, y: rect.y + (p.y / world.height) * rect.height };
}

/** Ponto da tela (dentro do minimapa) para o ponto do mundo, preso dentro do mapa. */
export function minimapToWorld(p: { x: number; y: number }, rect: Rect, world: { width: number; height: number }) {
  const fx = Math.min(1, Math.max(0, (p.x - rect.x) / rect.width));
  const fy = Math.min(1, Math.max(0, (p.y - rect.y) / rect.height));
  return { x: fx * world.width, y: fy * world.height };
}

/** Cor de cada tile lógico no minimapa (simplificada: chão, lane, água, mato, bases). */
export const MINIMAP_TILE_COLOR: Record<number, number> = {
  [Tile.GRASS]: 0x4f8a35,
  [Tile.GRASS_DARK]: 0x4f8a35,
  [Tile.STONE]: 0xa8774f,
  [Tile.WATER]: 0x3f8fd2,
  [Tile.ROCK]: 0x6a6e72,
  [Tile.TREE]: 0x2c5e27,
  [Tile.BASE_BLUE]: 0x34508a,
  [Tile.BASE_RED]: 0x8a3434,
  [Tile.BRIDGE]: 0xc28a52,
  [Tile.BUSH]: 0x3a7a2a,
  [Tile.LAIR]: 0x8e6145,
  [Tile.WALKWAY]: 0xc28a52,
  [Tile.TRAIL]: 0x8e6145,
};
