// Gera o mapa de 2 lanes (3v3 e 4v4) no formato JSON do Tiled. Salvo em maps/twolanes.json (pnpm gen:map).
// Lanes paralelas em cima e embaixo; a base fica no meio da altura e sai por uma abertura para cada
// lane; entre as lanes, a jungle, o rio com o covil do Ciclope e a ilha da runa. Espelhado na
// horizontal: o lado vermelho é cópia do azul (coluna c ↔ 99 - c).

import { TILE_SIZE } from "../balance";
import type { Team } from "../protocol";
import { HalfGrid, ObjectWriter, assembleTiledMap, rng, stringProp, tileCenter, type TileRect } from "./mapBuilder";
import type { TiledMap } from "./tiled";
import { Tile } from "./tiles";

export const TWO_LANE_WIDTH_TILES = 100;
export const TWO_LANE_HEIGHT_TILES = 50;

const W = TWO_LANE_WIDTH_TILES;
const H = TWO_LANE_HEIGHT_TILES;
const HALF = W / 2;

/** Layout em tiles do lado azul (o vermelho é espelhado). Retângulos inclusive nas quatro bordas. */
export const TWO_LANE_LAYOUT = {
  /** As duas lanes (4 tiles de largura), da saída da base até o rio. */
  lanes: {
    top: { top: 5, bottom: 8 },
    bot: { top: 41, bottom: 44 },
  },
  laneStartCol: 5,
  /** Colunas da saída da base, que sobe (e desce) até as lanes. */
  exit: { left: 5, right: 8 },
  base: { left: 1, right: 10, top: 19, bottom: 30 },
  baseWallX: 11,
  /** Porta lateral da base para a jungle. */
  door: { top: 23, bottom: 26 },
  spawn: { col: 8, row: 24.5 }, // na frente do nexus, para não nascer de cara nele
  nexus: { col: 5, row: 24.5 },
  towers: { inner: 20, outer: 34 },
  riverLeft: 48,
  /** A ponte de cada lane passa da lane este tanto de cada lado (6 tiles), para a briga no meio não ficar num corredor. */
  bridgeMargin: 1,
  lake: { left: 44, top: 12, bottom: 23 },
  lair: { left: 46, top: 14, bottom: 21 },
  walkway: { left: 44, right: 45, top: 17, bottom: 18 },
  runePond: { left: 46, top: 28, bottom: 36 },
  runeIsland: { left: 48, top: 30, bottom: 34 },
  runeWalkway: { left: 46, right: 47, top: 31, bottom: 32 },
  camps: [
    {
      id: "cogumelos",
      clearing: { left: 16, top: 12, right: 24, bottom: 18 },
      floor: { left: 18, top: 13, right: 22, bottom: 16 },
      monsters: [
        { kind: "cogumelo", col: 19, row: 14 },
        { kind: "cogumelo", col: 21, row: 15 },
      ],
    },
    {
      id: "urso",
      clearing: { left: 29, top: 21, right: 37, bottom: 27 },
      floor: { left: 31, top: 22, right: 35, bottom: 26 },
      monsters: [
        { kind: "urso", col: 34, row: 24 },
        { kind: "fera", col: 31, row: 23 },
        { kind: "fera", col: 31, row: 25 },
      ],
    },
    {
      // Só o grande está no mapa: os 2 pequenos saem dele quando morre (CAMP_MONSTERS.slime.splitInto).
      id: "slime",
      clearing: { left: 15, top: 31, right: 24, bottom: 37 },
      floor: { left: 17, top: 32, right: 22, bottom: 35 },
      monsters: [{ kind: "slime", col: 19, row: 34 }],
    },
  ],
  trails: [
    { left: 11, top: 24, right: 30, bottom: 25 }, // porta da base → urso
    { left: 26, top: 9, right: 27, bottom: 40 }, // espinha da jungle, de lane a lane
    { left: 22, top: 17, right: 43, bottom: 18 }, // cogumelos → covil
    { left: 14, top: 9, right: 15, bottom: 13 }, // lane de cima → cogumelos
    { left: 33, top: 28, right: 34, bottom: 40 }, // lane de baixo → urso
    { left: 33, top: 31, right: 45, bottom: 32 }, // runa → trilha da lane de baixo ao urso
    { left: 13, top: 36, right: 16, bottom: 40 }, // lane de baixo → slime
    { left: 13, top: 36, right: 17, bottom: 37 },
  ],
  bushes: [
    { left: 45, top: 3, right: 47, bottom: 4 }, // acima da lane de cima, zona neutra
    { left: 44, top: 9, right: 47, bottom: 10 }, // abaixo da lane de cima, zona neutra
    { left: 39, top: 3, right: 42, bottom: 4 }, // acima da lane de cima, na frente da torre externa
    { left: 45, top: 45, right: 47, bottom: 46 }, // abaixo da lane de baixo, zona neutra
    { left: 44, top: 39, right: 47, bottom: 40 }, // acima da lane de baixo, zona neutra
    { left: 39, top: 45, right: 42, bottom: 46 }, // abaixo da lane de baixo, na frente da torre externa
    { left: 40, top: 15, right: 43, bottom: 16 }, // entrada da passarela do covil
    { left: 42, top: 33, right: 45, bottom: 34 }, // entrada da passarela da runa
    { left: 20, top: 27, right: 23, bottom: 29 }, // meio da jungle
    { left: 30, top: 13, right: 33, bottom: 14 }, // perto dos cogumelos (fora do alcance da torre externa)
  ],
} as const;

