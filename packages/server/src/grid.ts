// Grid de colisão usado pela simulação: o do mapa mais as torres e os nexus, que são fixos.
// Sem isso, o caminho atravessava a estrutura e a colisão suave empurrava o herói de volta
// a cada tick (o herói ficava preso no próprio nexus ao sair da base).
// Torre destruída continua bloqueando: os escombros ficam no lugar.

import { BushMap, CollisionGrid, getObjectLayer, getProperty, laneMap, towerRadius } from "@moba/shared";

function structureCircles(): { x: number; y: number; r: number }[] {
  return getObjectLayer(laneMap, "objects")
    .objects.filter((o) => o.type === "tower")
    .map((o) => ({ x: o.x, y: o.y, r: towerRadius(String(getProperty(o, "tier") ?? "")) }));
}

export const gameGrid = CollisionGrid.fromMap(laneMap).withBlockedCircles(structureCircles());

/** Arbustos do mapa (onde os heróis se escondem). */
export const gameBushes = BushMap.fromMap(laneMap);
