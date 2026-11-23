// IA das torres e do nexus (números do nexus em NEXUS): escolhe o alvo pela prioridade e atira no ritmo da torre.
// Prioridade: 1) herói inimigo que atacou um herói aliado dentro do alcance da torre;
//             2) minion inimigo mais próximo; 3) herói inimigo mais próximo.
// Mantém o alvo atual enquanto ele continuar válido, a não ser que apareça alguém da prioridade 1.

import { CALL_FOR_HELP_MS, NEXUS, PROJECTILE_SPEED, distance, isBaseExposed, towerStats } from "@moba/shared";
import type { Hero, Tower, Unit } from "@moba/shared/schema";
import { findUnit, type World } from "../world";
import { spawnProjectile } from "./projectiles";

function inRange(tower: Tower, unit: Unit): boolean {
  return !unit.dead && unit.team !== tower.team && distance(tower, unit) <= towerStats(tower.tier).range;
}

/** Herói inimigo, no alcance, que bateu há pouco num herói aliado que também está no alcance. */
function isCallForHelpTarget(world: World, tower: Tower, hero: Hero): boolean {
  const { state } = world;
  if (!inRange(tower, hero)) return false;
  const aggr = world.aggression.get(hero.id);
  if (!aggr || state.time - aggr.at > CALL_FOR_HELP_MS) return false;
  const victim = state.players.get(aggr.victimId);
  return !!victim && !victim.dead && victim.team === tower.team && distance(tower, victim) <= towerStats(tower.tier).range;
}

function nearest<T extends Unit>(tower: Tower, units: Iterable<T>, accept: (u: T) => boolean): T | undefined {
  let best: T | undefined;
  let bestDist = Infinity;
  for (const u of units) {
    if (!accept(u)) continue;
    const d = distance(tower, u);
    if (d < bestDist) {
      bestDist = d;
      best = u;
    }
  }
  return best;
}

export function chooseTowerTarget(world: World, tower: Tower): Unit | undefined {
  const { state } = world;
  const heroes = [...state.players.values()];

  const helpTarget = nearest(tower, heroes, (h) => isCallForHelpTarget(world, tower, h));
  const current = findUnit(state, tower.targetId);
  const currentValid = !!current && inRange(tower, current);

  if (helpTarget) {
    const currentIsHelp = currentValid && state.players.get(current.id) === current && isCallForHelpTarget(world, tower, current as Hero);
    return currentIsHelp ? current : helpTarget;
  }
  if (currentValid) return current;
  return (
    nearest(tower, state.minions.values(), (m) => inRange(tower, m)) ??
    nearest(tower, heroes, (h) => inRange(tower, h))
  );
}

export function updateTowers(world: World): void {
  const { state } = world;
  state.towers.forEach((tower) => {
    if (tower.dead) return;
    const stats = towerStats(tower.tier);
    const target = chooseTowerTarget(world, tower);
    const targetId = target?.id ?? "";
    if (tower.targetId !== targetId) tower.targetId = targetId;
    if (!target) return;

    let rt = world.towers.get(tower.id);
    if (!rt) {
      rt = { nextAttackAt: 0 };
      world.towers.set(tower.id, rt);
    }
    if (state.time < rt.nextAttackAt) return;
    rt.nextAttackAt = state.time + 1000 / stats.attacksPerSecond;
    // Base exposta (o time não tem mais torre de pé): o nexus bate menos.
    const exposed = tower.tier === "nexus" && isBaseExposed(state.towers.values(), tower.team);
    const damage = stats.damage * (exposed ? NEXUS.exposedDamageMultiplier : 1);
    spawnProjectile(world, tower, target, damage, PROJECTILE_SPEED.tower, "tower", { type: "fisico" });
  });
}
