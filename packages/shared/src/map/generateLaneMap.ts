// Gera o mapa da lane única no formato JSON do Tiled.
// O resultado é salvo em maps/lane.json (pnpm gen:map) e pode ser editado no Tiled depois.
// O mapa é espelhado na horizontal: o lado vermelho é cópia do azul.

import { MAP_HEIGHT_TILES, MAP_WIDTH_TILES, TILE_SIZE } from "../balance";
import type { Team } from "../protocol";
import { HalfGrid, ObjectWriter, assembleTiledMap, rng, stringProp, tileCenter, type TileRect } from "./mapBuilder";
import type { TiledMap } from "./tiled";
import { Tile } from "./tiles";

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
  /**
   * Ponte: 6 tiles, um a mais que a lane de cada lado, para a briga no meio não ficar num corredor.
   * Os arbustos da zona neutra encostam nas pontas dela.
   */
  bridge: { top: 12, bottom: 17 },
  spawnCol: 8, // na frente do nexus (entre ele e a saída), para não nascer de cara nele
  towers: { nexus: 5, inner: 20, outer: 34 },
  /**
   * Arbustos (retângulos de tiles, inclusive) do lado azul; o vermelho é espelhado.
   * Os da beira da lane na zona neutra ficam com o centro fora do alcance da torre externa
   * (220 px ≈ 7 tiles), que revela inimigos escondidos perto dela.
   */
  bushes: [
    { left: 45, top: 11, right: 47, bottom: 12 }, // beira da lane, acima, zona neutra
    { left: 44, top: 17, right: 47, bottom: 18 }, // beira da lane, abaixo, zona neutra
    { left: 40, top: 11, right: 42, bottom: 12 }, // beira da lane, acima, na frente da torre externa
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
    { left: 33, top: 17, right: 34, bottom: 22 }, // atalho da lane para a trilha de baixo
  ],
} as const;

/** Linha central da lane em pixels. */
export const LANE_CENTER_Y = ((LAYOUT.laneTop + LAYOUT.laneBottom + 1) / 2) * TILE_SIZE;

function inLaneRows(y: number, padding = 0): boolean {
  return y >= LAYOUT.laneTop - padding && y <= LAYOUT.laneBottom + padding;
}

/** Monta a metade azul (colunas 0..HALF-1). */
function buildLeftHalf(seed: number): HalfGrid {
  const rand = rng(seed);
  const grid = new HalfGrid(HALF, H, rand);
  const set = (x: number, y: number, tile: Parameters<HalfGrid["set"]>[2]) => grid.set(x, y, tile);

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

  // Rio no centro, com a ponte (mais larga que a lane) na altura dela.
  for (let y = 0; y < H; y++) {
    const onBridge = y >= LAYOUT.bridge.top && y <= LAYOUT.bridge.bottom;
    for (let x = LAYOUT.riverLeft; x < HALF; x++) set(x, y, onBridge ? Tile.BRIDGE : Tile.WATER);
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
  const fill = (r: TileRect, tile: Parameters<HalfGrid["fill"]>[1]) => grid.fill(r, tile);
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

/** Coluna espelhada para o lado vermelho. */
export function mirrorCol(col: number): number {
  return W - 1 - col;
}

export function generateLaneMap(seed = 7): TiledMap {
  const left = buildLeftHalf(seed);
  const out = new ObjectWriter();

  const teams: Team[] = ["blue", "red"];
  for (const team of teams) {
    const col = (c: number) => (team === "blue" ? c : mirrorCol(c));
    const spawn = tileCenter(col(LAYOUT.spawnCol), 0);
    out.point(`spawn_${team}`, "spawn", spawn.x, LANE_CENTER_Y, [stringProp("team", team)]);
    for (const tier of ["nexus", "inner", "outer"] as const) {
      const pos = tileCenter(col(LAYOUT.towers[tier]), 0);
      out.point(`${tier}_${team}`, "tower", pos.x, LANE_CENTER_Y, [
        stringProp("team", team),
        stringProp("tier", tier),
        stringProp("lane", tier === "nexus" ? "" : "mid"),
      ]);
    }
    // Loja: o retângulo atrás do muro da base, incluindo a abertura.
    const depth = (LAYOUT.baseWallX + 1) * TILE_SIZE;
    out.rect(
      `shop_${team}`,
      "shop",
      team === "blue" ? 0 : W * TILE_SIZE - depth,
      LAYOUT.base.top * TILE_SIZE,
      depth,
      (LAYOUT.base.bottom + 1 - LAYOUT.base.top) * TILE_SIZE,
      [stringProp("team", team)],
    );
  }

  // Monstro épico no centro do covil (no eixo do espelho, igual para os dois times).
  out.point("ciclope", "monster", HALF * TILE_SIZE, ((LAYOUT.lair.top + LAYOUT.lair.bottom + 1) / 2) * TILE_SIZE, [
    stringProp("kind", "ciclope"),
  ]);

  // Monstros dos acampamentos (cada time tem os seus, espelhados).
  for (const team of teams) {
    const side = team === "blue" ? "azul" : "vermelho";
    const col = (c: number) => (team === "blue" ? c : mirrorCol(c));
    for (const camp of LAYOUT.camps) {
      const campId = `${camp.id}_${side}`;
      camp.monsters.forEach((m, i) => {
        const pos = tileCenter(col(m.col), m.row);
        out.point(`${m.kind}_${campId}_${i + 1}`, "monster", pos.x, pos.y, [stringProp("kind", m.kind), stringProp("camp", campId)]);
      });
    }
  }

  // Runa no centro da ilha de baixo.
  out.point("runa", "rune", HALF * TILE_SIZE, ((LAYOUT.runeIsland.top + LAYOUT.runeIsland.bottom + 1) / 2) * TILE_SIZE, []);

  // Caminho dos minions azuis (os vermelhos percorrem ao contrário).
  const laneStartX = tileCenter(LAYOUT.base.right, 0).x;
  const laneEndX = tileCenter(mirrorCol(LAYOUT.base.right), 0).x;
  out.polyline(
    "lane_mid",
    "lane",
    [
      { x: laneStartX, y: LANE_CENTER_Y },
      { x: laneEndX, y: LANE_CENTER_Y },
    ],
    [stringProp("lane", "mid")],
  );

  return assembleTiledMap(left, out);
}
