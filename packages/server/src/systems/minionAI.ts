// IA dos minions: andam pela lane até a base inimiga e brigam com o que estiver perto.
// Prioridade de alvo dentro do raio de aggro: minion > torre > herói, exceto quando um herói
// inimigo acabou de atacar um herói aliado por perto (aí o agressor vira o alvo).

import { CALL_FOR_HELP_MS, MINION, PROJECTILE_SPEED, distance, findPath } from "@moba/shared";
import type { Hero, Minion, Unit } from "@moba/shared/schema";
import { attackDistance, findUnit, type MinionRuntime, type World } from "../world";
import { isValidTarget } from "./damage";
import { performAttack } from "./combat";
import { LANE } from "./minionLifecycle";

function nearest<T extends Unit>(from: Unit, units: Iterable<T>, accept: (u: T) => boolean): T | undefined {
  let best: T | undefined;
  let bestDist = Infinity;
  for (const u of units) {
    if (!accept(u)) continue;
    const d = distance(from, u);
    if (d < bestDist) {
      bestDist = d;
      best = u;
    }
  }
  return best;
}

/** Herói inimigo por perto que bateu há pouco num herói aliado também por perto. */
function isAggressor(world: World, minion: Minion, hero: Hero): boolean {
  const { state } = world;
  if (hero.dead || hero.team === minion.team || distance(minion, hero) > MINION.aggroRadius) return false;
  const aggr = world.aggression.get(hero.id);
  if (!aggr || state.time - aggr.at > CALL_FOR_HELP_MS) return false;
  const victim = state.players.get(aggr.victimId);
  return !!victim && !victim.dead && victim.team === minion.team && distance(minion, victim) <= MINION.aggroRadius;
}

export function chooseMinionTarget(world: World, minion: Minion): Unit | undefined {
  const { state } = world;
  const heroes = [...state.players.values()];
  const aggro = MINION.aggroRadius;

  const aggressor = nearest(minion, heroes, (h) => isAggressor(world, minion, h));
  if (aggressor) return aggressor;

  const current = findUnit(state, minion.targetId);
  if (isValidTarget(state, minion, current) && attackDistance(state, minion, current) <= MINION.leashRadius) {
    return current;
  }

  const inAggro = (u: Unit) => isValidTarget(state, minion, u) && attackDistance(state, minion, u) <= aggro;
  return (
    nearest(minion, state.minions.values(), inAggro) ??
    nearest(minion, state.towers.values(), inAggro) ??
    nearest(minion, heroes, inAggro)
  );
}

function setMode(rt: MinionRuntime, mode: MinionRuntime["mode"]): void {
  if (rt.mode === mode) return;
  rt.mode = mode;
  rt.repathAt = 0; // trocou de ideia: recalcula o caminho já
}

export function updateMinions(world: World): void {
  const { state } = world;
  state.minions.forEach((minion) => {
    const rt = world.minions.get(minion.id);
    if (minion.dead || !rt) return;
    const stats = minion.kind === "ranged" ? MINION.ranged : MINION.melee;

    const target = chooseMinionTarget(world, minion);
    const targetId = target?.id ?? "";
    if (minion.targetId !== targetId) minion.targetId = targetId;

    if (target) {
      setMode(rt, "chase");
      if (attackDistance(state, minion, target) <= stats.range) {
        world.paths.delete(minion.id);
        if (state.time >= rt.nextAttackAt) {
          rt.nextAttackAt = state.time + 1000 / stats.attacksPerSecond;
          performAttack(world, minion, target, stats.damage, stats.range, PROJECTILE_SPEED.minion);
        }
        return;
      }
      if (state.time >= rt.repathAt || !world.paths.has(minion.id)) {
        rt.repathAt = state.time + MINION.chaseRepathMs;
        world.paths.set(minion.id, findPath(world.grid, minion, target));
      }
      return;
    }

    // Sem alvo: segue (ou volta para) a lane em direção à base inimiga.
    setMode(rt, "lane");
    if (state.time >= rt.repathAt || !world.paths.has(minion.id)) {
      rt.repathAt = state.time + MINION.laneRepathMs;
      const end = minion.team === "blue" ? LANE.red : LANE.blue;
      world.paths.set(minion.id, findPath(world.grid, minion, { x: end.x, y: end.y + rt.laneOffset }));
    }
  });
}
