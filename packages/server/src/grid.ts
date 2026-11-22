// Grid de colisão usado pela simulação: o do mapa mais as torres e os nexus, que são fixos.
// Sem isso, o caminho atravessava a estrutura e a colisão suave empurrava o herói de volta
// a cada tick (o herói ficava preso no próprio nexus ao sair da base).
// Torre destruída continua bloqueando: os escombros ficam no lugar.
// Calculado uma vez por mapa e dividido por todas as salas que usam aquele mapa.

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

/** Torres, nexus e o monstro do covil (que não sai do lugar) bloqueiam o caminho. Os dos acampamentos andam. */
function structureCircles(map: GameMap): { x: number; y: number; r: number }[] {
  const towers = getObjectLayer(map.tiled, "objects")
    .objects.filter((o) => o.type === "tower")
    .map((o) => ({ x: o.x, y: o.y, r: towerRadius(String(getProperty(o, "tier") ?? "")) }));
  const monsters = getMonsterSpawns(map.tiled)
    .filter((m) => !m.camp)
    .map((m) => ({ x: m.x, y: m.y, r: MONSTER.radius }));
  return [...towers, ...monsters];
}

const grids = new Map<MapId, CollisionGrid>();
const bushes = new Map<MapId, BushMap>();

/** Grid de colisão do mapa, com as estruturas. */
export function mapGrid(map: GameMap): CollisionGrid {
  let grid = grids.get(map.id);
  if (!grid) {
    grid = CollisionGrid.fromMap(map.tiled).withBlockedCircles(structureCircles(map));
    grids.set(map.id, grid);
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
