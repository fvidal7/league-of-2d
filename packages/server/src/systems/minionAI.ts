// IA dos minions: andam pela lane até a base inimiga e brigam com o que estiver perto.
// Prioridade de alvo dentro do raio de aggro: minion > torre > herói, exceto quando um herói
// inimigo acabou de atacar um herói aliado por perto (aí o agressor vira o alvo).
// A prioridade vale também com alvo escolhido: um herói perseguido é trocado por um minion que
// entre no raio. E um herói só é perseguido por uma distância curta; depois o minion desiste
// dele por um tempo e volta para a lane. Herói longe da lane (mais que `MINION.heroLaneLeash`) nem é
// alvo: o minion não sai da lane atrás de ninguém.

import {
  CALL_FOR_HELP_MS,
  MINION,
  MONSTER,
  NEXUS,
  PROJECTILE_SPEED,
  distance,
  findPath,
  isBaseExposed,
  isMinionEmpowered,
  isIncapacitated,
  minionStats,
} from "@moba/shared";
import type { Hero, Minion, Unit } from "@moba/shared/schema";
import { attackDistance, findUnit, type MinionRuntime, type World } from "../world";
import { isValidTarget } from "./damage";
import { performAttack } from "./combat";
import { distanceToRoute, laneRoute, nextWaypoint, waypointTarget } from "./lanes";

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

/** Ordem de prioridade do tipo de alvo (menor = mais importante). */
function rank(world: World, u: Unit): number {
  if (world.state.minions.has(u.id)) return 0;
  if (world.state.towers.has(u.id)) return 1;
  return 2;
}

export function chooseMinionTarget(world: World, minion: Minion): Unit | undefined {
  const { state } = world;
  const heroes = [...state.players.values()];
  const aggro = MINION.aggroRadius;
  const ignore = world.minions.get(minion.id)?.ignoreHero;
  const route = laneRoute(world.map, minion.lane, minion.team);
  const ignored = (u: Unit) =>
    (!!ignore && ignore.id === u.id && state.time < ignore.until) ||
    (state.players.has(u.id) && distanceToRoute(route, u) > MINION.heroLaneLeash);

  const aggressor = nearest(minion, heroes, (h) => !ignored(h) && isAggressor(world, minion, h));
  if (aggressor) return aggressor;

  const inAggro = (u: Unit) =>
    !ignored(u) && isValidTarget(state, minion, u) && attackDistance(state, minion, u) <= aggro;
  const best =
    nearest(minion, state.minions.values(), inAggro) ??
    nearest(minion, state.towers.values(), inAggro) ??
    nearest(minion, heroes, inAggro);

  // Mantém o alvo atual (sem ficar trocando entre iguais), a menos que apareça algo mais importante.
  const current = findUnit(state, minion.targetId);
  if (
    current &&
    !ignored(current) &&
    isValidTarget(state, minion, current) &&
    attackDistance(state, minion, current) <= MINION.leashRadius &&
    (!best || rank(world, current) <= rank(world, best))
  ) {
    return current;
  }
  return best;
}

/** Perseguindo herói além do limite: desiste dele por um tempo. Devolve true se desistiu. */
function giveUpOnHero(world: World, minion: Minion, rt: MinionRuntime, target: Unit): boolean {
  if (!world.state.players.has(target.id)) {
    rt.chaseFrom = undefined;
    return false;
  }
  if (minion.targetId !== target.id || !rt.chaseFrom) rt.chaseFrom = { x: minion.x, y: minion.y };
  if (distance(minion, rt.chaseFrom) <= MINION.heroChaseDistance) return false;
  rt.ignoreHero = { id: target.id, until: world.state.time + MINION.heroGiveUpMs };
  rt.chaseFrom = undefined;
  return true;
}

/** Nexus de base exposta (sem nenhuma torre do time de pé): os minions batem mais nele. */
function exposedNexusFactor(world: World, target: Unit): number {
  const tower = world.state.towers.get(target.id);
  if (!tower || tower !== target || tower.tier !== "nexus") return 1;
  return isBaseExposed(world.state.towers.values(), tower.team) ? NEXUS.exposedMinionDamageMultiplier : 1;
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
    if (minion.dead || !rt || isIncapacitated(minion, state.time)) return;
    const stats = minionStats(minion.kind);

    let target = chooseMinionTarget(world, minion);
    if (target && giveUpOnHero(world, minion, rt, target)) target = undefined;
    else if (!target) rt.chaseFrom = undefined;
    const targetId = target?.id ?? "";
    if (minion.targetId !== targetId) minion.targetId = targetId;

    if (target) {
      setMode(rt, "chase");
      if (attackDistance(state, minion, target) <= stats.range) {
        world.paths.delete(minion.id);
        if (state.time >= rt.nextAttackAt) {
          rt.nextAttackAt = state.time + 1000 / stats.attacksPerSecond;
          // Perto de um herói aliado com a Bênção do Ciclope, bate mais forte.
          const empowered = isMinionEmpowered(minion, state.players.values(), state.time);
          const damage =
            stats.damage * (rt.power ?? 1) * (empowered ? 1 + MONSTER.buffMinionDamage : 1) * exposedNexusFactor(world, target);
          performAttack(world, minion, target, damage, stats.range, PROJECTILE_SPEED.minion);
        }
        return;
      }
      if (state.time >= rt.repathAt || !world.paths.has(minion.id)) {
        rt.repathAt = state.time + MINION.chaseRepathMs;
        world.paths.set(minion.id, findPath(world.grid, minion, target));
      }
      return;
    }

    // Sem alvo: segue (ou volta para) a lane em direção à base inimiga, ponto a ponto.
    const route = laneRoute(world.map, minion.lane, minion.team);
    if (rt.mode !== "lane") rt.waypoint = nextWaypoint(route, minion);
    setMode(rt, "lane");
    let i = rt.waypoint ?? 1;
    let goal = waypointTarget(route, i, rt.laneOffset, minion.team);
    if (i < route.length - 1 && distance(minion, goal) <= MINION.waypointReach) {
      rt.waypoint = ++i;
      goal = waypointTarget(route, i, rt.laneOffset, minion.team);
      rt.repathAt = 0;
    }
    if (state.time >= rt.repathAt || !world.paths.has(minion.id)) {
      rt.repathAt = state.time + MINION.laneRepathMs;
      world.paths.set(minion.id, findPath(world.grid, minion, goal));
    }
  });
}
