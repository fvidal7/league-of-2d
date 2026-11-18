import { Tile } from "@moba/shared";

// Regras puras de "autotile": escolhem o desenho de cada célula do mapa olhando os vizinhos.
// O mapa continua com os tiles lógicos (grama, pedra, água...); só o visual muda.
// Sem Phaser aqui, para dar para testar no Node.

/** Origem de um tile de 16×16 dentro de um tileset do pacote (coluna/linha). */
export interface TileSource {
  sheet: "floor" | "water";
  col: number;
  row: number;
  /** Cor misturada por cima (pisos das bases). */
  tint?: number;
}

/** Bloco "9-slice" no tileset: 3×3 de bordas + faixas de 1 tile + tile isolado. */
interface EdgeSet {
  sheet: TileSource["sheet"];
  nine: [number, number]; // canto superior esquerdo do 3×3
  hStrip: [number, number]; // ponta esquerda da faixa horizontal
  vStrip: [number, number]; // ponta de cima da faixa vertical
  single: [number, number];
}

const PATH: EdgeSet = { sheet: "floor", nine: [0, 7], hStrip: [0, 10], vStrip: [3, 7], single: [3, 10] };
const WATER: EdgeSet = { sheet: "water", nine: [0, 6], hStrip: [0, 9], vStrip: [3, 6], single: [3, 9] };

/** Escolhe a peça do 9-slice a partir de quais vizinhos são do mesmo terreno. */
export function edgePiece(set: EdgeSet, up: boolean, down: boolean, left: boolean, right: boolean): TileSource {
  const pick = (open1: boolean, open2: boolean) => (!open1 ? 0 : !open2 ? 2 : 1);
  const at = (base: [number, number], dc: number, dr: number): TileSource => ({
    sheet: set.sheet,
    col: base[0] + dc,
    row: base[1] + dr,
  });
  if (!up && !down && !left && !right) return at(set.single, 0, 0);
  if (!up && !down) return at(set.hStrip, pick(left, right), 0);
  if (!left && !right) return at(set.vStrip, 0, pick(up, down));
  return at(set.nine, pick(left, right), pick(up, down));
}

const GRASS_PLAIN: TileSource = { sheet: "floor", col: 0, row: 12 };
/** Grama com detalhes, espalhada onde o gerador marcou "grama escura". */
const GRASS_DETAILS: TileSource[] = [
  { sheet: "floor", col: 1, row: 12 },
  { sheet: "floor", col: 2, row: 12 },
  { sheet: "floor", col: 3, row: 12 },
  { sheet: "floor", col: 2, row: 11 },
  { sheet: "floor", col: 3, row: 11 },
];
/** Chão de terra batida acinzentada, tingido de leve com a cor do time, nas bases. */
const BASE_FLOOR: TileSource = { sheet: "floor", col: 11, row: 19 };

/** Catálogo de todos os tiles visuais possíveis. O índice aqui é o índice no tileset montado. */
export const VISUAL_TILES: TileSource[] = (() => {
  const list: TileSource[] = [GRASS_PLAIN, ...GRASS_DETAILS];
  for (const set of [PATH, WATER]) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) list.push({ sheet: set.sheet, col: set.nine[0] + c, row: set.nine[1] + r });
    for (let i = 0; i < 3; i++) list.push({ sheet: set.sheet, col: set.hStrip[0] + i, row: set.hStrip[1] });
    for (let i = 0; i < 3; i++) list.push({ sheet: set.sheet, col: set.vStrip[0], row: set.vStrip[1] + i });
    list.push({ sheet: set.sheet, col: set.single[0], row: set.single[1] });
  }
  // Ponte (tábuas do tileset de água): borda de cima, meio, borda de baixo.
  for (const row of [12, 13, 14]) list.push({ sheet: "water", col: 1, row });
  list.push({ ...BASE_FLOOR, tint: 0x3d8bff }, { ...BASE_FLOOR, tint: 0xff4a4a });
  return list;
})();

function indexOf(src: TileSource): number {
  const i = VISUAL_TILES.findIndex(
    (t) => t.sheet === src.sheet && t.col === src.col && t.row === src.row && t.tint === src.tint,
  );
  if (i < 0) throw new Error(`Tile visual fora do catálogo: ${JSON.stringify(src)}`);
  return i;
}

