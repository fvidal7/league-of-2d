// Caminho das lanes para os minions: a polyline do mapa (da base azul até a vermelha) percorrida na
// direção da base inimiga, ponto a ponto. O deslocamento lateral da onda fica perpendicular ao
// trecho, sempre para o mesmo lado da lane (os dois times espalham igual).

import { distance, mapLane, type GameMap, type Vec2 } from "@moba/shared";

/** Pontos da lane na ordem em que o time anda (azul: como no mapa; vermelho: ao contrário). */
export function laneRoute(map: GameMap, laneId: string, team: string): Vec2[] {
  const points = mapLane(map, laneId).points;
  return team === "red" ? [...points].reverse() : points;
}

/** Normal do trecho que chega no ponto `i` da rota, apontando para o mesmo lado nos dois times. */
function sideNormal(route: Vec2[], i: number, team: string): Vec2 {
  const a = route[Math.max(0, i - 1)]!;
  const b = route[Math.max(1, i)]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  // Direção do trecho como o azul anda (o vermelho anda ao contrário).
  const sign = team === "red" ? -1 : 1;
  const dx = ((b.x - a.x) / len) * sign;
  const dy = ((b.y - a.y) / len) * sign;
  return { x: -dy, y: dx };
}

/** Onde o minion mira no ponto `i` da rota, com o deslocamento lateral dele. */
export function waypointTarget(route: Vec2[], i: number, offset: number, team: string): Vec2 {
  const p = route[Math.min(i, route.length - 1)]!;
  const n = sideNormal(route, i, team);
  return { x: p.x + n.x * offset, y: p.y + n.y * offset };
}

/** Direção do primeiro trecho da rota (para enfileirar a onda que nasce). */
export function routeStartDirection(route: Vec2[]): Vec2 {
  const a = route[0]!;
  const b = route[1] ?? a;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}

/** Deslocamento lateral do ponto de nascimento (mesmo lado da lane para os dois times). */
export function spawnSideNormal(route: Vec2[], team: string): Vec2 {
  return sideNormal(route, 1, team);
}

/**
 * Próximo ponto da rota a partir de `pos` (voltando de uma perseguição): o fim do trecho mais perto.
 * Assim o minion retoma a lane onde está, sem voltar atrás.
 */
export function nextWaypoint(route: Vec2[], pos: Vec2): number {
  let best = 1;
  let bestDist = Infinity;
  for (let i = 1; i < route.length; i++) {
    const d = distanceToSegment(pos, route[i - 1]!, route[i]!);
    if (d < bestDist - 0.01) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** Distância de `pos` até a lane (o trecho mais perto da rota). */
export function distanceToRoute(route: Vec2[], pos: Vec2): number {
  let best = Infinity;
  for (let i = 1; i < route.length; i++) best = Math.min(best, distanceToSegment(pos, route[i - 1]!, route[i]!));
  return best;
}

/** Quanto da rota (em px, desde o começo) já foi andado até o ponto da lane mais perto de `pos`. */
export function routeProgress(route: Vec2[], pos: Vec2): number {
  let bestDist = Infinity;
  let best = 0;
  let walked = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((pos.x - a.x) * (b.x - a.x) + (pos.y - a.y) * (b.y - a.y)) / (len * len)));
    const d = Math.hypot(pos.x - (a.x + (b.x - a.x) * t), pos.y - (a.y + (b.y - a.y) * t));
    if (d < bestDist - 0.01) {
      bestDist = d;
      best = walked + len * t;
    }
    walked += len;
  }
  return best;
}

/** Ponto do centro da lane depois de andar `progress` px pela rota (preso entre as pontas). */
export function pointAtProgress(route: Vec2[], progress: number): Vec2 {
  let left = Math.max(0, progress);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len || i === route.length - 1) {
      const t = len === 0 ? 0 : Math.min(1, left / len);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= len;
  }
  return { x: route[0]!.x, y: route[0]!.y };
}
