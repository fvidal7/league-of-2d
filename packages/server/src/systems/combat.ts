// Auto-ataque dos heróis: perseguir o alvo, atacar no ritmo certo e soltar o golpe.

import {
  CHASE_REPATH_MS,
  HEROES,
  PROJECTILE_SPEED,
  RANGED_THRESHOLD,
  distance,
  findPath,
  levelMultiplier,
  type HeroType,
} from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { findUnit, heroRuntime, type World } from "../world";
import { applyDamage, isValidTarget } from "./damage";
import { spawnProjectile } from "./projectiles";

export function heroDamage(hero: Hero): number {
  const stats = HEROES[hero.heroType as HeroType] ?? HEROES.cavaleiro;
  return stats.damage * levelMultiplier(hero.level);
}

/** Um golpe: corpo a corpo aplica na hora; à distância solta um projétil teleguiado. */
export function performAttack(world: World, attacker: Unit, target: Unit, damage: number, range: number): void {
  if (range >= RANGED_THRESHOLD) spawnProjectile(world, attacker, target, damage, PROJECTILE_SPEED.hero, "ranged");
  else applyDamage(world, target, damage, attacker.id);
}

/** Heróis com alvo: persegue até entrar no alcance, para e ataca no ritmo da velocidade de ataque. */
export function updateHeroCombat(world: World): void {
  const { state } = world;
  state.players.forEach((hero) => {
    if (hero.dead || !hero.targetId) return;
    const target = findUnit(state, hero.targetId);
    if (!isValidTarget(state, hero, target)) {
      hero.targetId = "";
      return;
    }
    const stats = HEROES[hero.heroType as HeroType] ?? HEROES.cavaleiro;
    const rt = heroRuntime(world, hero.id);

    if (distance(hero, target) <= stats.range) {
      world.paths.delete(hero.id);
      if (state.time >= rt.nextAttackAt) {
        rt.nextAttackAt = state.time + 1000 / stats.attacksPerSecond;
        performAttack(world, hero, target, heroDamage(hero), stats.range);
      }
      return;
    }

    // Fora de alcance: vai atrás do alvo, recalculando o caminho de tempos em tempos.
    if (state.time >= rt.repathAt || !world.paths.has(hero.id)) {
      rt.repathAt = state.time + CHASE_REPATH_MS;
      world.paths.set(hero.id, findPath(world.grid, hero, target));
    }
  });
}
