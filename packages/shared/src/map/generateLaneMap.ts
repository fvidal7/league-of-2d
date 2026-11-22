// Gera o mapa da lane única no formato JSON do Tiled.
// O resultado é salvo em maps/lane.json (pnpm gen:map) e pode ser editado no Tiled depois.
// O mapa é espelhado na horizontal: o lado vermelho é cópia do azul.

import { MAP_HEIGHT_TILES, MAP_WIDTH_TILES, TILE_SIZE } from "../balance";
import type { Team } from "../protocol";
import type { TiledMap, TiledObject, TiledProperty } from "./tiled";
import {
  BLOCKING_TILES,
  Tile,
  TILE_COUNT,
  TILESET_MARGIN,
  TILESET_NAME,
  TILESET_SPACING,
  type TileId,
} from "./tiles";

const W = MAP_WIDTH_TILES;
const H = MAP_HEIGHT_TILES;
const HALF = W / 2;

/** Layout em colunas/linhas de tile (lado azul; o vermelho é espelhado). */
export const LAYOUT = {
  laneTop: 13,
  laneBottom: 16, // inclusive: 4 tiles de largura
  base: { left: 1, right: 10, top: 9, bottom: 20 },
  baseWallX: 11,
  baseOpeningTop: 11,
  baseOpeningBottom: 18,
  riverLeft: 48, // rio de 4 tiles no centro (48–51)
  spawnCol: 3,
  towers: { nexus: 5, inner: 20, outer: 38 },
  /**
   * Arbustos (retângulos de tiles, inclusive) do lado azul; o vermelho é espelhado.
   * Os da beira da lane na zona neutra ficam com o centro fora do alcance da torre externa
   * (220 px ≈ 7 tiles), que revela inimigos escondidos perto dela.
   */
  bushes: [
    { left: 45, top: 11, right: 47, bottom: 12 }, // beira da lane, acima, zona neutra
    { left: 44, top: 17, right: 47, bottom: 18 }, // beira da lane, abaixo, zona neutra
    { left: 28, top: 11, right: 30, bottom: 12 }, // beira da lane, acima, entre as torres
    { left: 31, top: 5, right: 34, bottom: 7 }, // bosque de cima
    { left: 40, top: 4, right: 43, bottom: 7 }, // entrada da passarela do covil
    { left: 25, top: 22, right: 28, bottom: 24 }, // bosque de baixo
    { left: 42, top: 21, right: 45, bottom: 24 }, // entrada da passarela da runa
  ],
  /**
   * Covil do monstro épico: o rio alarga num lago acima da ponte e o covil é uma ilha no meio,
   * ligada às duas margens por passarelas. Colunas do lado azul (o vermelho é espelhado).
   */
  lake: { left: 44, top: 1, bottom: 10 },
  lair: { left: 46, top: 3, bottom: 8 },
  walkway: { left: 44, right: 45, top: 5, bottom: 6 },
  /** Runa: laguinho no rio abaixo da ponte, com uma ilha pequena e passarelas dos dois lados. */
  runePond: { left: 46, top: 19, bottom: 26 },
  runeIsland: { left: 48, top: 21, bottom: 24 },
  runeWalkway: { left: 46, right: 47, top: 22, bottom: 23 },
  /**
   * Acampamentos da jungle (2 por lado): `clearing` é a clareira (sem árvores nem pedras), `floor`
   * o chão de terra e `monsters` onde cada um fica (tile). O de cima é perto da base; o de baixo,
   * mais forte, fica longe, perto da runa.
   */
  camps: [
    {
      id: "cima",
      clearing: { left: 17, top: 2, right: 25, bottom: 7 },
      floor: { left: 19, top: 3, right: 23, bottom: 6 },
      monsters: [
        { kind: "cogumelo", col: 20, row: 4 },
        { kind: "cogumelo", col: 22, row: 5 },
      ],
    },
    {
      id: "baixo",
      clearing: { left: 30, top: 22, right: 37, bottom: 28 },
      floor: { left: 32, top: 23, right: 35, bottom: 26 },
      monsters: [
        { kind: "urso", col: 34, row: 25 },
        { kind: "fera", col: 32, row: 24 },
        { kind: "fera", col: 32, row: 26 },
      ],
    },
  ],
  /** Trilhas de terra (retângulos, inclusive) ligando a lane, os acampamentos, o covil e a runa. */
  trails: [
    { left: 14, top: 6, right: 15, bottom: 12 }, // da lane para cima
    { left: 14, top: 5, right: 18, bottom: 6 }, // ... até o acampamento de cima
    { left: 24, top: 5, right: 39, bottom: 6 }, // acampamento de cima → bosque → covil
    { left: 26, top: 7, right: 27, bottom: 12 }, // atalho da lane para a trilha de cima
    { left: 14, top: 17, right: 15, bottom: 22 }, // da lane para baixo
    { left: 14, top: 23, right: 31, bottom: 24 }, // ... → bosque de baixo → acampamento de baixo
    { left: 36, top: 23, right: 41, bottom: 24 }, // acampamento de baixo → runa
    { left: 37, top: 17, right: 38, bottom: 22 }, // atalho da lane para a trilha de baixo
  ],
} as const;

