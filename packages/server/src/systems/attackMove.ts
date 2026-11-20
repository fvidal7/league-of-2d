// Ataque-movimento (tecla A + clique): o herói anda até o ponto e, no caminho, ataca o inimigo mais
// próximo que chegar perto. Quando o alvo morre ou some, procura outro ou volta a andar até o ponto.
// Termina ao chegar, ou com qualquer outra ordem (andar, atacar, parar, WASD) ou ao morrer.

import { ATTACK_MOVE, findPath, isIncapacitated, type Vec2 } from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { attackDistance, type World } from "../world";
import { isValidTarget } from "./damage";
import { heroStats } from "./heroStats";

export function startAttackMove(world: World, hero: Hero, to: Vec2): void {
  hero.targetId = "";
  world.paths.delete(hero.id);
  world.steer.delete(hero.id);
  world.attackMoves.set(hero.id, { x: to.x, y: to.y, needsPath: true });
}

/** Inimigo mais próximo que o ataque-movimento pega (heróis, minions e estruturas; nunca monstro neutro). */
export function attackMoveTarget(world: World, hero: Hero): Unit | undefined {
  const { state } = world;
  const radius = Math.max(heroStats(hero).range, ATTACK_MOVE.acquireRadius);
  let best: Unit | undefined;
  let bestDist = Infinity;
  const consider = (u: Unit) => {
    if (!isValidTarget(state, hero, u)) return;
    const d = attackDistance(state, hero, u);
    if (d <= radius && d < bestDist) {
      best = u;
      bestDist = d;
    }
  };
  state.players.forEach(consider);
  state.minions.forEach(consider);
  state.towers.forEach(consider);
  return best;
}

/** Antes do combate: escolhe alvo para quem está em ataque-movimento ou segue andando até o ponto. */
export function updateAttackMove(world: World): void {
  const { state } = world;
  for (const [id, move] of world.attackMoves) {
    const hero = state.players.get(id);
    if (!hero || hero.dead) {
      world.attackMoves.delete(id);
      continue;
    }
    // Já tem alvo válido: o combate cuida de perseguir e bater.
    if (hero.targetId) continue;
    if (isIncapacitated(hero, state.time)) continue;
    const target = attackMoveTarget(world, hero);
    if (target) {
      hero.targetId = target.id;
      world.paths.delete(id);
      move.needsPath = true;
      continue;
    }
    if (move.needsPath) {
      move.needsPath = false;
      world.paths.set(id, findPath(world.grid, hero, move));
    } else if (!world.paths.has(id)) {
      // O caminho acabou: chegou ao destino (ou o mais perto que dava).
      world.attackMoves.delete(id);
    }
  }
}
