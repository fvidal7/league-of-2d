// Gera o mapa da arena (modos arena e zona) no formato JSON do Tiled: salvo em maps/arena.json
// (pnpm gen:map). Pequeno, sem lane, torre, monstro nem runa: só a base de cada time, paredes para
// se cobrir, água (bloqueia o passo, não os tiros), arbustos e a zona de dominação no meio. Espelhado na horizontal (o lado
// vermelho é cópia do azul) e na vertical (a metade de baixo é cópia da de cima).

import { TILE_SIZE } from "../balance";
import type { Team } from "../protocol";
import { HalfGrid, ObjectWriter, assembleTiledMap, rng, stringProp, tileCenter, type TileRect } from "./mapBuilder";
import type { TiledMap } from "./tiled";
import { Tile, type TileId } from "./tiles";

/**
 * Layout em tiles do quarto de cima do lado azul (colunas 0–19, linhas 0–11). Cada retângulo é
 * repetido espelhado na metade de baixo (linha `height - 1 - y`) e no lado vermelho.
 */
export const ARENA_LAYOUT = {
  width: 40,
  height: 24,
  /** Base do time: onde nasce e regenera (a "loja" do mapa, sem loja de verdade). */
  base: { left: 1, top: 9, right: 4, bottom: 14 },
  spawnCol: 2,
  /** Muro da base (pedra), deixando a frente aberta. */
  baseWalls: [
    { left: 1, top: 8, right: 5, bottom: 8 },
    { left: 5, top: 6, right: 5, bottom: 7 },
  ],
  /** Paredes para se cobrir (pedra). */
  cover: [
    { left: 8, top: 9, right: 8, bottom: 10 }, // na frente da base
    { left: 12, top: 6, right: 15, bottom: 6 }, // muro comprido entre a base e o meio
    { left: 18, top: 8, right: 19, bottom: 9 }, // forte do meio (junto com o espelho: 4 tiles)
  ],
  /** Lagos (bloqueiam o passo, os tiros passam). */
  water: [{ left: 9, top: 2, right: 11, bottom: 3 }],
  /** Árvores na borda de cima do meio, fechando o corredor da borda. */
  trees: [{ left: 17, top: 1, right: 19, bottom: 2 }],
  /** Arbustos. */
  bushes: [
    { left: 2, top: 2, right: 5, bottom: 4 }, // canto, ao lado da base
    { left: 14, top: 3, right: 16, bottom: 4 }, // atrás do muro comprido
    { left: 10, top: 10, right: 12, bottom: 11 }, // no caminho da base para o meio
  ],
  /** Arbusto no miolo do forte do meio (o mapa do modo gemas não tem: a mina fica ali). */
  fortBush: { left: 18, top: 10, right: 19, bottom: 11 },
} as const;

const W = ARENA_LAYOUT.width;
const H = ARENA_LAYOUT.height;
const HALF = W / 2;

/** O retângulo e o espelho dele na metade de baixo. */
function fillMirrored(grid: HalfGrid, r: TileRect, tile: TileId): void {
  grid.fill(r, tile);
  grid.fill({ left: r.left, right: r.right, top: H - 1 - r.bottom, bottom: H - 1 - r.top }, tile);
}

function buildLeftHalf(seed: number, gems: boolean): HalfGrid {
  const grid = new HalfGrid(HALF, H, rng(seed));
  const L = ARENA_LAYOUT;
  grid.fill(L.base, Tile.BASE_BLUE);
  for (const r of L.baseWalls) fillMirrored(grid, r, Tile.ROCK);
  for (const r of L.cover) fillMirrored(grid, r, Tile.ROCK);
  for (const r of L.water) fillMirrored(grid, r, Tile.WATER);
  for (const r of L.trees) fillMirrored(grid, r, Tile.TREE);
  for (const r of L.bushes) fillMirrored(grid, r, Tile.BUSH);
  if (!gems) fillMirrored(grid, L.fortBush, Tile.BUSH);
  // Borda de pedra (a direita vem do espelhamento).
  for (let x = 0; x < HALF; x++) {
    grid.set(x, 0, Tile.ROCK);
    grid.set(x, H - 1, Tile.ROCK);
  }
  for (let y = 0; y < H; y++) grid.set(0, y, Tile.ROCK);
  return grid;
}

/**
 * `gems`: o mapa do modo gemas, sem o arbusto do miolo do forte (quem fica na mina não some) e com a
 * mina no centro no lugar da zona.
 */
export function generateArenaMap(seed = 11, gems = false): TiledMap {
  const left = buildLeftHalf(seed, gems);
  const out = new ObjectWriter();
  const { base } = ARENA_LAYOUT;
  const midY = (H / 2) * TILE_SIZE;
  for (const team of ["blue", "red"] as Team[]) {
    const col = (c: number) => (team === "blue" ? c : W - 1 - c);
    out.point(`spawn_${team}`, "spawn", tileCenter(col(ARENA_LAYOUT.spawnCol), 0).x, midY, [stringProp("team", team)]);
    // "Loja" = a base: lá o herói regenera rápido (a arena não tem loja de verdade).
    const leftCol = team === "blue" ? base.left : W - 1 - base.right;
    out.rect(
      `shop_${team}`,
      "shop",
      leftCol * TILE_SIZE,
      base.top * TILE_SIZE,
      (base.right - base.left + 1) * TILE_SIZE,
      (base.bottom - base.top + 1) * TILE_SIZE,
      [stringProp("team", team)],
    );
  }
  // Zona de dominação (modo zona) ou mina de gemas: no centro, em volta do forte do meio.
  if (gems) out.point("mina", "gemMine", HALF * TILE_SIZE, midY, []);
  else out.point("zona", "zone", HALF * TILE_SIZE, midY, []);
  return assembleTiledMap(left, out);
}