/** Linha central da lane em pixels. */
export const LANE_CENTER_Y = ((LAYOUT.laneTop + LAYOUT.laneBottom + 1) / 2) * TILE_SIZE;

/** Gerador pseudoaleatório determinístico (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inLaneRows(y: number, padding = 0): boolean {
  return y >= LAYOUT.laneTop - padding && y <= LAYOUT.laneBottom + padding;
}

/** Monta a metade azul (colunas 0..HALF-1). */
function buildLeftHalf(seed: number): TileId[][] {
  const rand = rng(seed);
  const grid: TileId[][] = [];
  for (let y = 0; y < H; y++) {
    const row: TileId[] = [];
    for (let x = 0; x < HALF; x++) row.push(rand() < 0.22 ? Tile.GRASS_DARK : Tile.GRASS);
    grid.push(row);
  }
  const set = (x: number, y: number, tile: TileId) => {
    if (x >= 0 && x < HALF && y >= 0 && y < H) grid[y]![x] = tile;
  };

  // Lane de pedra, da saída da base até o rio.
  for (let y = LAYOUT.laneTop; y <= LAYOUT.laneBottom; y++) {
    for (let x = LAYOUT.baseWallX; x < LAYOUT.riverLeft; x++) set(x, y, Tile.STONE);
  }

  // Base: piso do time cercado por pedras, com abertura para a lane.
  const b = LAYOUT.base;
  for (let y = b.top; y <= b.bottom; y++) {
    for (let x = b.left; x <= b.right; x++) set(x, y, Tile.BASE_BLUE);
  }
  for (let x = b.left; x <= LAYOUT.baseWallX; x++) {
    set(x, b.top - 1, Tile.ROCK);
    set(x, b.bottom + 1, Tile.ROCK);
  }
  for (let y = b.top - 1; y <= b.bottom + 1; y++) {
    if (y < LAYOUT.baseOpeningTop || y > LAYOUT.baseOpeningBottom) set(LAYOUT.baseWallX, y, Tile.ROCK);
  }
  // Ligação entre a abertura da base e a lane.
  for (let y = LAYOUT.laneTop; y <= LAYOUT.laneBottom; y++) set(LAYOUT.baseWallX, y, Tile.STONE);

  // Rio no centro, com ponte na altura da lane.
  for (let y = 0; y < H; y++) {
    for (let x = LAYOUT.riverLeft; x < HALF; x++) set(x, y, inLaneRows(y) ? Tile.BRIDGE : Tile.WATER);
  }

  // Bosques nas laterais, longe da lane, para dar esconderijo e caminhos alternativos.
  const clusters = 14;
  for (let i = 0; i < clusters; i++) {
    const top = rand() < 0.5;
    const cx = 14 + Math.floor(rand() * (LAYOUT.riverLeft - 17));
    const cy = top ? 2 + Math.floor(rand() * 8) : 20 + Math.floor(rand() * 8);
    const radius = 1 + rand() * 1.6;
    const tile = rand() < 0.75 ? Tile.TREE : Tile.ROCK;
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
        if (inLaneRows(y, 2)) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) set(x, y, tile);
      }
    }
  }

  // Covil: lago, ilha e passarela (por cima de árvores do bosque).
  const { lake, lair, walkway } = LAYOUT;
  for (let y = lake.top; y <= lake.bottom; y++) {
    for (let x = lake.left; x < HALF; x++) set(x, y, Tile.WATER);
  }
  for (let y = lair.top; y <= lair.bottom; y++) {
    for (let x = lair.left; x < HALF; x++) set(x, y, Tile.LAIR);
  }
  for (let y = walkway.top; y <= walkway.bottom; y++) {
    for (let x = walkway.left; x <= walkway.right; x++) set(x, y, Tile.WALKWAY);
  }

  // Ilha da runa, no mesmo esquema do covil, só que menor.
  const { runePond, runeIsland, runeWalkway } = LAYOUT;
  for (let y = runePond.top; y <= runePond.bottom; y++) {
    for (let x = runePond.left; x < HALF; x++) set(x, y, Tile.WATER);
  }
  for (let y = runeIsland.top; y <= runeIsland.bottom; y++) {
    for (let x = runeIsland.left; x < HALF; x++) set(x, y, Tile.LAIR);
  }
  for (let y = runeWalkway.top; y <= runeWalkway.bottom; y++) {
    for (let x = runeWalkway.left; x <= runeWalkway.right; x++) set(x, y, Tile.WALKWAY);
  }

  // Acampamentos: clareira de grama, chão de terra no meio; depois as trilhas.
  const fill = (r: { left: number; top: number; right: number; bottom: number }, tile: (x: number, y: number) => TileId) => {
    for (let y = r.top; y <= r.bottom; y++) {
      for (let x = r.left; x <= r.right; x++) set(x, y, tile(x, y));
    }
  };
  for (const camp of LAYOUT.camps) {
    fill(camp.clearing, () => (rand() < 0.22 ? Tile.GRASS_DARK : Tile.GRASS));
    fill(camp.floor, () => Tile.TRAIL);
  }
  for (const trail of LAYOUT.trails) fill(trail, () => Tile.TRAIL);

  // Arbustos por último, por cima de qualquer árvore que o bosque tenha posto ali.
  for (const b of LAYOUT.bushes) {
    for (let y = b.top; y <= b.bottom; y++) {
      for (let x = b.left; x <= b.right; x++) set(x, y, Tile.BUSH);
    }
  }

  // Borda de pedra em volta do mapa (a direita vem do espelhamento).
  for (let x = 0; x < HALF; x++) {
    set(x, 0, Tile.ROCK);
    set(x, H - 1, Tile.ROCK);
  }
  for (let y = 0; y < H; y++) set(0, y, Tile.ROCK);

  return grid;
}