/** Ruído determinístico por célula (o mapa fica igual em todas as máquinas). */
export function cellNoise(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface Grid {
  width: number;
  height: number;
  data: readonly number[];
}

function tileAt(g: Grid, x: number, y: number): number | undefined {
  if (x < 0 || y < 0 || x >= g.width || y >= g.height) return undefined;
  return g.data[y * g.width + x];
}

/** Lane de terra: se liga com a base e a ponte (não desenha borda de grama nelas). */
const PATH_JOINS: ReadonlySet<number> = new Set([Tile.STONE, Tile.BASE_BLUE, Tile.BASE_RED, Tile.BRIDGE, Tile.TRAIL]);
/** Água continua por baixo da ponte e das passarelas do covil. */
const WATER_JOINS: ReadonlySet<number> = new Set([Tile.WATER, Tile.BRIDGE, Tile.WALKWAY]);
/** Chão de terra do covil: se liga com as passarelas. */
const LAIR_JOINS: ReadonlySet<number> = new Set([Tile.LAIR, Tile.WALKWAY]);
/** Trilhas da jungle: se ligam com a lane, os arbustos que atravessam e as passarelas. */
const TRAIL_JOINS: ReadonlySet<number> = new Set([Tile.TRAIL, Tile.STONE, Tile.BUSH, Tile.WALKWAY]);

function joins(g: Grid, x: number, y: number, set: ReadonlySet<number>): boolean {
  const t = tileAt(g, x, y);
  return t === undefined || set.has(t);
}

/** Índice do tile visual do chão para a célula (x, y). Árvores e pedras ficam sobre grama. */
export function groundVisual(g: Grid, x: number, y: number): number {
  const t = tileAt(g, x, y);
  const edges = (set: EdgeSet, j: ReadonlySet<number>) =>
    indexOf(edgePiece(set, joins(g, x, y - 1, j), joins(g, x, y + 1, j), joins(g, x - 1, y, j), joins(g, x + 1, y, j)));
  switch (t) {
    case Tile.STONE:
      return edges(PATH, PATH_JOINS);
    case Tile.WATER:
      return edges(WATER, WATER_JOINS);
    case Tile.LAIR:
      return edges(PATH, LAIR_JOINS);
    case Tile.TRAIL:
      return edges(PATH, TRAIL_JOINS);
    case Tile.BRIDGE:
    case Tile.WALKWAY: {
      // Tábuas: borda de cima, meio e borda de baixo, conforme os vizinhos do mesmo tipo.
      const up = tileAt(g, x, y - 1) === t;
      const down = tileAt(g, x, y + 1) === t;
      return indexOf({ sheet: "water", col: 1, row: !up ? 12 : !down ? 14 : 13 });
    }
    case Tile.BASE_BLUE:
      return indexOf({ ...BASE_FLOOR, tint: 0x3d8bff });
    case Tile.BASE_RED:
      return indexOf({ ...BASE_FLOOR, tint: 0xff4a4a });
    case Tile.GRASS_DARK:
      return indexOf(GRASS_DETAILS[Math.floor(cellNoise(x, y, 1) * GRASS_DETAILS.length)]!);
    default:
      return indexOf(GRASS_PLAIN);
  }
}

/** Enfeite desenhado por cima do chão: quadro do tileset de natureza (em tiles de 16 px). */
export interface Decoration {
  kind: "tree" | "rock" | "plant" | "bush";
  col: number;
  row: number;
  /** Largura/altura em tiles de 16 px. */
  w: number;
  h: number;
}

const TREES: Decoration[] = [
  { kind: "tree", col: 0, row: 0, w: 2, h: 2 },
  { kind: "tree", col: 16, row: 0, w: 2, h: 2 },
  { kind: "tree", col: 2, row: 0, w: 2, h: 2 },
];
const ROCKS: Decoration[] = [
  { kind: "rock", col: 18, row: 9, w: 1, h: 1 },
];
/** Tufos e flores soltos na grama (as moitas redondas ficam só para os arbustos, para não confundir). */
const PLANTS: Decoration[] = [
  { kind: "plant", col: 3, row: 10, w: 1, h: 1 },
  { kind: "plant", col: 4, row: 10, w: 1, h: 1 },
  { kind: "plant", col: 0, row: 11, w: 1, h: 1 },
  { kind: "plant", col: 1, row: 11, w: 1, h: 1 },
  { kind: "plant", col: 2, row: 11, w: 1, h: 1 },
];
/** Moitas redondas, uma por tile de arbusto (onde o herói se esconde). */
const BUSHES: Decoration[] = [
  { kind: "bush", col: 0, row: 10, w: 1, h: 1 },
  { kind: "bush", col: 1, row: 10, w: 1, h: 1 },
  { kind: "bush", col: 2, row: 10, w: 1, h: 1 },
  { kind: "bush", col: 6, row: 10, w: 1, h: 1 },
];
/** Chance de um tufo/flor numa célula de grama livre. */
const PLANT_CHANCE = 0.035;

export const ALL_DECORATIONS: readonly Decoration[] = [...TREES, ...ROCKS, ...PLANTS, ...BUSHES];

export function decorationFrameName(d: Decoration): string {
  return `${d.kind}-${d.col}-${d.row}`;
}

/** Enfeite da célula, se tiver. A borda do mapa vira floresta; as outras pedras viram rochas. */
export function decorationAt(g: Grid, x: number, y: number): Decoration | undefined {
  const t = tileAt(g, x, y);
  const pick = <T>(list: readonly T[], seed: number) => list[Math.floor(cellNoise(x, y, seed) * list.length)]!;
  const border = x === 0 || y === 0 || x === g.width - 1 || y === g.height - 1;
  if (t === Tile.TREE || (t === Tile.ROCK && border)) return pick(TREES, 2);
  if (t === Tile.ROCK) return pick(ROCKS, 3);
  if (t === Tile.BUSH) return pick(BUSHES, 6);
  if ((t === Tile.GRASS || t === Tile.GRASS_DARK) && cellNoise(x, y, 4) < PLANT_CHANCE) return pick(PLANTS, 5);
  return undefined;
}
