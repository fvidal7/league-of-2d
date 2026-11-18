// Tiles do tileset placeholder. O valor é o gid no mapa (firstgid = 1).
// A ordem define a posição no tileset: gid N fica na coluna N-1.

export const Tile = {
  GRASS: 1,
  GRASS_DARK: 2,
  STONE: 3, // lane
  WATER: 4,
  ROCK: 5,
  TREE: 6,
  BASE_BLUE: 7,
  BASE_RED: 8,
  BRIDGE: 9,
  COLLISION: 10, // marcador usado só na camada "collision"
  BUSH: 11, // arbusto: dá para andar; herói dentro fica escondido do time inimigo
  LAIR: 12, // chão de terra das ilhas do rio (covil do monstro épico e runa)
  WALKWAY: 13, // passarela de madeira sobre a água, da margem até as ilhas
  TRAIL: 14, // trilha de terra pela jungle e chão dos acampamentos
} as const;

export type TileId = (typeof Tile)[keyof typeof Tile];

export const TILE_COUNT = 14;

/** Tiles que bloqueiam a passagem. Usado pelo gerador para montar a camada de colisão. */
export const BLOCKING_TILES: ReadonlySet<number> = new Set([Tile.WATER, Tile.ROCK, Tile.TREE]);

/** Nome do tileset dentro do mapa e no cliente. */
export const TILESET_NAME = "placeholder";

/** Layout do tileset em imagem: margem e espaçamento evitam "vazamento" entre tiles com zoom. */
export const TILESET_MARGIN = 1;
export const TILESET_SPACING = 2;