const L = TWO_LANE_LAYOUT;

/** Linha central de cada lane, em px. */
export const TWO_LANE_CENTER_Y = {
  top: ((L.lanes.top.top + L.lanes.top.bottom + 1) / 2) * TILE_SIZE,
  bot: ((L.lanes.bot.top + L.lanes.bot.bottom + 1) / 2) * TILE_SIZE,
} as const;

function mirror(col: number): number {
  return W - 1 - col;
}

/** Perto demais de uma lane ou da saída da base para ter árvore. */
function nearPath(x: number, y: number): boolean {
  for (const lane of Object.values(L.lanes)) if (y >= lane.top - 2 && y <= lane.bottom + 2) return true;
  return x <= L.exit.right + 2 && y >= L.lanes.top.top && y <= L.lanes.bot.bottom;
}

function buildLeftHalf(seed: number): HalfGrid {
  const rand = rng(seed);
  const grid = new HalfGrid(HALF, H, rand);
  const set = (x: number, y: number, tile: Parameters<HalfGrid["set"]>[2]) => grid.set(x, y, tile);
  const fill = (r: TileRect, tile: Parameters<HalfGrid["fill"]>[1]) => grid.fill(r, tile);

  // Bosques primeiro: o resto (lanes, base, rio, clareiras, trilhas) é pintado por cima.
  for (let i = 0; i < 34; i++) {
    const inJungle = rand() < 0.8;
    const cx = 13 + Math.floor(rand() * (L.riverLeft - 16));
    const cy = inJungle
      ? L.lanes.top.bottom + 3 + Math.floor(rand() * (L.lanes.bot.top - L.lanes.top.bottom - 5))
      : rand() < 0.5
        ? 1 + Math.floor(rand() * 2)
        : H - 3 + Math.floor(rand() * 2);
    const radius = 1 + rand() * 1.5;
    const tile = rand() < 0.75 ? Tile.TREE : Tile.ROCK;
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
        if (y <= 0 || y >= H - 1 || nearPath(x, y)) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) set(x, y, tile);
      }
    }
  }

  // Lanes de pedra, da saída da base até o rio, e a saída da base subindo e descendo até elas.
  for (const lane of Object.values(L.lanes)) {
    fill({ left: L.laneStartCol, top: lane.top, right: L.riverLeft - 1, bottom: lane.bottom }, Tile.STONE);
  }
  fill({ left: L.exit.left, top: L.lanes.top.top, right: L.exit.right, bottom: L.base.top - 1 }, Tile.STONE);
  fill({ left: L.exit.left, top: L.base.bottom + 1, right: L.exit.right, bottom: L.lanes.bot.bottom }, Tile.STONE);

  // Base: piso do time cercado de pedras, com as duas aberturas e a porta para a jungle.
  const b = L.base;
  fill(b, Tile.BASE_BLUE);
  for (let x = b.left; x <= L.baseWallX; x++) {
    const opening = x >= L.exit.left && x <= L.exit.right;
    set(x, b.top - 1, opening ? Tile.STONE : Tile.ROCK);
    set(x, b.bottom + 1, opening ? Tile.STONE : Tile.ROCK);
  }
  for (let y = b.top - 1; y <= b.bottom + 1; y++) {
    if (y < L.door.top || y > L.door.bottom) set(L.baseWallX, y, Tile.ROCK);
  }

  // Rio no centro, com uma ponte (mais larga que a lane) em cada lane.
  for (let y = 0; y < H; y++) {
    const m = L.bridgeMargin;
    const onBridge = Object.values(L.lanes).some((lane) => y >= lane.top - m && y <= lane.bottom + m);
    for (let x = L.riverLeft; x < HALF; x++) set(x, y, onBridge ? Tile.BRIDGE : Tile.WATER);
  }

  // Covil do Ciclope e ilha da runa: lago, ilha e passarela.
  fill({ left: L.lake.left, top: L.lake.top, right: HALF - 1, bottom: L.lake.bottom }, Tile.WATER);
  fill({ left: L.lair.left, top: L.lair.top, right: HALF - 1, bottom: L.lair.bottom }, Tile.LAIR);
  fill(L.walkway, Tile.WALKWAY);
  fill({ left: L.runePond.left, top: L.runePond.top, right: HALF - 1, bottom: L.runePond.bottom }, Tile.WATER);
  fill({ left: L.runeIsland.left, top: L.runeIsland.top, right: HALF - 1, bottom: L.runeIsland.bottom }, Tile.LAIR);
  fill(L.runeWalkway, Tile.WALKWAY);

  // Acampamentos: clareira de grama, chão de terra no meio; depois as trilhas e os arbustos.
  for (const camp of L.camps) {
    fill(camp.clearing, () => (rand() < 0.22 ? Tile.GRASS_DARK : Tile.GRASS));
    fill(camp.floor, Tile.TRAIL);
  }
  for (const trail of L.trails) fill(trail, Tile.TRAIL);
  for (const bush of L.bushes) fill(bush, Tile.BUSH);

  // Borda de pedra em volta do mapa (a direita vem do espelhamento).
  for (let x = 0; x < HALF; x++) {
    set(x, 0, Tile.ROCK);
    set(x, H - 1, Tile.ROCK);
  }
  for (let y = 0; y < H; y++) set(0, y, Tile.ROCK);
  return grid;
}

