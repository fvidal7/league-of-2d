// Medo (Grito aterrorizante do Berserker): a unidade foge de quem gritou, sem atacar nem usar
// habilidade. O caminho e o alvo ficam guardados e voltam a valer quando o medo passa.

import { SKILLS, direction, isFeared, isKnocked } from "@moba/shared";
import type { Hero, Minion } from "@moba/shared/schema";
import type { World } from "../world";
import { stepWithCollision } from "./movement";
import { controlSeconds, fleeSpeed } from "./status";

/** Com medo por `seconds`, fugindo de `sourceId` (ou de `from`, se ele não existir mais). */
export function fear(world: World, unit: Hero | Minion, seconds: number, sourceId: string, from: { x: number; y: number }): void {
  if (unit.dead) return;
  const until = world.state.time + controlSeconds(world, unit, seconds) * 1000;
  if (until > unit.fearUntil) unit.fearUntil = until;
  world.fears.set(unit.id, { sourceId, x: from.x, y: from.y });
}

/** Quem está com medo anda para longe de quem gritou (desliza em parede, para em obstáculo). */
export function updateFear(world: World, dt: number): void {
  const { state, grid } = world;
  if (world.fears.size === 0) return;
  for (const [id, f] of world.fears) {
    const hero = state.players.get(id);
    const unit = hero ?? state.minions.get(id);
    if (!unit || unit.dead || !isFeared(unit, state.time)) {
      world.fears.delete(id);
      continue;
    }
    if (hero && world.dashes.has(id)) continue;
    // Sendo empurrado ou puxado: o deslocamento manda.
    if (isKnocked(unit, state.time)) continue;
    const source = state.players.get(f.sourceId);
    const from = source && !source.dead ? source : f;
    const dir = direction(from, unit) ?? { x: unit.team === "blue" ? -1 : 1, y: 0 };
    const speed = fleeSpeed(state.time, unit, !!hero) * SKILLS.fearFleeSpeed;
    if (speed <= 0) continue;
    const pos = { x: unit.x, y: unit.y };
    stepWithCollision(grid, pos, dir, speed * dt);
    if (pos.x !== unit.x) unit.x = pos.x;
    if (pos.y !== unit.y) unit.y = pos.y;
  }
}
