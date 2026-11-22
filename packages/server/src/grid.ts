// Grid de colisão usado pela simulação: o do mapa mais as torres e os nexus, que são fixos.
// Sem isso, o caminho atravessava a estrutura e a colisão suave empurrava o herói de volta
// a cada tick (o herói ficava preso no próprio nexus ao sair da base).
// Torre destruída para de bloquear: os escombros dão passagem (antes fechavam quase a lane toda).
// Calculado uma vez por mapa (e por conjunto de torres caídas) e dividido entre as salas.

import {
  BushMap,
  CollisionGrid,
  DEFAULT_MAP_ID,
  MAPS,
  MONSTER,
  getMonsterSpawns,
  getObjectLayer,
  getProperty,
  towerRadius,
  type GameMap,
  type MapId,
} from "@moba/shared";

/**
 * Raio que a estrutura ocupa no grid. A torre fica só com a própria coluna de tiles (32×64 px);
 * com o raio dela inteiro (22) pegava também as colunas do lado (96×64), bem maior que o desenho.
 * O resto do corpo é a colisão suave (`separation.ts`). O nexus fica com o raio dele.
 */
function gridRadius(tier: string): number {
  return tier === "nexus" ? towerRadius(tier) : TOWER_GRID_RADIUS;
}
const TOWER_GRID_RADIUS = 16;

/** Torres, nexus e o monstro do covil (que não sai do lugar) bloqueiam o caminho. Os dos acampamentos andam. */
function structureCircles(map: GameMap, fallen: ReadonlySet<string>): { x: number; y: number; r: number }[] {
  const towers = getObjectLayer(map.tiled, "objects")
    .objects.filter((o) => o.type === "tower" && !fallen.has(o.name))
    .map((o) => ({ x: o.x, y: o.y, r: gridRadius(String(getProperty(o, "tier") ?? "")) }));
  const monsters = getMonsterSpawns(map.tiled)
    .filter((m) => !m.camp)
    .map((m) => ({ x: m.x, y: m.y, r: MONSTER.radius }));
  return [...towers, ...monsters];
}

const grids = new Map<string, CollisionGrid>();
const bushes = new Map<MapId, BushMap>();

/** Grid de colisão do mapa, com as estruturas de pé (`fallen`: ids das torres já destruídas). */
export function mapGrid(map: GameMap, fallen: Iterable<string> = []): CollisionGrid {
  const down = new Set(fallen);
  const key = `${map.id}|${[...down].sort().join(",")}`;
  let grid = grids.get(key);
  if (!grid) {
    grid = CollisionGrid.fromMap(map.tiled).withBlockedCircles(structureCircles(map, down));
    grids.set(key, grid);
  }
  return grid;
}

/** Arbustos do mapa (onde os heróis se escondem). */
export function mapBushes(map: GameMap): BushMap {
  let b = bushes.get(map.id);
  if (!b) {
    b = BushMap.fromMap(map.tiled);
    bushes.set(map.id, b);
  }
  return b;
}

/** Grid e arbustos do mapa padrão (o de 1 lane), para os testes. */
export const gameGrid = mapGrid(MAPS[DEFAULT_MAP_ID]);
export const gameBushes = mapBushes(MAPS[DEFAULT_MAP_ID]);