export function generateTwoLaneMap(seed = 11): TiledMap {
  const left = buildLeftHalf(seed);
  const out = new ObjectWriter();
  const px = (col: number, row: number) => ({ x: (col + 0.5) * TILE_SIZE, y: (row + 0.5) * TILE_SIZE });

  const teams: Team[] = ["blue", "red"];
  for (const team of teams) {
    const col = (c: number) => (team === "blue" ? c : mirror(c));
    const spawn = px(col(L.spawn.col), L.spawn.row);
    out.point(`spawn_${team}`, "spawn", spawn.x, spawn.y, [stringProp("team", team)]);
    const nexus = px(col(L.nexus.col), L.nexus.row);
    out.point(`nexus_${team}`, "tower", nexus.x, nexus.y, [
      stringProp("team", team),
      stringProp("tier", "nexus"),
      stringProp("lane", ""),
    ]);
    for (const lane of ["top", "bot"] as const) {
      for (const tier of ["inner", "outer"] as const) {
        const x = tileCenter(col(L.towers[tier]), 0).x;
        out.point(`${tier}_${lane}_${team}`, "tower", x, TWO_LANE_CENTER_Y[lane], [
          stringProp("team", team),
          stringProp("tier", tier),
          stringProp("lane", lane),
        ]);
      }
    }
    const depth = (L.baseWallX + 1) * TILE_SIZE;
    out.rect(
      `shop_${team}`,
      "shop",
      team === "blue" ? 0 : W * TILE_SIZE - depth,
      L.base.top * TILE_SIZE,
      depth,
      (L.base.bottom + 1 - L.base.top) * TILE_SIZE,
      [stringProp("team", team)],
    );
  }

  // Ciclope no centro do covil e runa no centro da ilha (no eixo do espelho).
  out.point("ciclope", "monster", HALF * TILE_SIZE, ((L.lair.top + L.lair.bottom + 1) / 2) * TILE_SIZE, [
    stringProp("kind", "ciclope"),
  ]);
  for (const team of teams) {
    const side = team === "blue" ? "azul" : "vermelho";
    const col = (c: number) => (team === "blue" ? c : mirror(c));
    for (const camp of L.camps) {
      const campId = `${camp.id}_${side}`;
      camp.monsters.forEach((m, i) => {
        const pos = tileCenter(col(m.col), m.row);
        out.point(`${m.kind}_${campId}_${i + 1}`, "monster", pos.x, pos.y, [stringProp("kind", m.kind), stringProp("camp", campId)]);
      });
    }
  }
  out.point("runa", "rune", HALF * TILE_SIZE, ((L.runeIsland.top + L.runeIsland.bottom + 1) / 2) * TILE_SIZE, []);

  // Caminho dos minions azuis em cada lane: sai da base, vira na lane e entra na base vermelha.
  const exitX = ((L.exit.left + L.exit.right + 1) / 2) * TILE_SIZE;
  const exitXRed = W * TILE_SIZE - exitX;
  const startY = { top: (L.base.top + 0.5) * TILE_SIZE, bot: (L.base.bottom + 0.5) * TILE_SIZE };
  for (const lane of ["top", "bot"] as const) {
    const y = TWO_LANE_CENTER_Y[lane];
    out.polyline(
      `lane_${lane}`,
      "lane",
      [
        { x: exitX, y: startY[lane] },
        { x: exitX, y },
        { x: exitXRed, y },
        { x: exitXRed, y: startY[lane] },
      ],
      [stringProp("lane", lane)],
    );
  }

  return assembleTiledMap(left, out);
}