function mirrorTile(tile: TileId): TileId {
  return tile === Tile.BASE_BLUE ? Tile.BASE_RED : tile;
}

/** Coluna espelhada para o lado vermelho. */
export function mirrorCol(col: number): number {
  return W - 1 - col;
}

function tileCenter(col: number, row: number): { x: number; y: number } {
  return { x: col * TILE_SIZE + TILE_SIZE / 2, y: row * TILE_SIZE + TILE_SIZE / 2 };
}

export function generateLaneMap(seed = 7): TiledMap {
  const left = buildLeftHalf(seed);
  const ground: number[] = [];
  const collision: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const tile = x < HALF ? left[y]![x]! : mirrorTile(left[y]![mirrorCol(x)]!);
      ground.push(tile);
      collision.push(BLOCKING_TILES.has(tile) ? Tile.COLLISION : 0);
    }
  }

  let nextObjectId = 1;
  const objects: TiledObject[] = [];
  const point = (name: string, type: string, x: number, y: number, props: TiledProperty[]): void => {
    objects.push({
      id: nextObjectId++,
      name,
      type,
      x,
      y,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      point: true,
      properties: props,
    });
  };

  const teams: Team[] = ["blue", "red"];
  for (const team of teams) {
    const col = (c: number) => (team === "blue" ? c : mirrorCol(c));
    const spawn = tileCenter(col(LAYOUT.spawnCol), 0);
    point(`spawn_${team}`, "spawn", spawn.x, LANE_CENTER_Y, [{ name: "team", type: "string", value: team }]);
    for (const tier of ["nexus", "inner", "outer"] as const) {
      const pos = tileCenter(col(LAYOUT.towers[tier]), 0);
      point(`${tier}_${team}`, "tower", pos.x, LANE_CENTER_Y, [
        { name: "team", type: "string", value: team },
        { name: "tier", type: "string", value: tier },
        { name: "lane", type: "string", value: tier === "nexus" ? "" : "mid" },
      ]);
    }
    // Loja: o retângulo atrás do muro da base, incluindo a abertura.
    const depth = (LAYOUT.baseWallX + 1) * TILE_SIZE;
    objects.push({
      id: nextObjectId++,
      name: `shop_${team}`,
      type: "shop",
      x: team === "blue" ? 0 : W * TILE_SIZE - depth,
      y: LAYOUT.base.top * TILE_SIZE,
      width: depth,
      height: (LAYOUT.base.bottom + 1 - LAYOUT.base.top) * TILE_SIZE,
      rotation: 0,
      visible: true,
      properties: [{ name: "team", type: "string", value: team }],
    });
  }

  // Monstro épico no centro do covil (no eixo do espelho, igual para os dois times).
  point("ciclope", "monster", HALF * TILE_SIZE, ((LAYOUT.lair.top + LAYOUT.lair.bottom + 1) / 2) * TILE_SIZE, [
    { name: "kind", type: "string", value: "ciclope" },
  ]);

  // Monstros dos acampamentos (cada time tem os seus, espelhados).
  for (const team of teams) {
    const side = team === "blue" ? "azul" : "vermelho";
    const col = (c: number) => (team === "blue" ? c : mirrorCol(c));
    for (const camp of LAYOUT.camps) {
      const campId = `${camp.id}_${side}`;
      camp.monsters.forEach((m, i) => {
        const pos = tileCenter(col(m.col), m.row);
        point(`${m.kind}_${campId}_${i + 1}`, "monster", pos.x, pos.y, [
          { name: "kind", type: "string", value: m.kind },
          { name: "camp", type: "string", value: campId },
        ]);
      });
    }
  }

  // Runa no centro da ilha de baixo.
  point("runa", "rune", HALF * TILE_SIZE, ((LAYOUT.runeIsland.top + LAYOUT.runeIsland.bottom + 1) / 2) * TILE_SIZE, []);

  // Caminho dos minions azuis (os vermelhos percorrem ao contrário).
  const laneStartX = tileCenter(LAYOUT.base.right, 0).x;
  const laneEndX = tileCenter(mirrorCol(LAYOUT.base.right), 0).x;
  objects.push({
    id: nextObjectId++,
    name: "lane_mid",
    type: "lane",
    properties: [{ name: "lane", type: "string", value: "mid" }],
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    rotation: 0,
    visible: true,
    polyline: [
      { x: laneStartX, y: LANE_CENTER_Y },
      { x: laneEndX, y: LANE_CENTER_Y },
    ],
  });

  const columns = TILE_COUNT;
  return {
    type: "map",
    version: "1.10",
    tiledversion: "1.11.0",
    orientation: "orthogonal",
    renderorder: "right-down",
    infinite: false,
    width: W,
    height: H,
    tilewidth: TILE_SIZE,
    tileheight: TILE_SIZE,
    nextlayerid: 4,
    nextobjectid: nextObjectId,
    layers: [
      { type: "tilelayer", id: 1, name: "ground", width: W, height: H, x: 0, y: 0, opacity: 1, visible: true, data: ground },
      {
        type: "tilelayer",
        id: 2,
        name: "collision",
        width: W,
        height: H,
        x: 0,
        y: 0,
        opacity: 0.5,
        visible: false,
        data: collision,
      },
      { type: "objectgroup", id: 3, name: "objects", x: 0, y: 0, opacity: 1, visible: true, draworder: "topdown", objects },
    ],
    tilesets: [
      {
        firstgid: 1,
        name: TILESET_NAME,
        image: "placeholder.png",
        imagewidth: TILESET_MARGIN * 2 + columns * TILE_SIZE + (columns - 1) * TILESET_SPACING,
        imageheight: TILESET_MARGIN * 2 + TILE_SIZE,
        tilewidth: TILE_SIZE,
        tileheight: TILE_SIZE,
        tilecount: TILE_COUNT,
        columns,
        margin: TILESET_MARGIN,
        spacing: TILESET_SPACING,
      },
    ],
  };
}
