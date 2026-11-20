// Auto-ataque dos heróis: perseguir o alvo, atacar no ritmo certo e soltar o golpe.

import {
  CHASE_REPATH_MS,
  PROJECTILE_SPEED,
  RANGED_THRESHOLD,
  SKILLS,
  findPath,
  heroAttacksPerSecond,
  isIncapacitated,
  rageLevel,
} from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { attackDistance, findUnit, heroRuntime, isTower, type World } from "../world";
import { applyDamage, isValidTarget } from "./damage";
import { revealHero } from "./vision";
import { damageMultiplier, heroDamage, heroStats } from "./heroStats";
import { spawnProjectile, type ProjectileKind } from "./projectiles";

export { heroDamage } from "./heroStats";

/** Projétil do ataque básico de cada herói à distância (só muda o desenho no cliente). */
function basicProjectile(hero: Hero): ProjectileKind {
  if (hero.heroType === "arqueiro") return "basicArrow";
  return hero.heroType === "envenenador" ? "cuspe" : "ranged";
}

/** Dano extra guardado pela Bomba de fumaça do Ninja; é gasto neste ataque. */
function takeEmpowered(world: World, hero: Hero): number {
  const rt = heroRuntime(world, hero.id);
  if (world.state.time >= rt.empoweredUntil) return 0;
  rt.empoweredUntil = 0;
  return rt.empoweredDamage;
}

/** Um golpe: corpo a corpo aplica na hora; à distância solta um projétil teleguiado. */
export function performAttack(
  world: World,
  attacker: Unit,
  target: Unit,
  damage: number,
  range: number,
  projectileSpeed: number = PROJECTILE_SPEED.hero,
  projectileKind: ProjectileKind = "ranged",
): void {
  if (range >= RANGED_THRESHOLD) spawnProjectile(world, attacker, target, damage, projectileSpeed, projectileKind);
  else applyDamage(world, target, damage, attacker.id);
}

/** Heróis com alvo: persegue até entrar no alcance, para e ataca no ritmo da velocidade de ataque. */
export function updateHeroCombat(world: World): void {
  const { state } = world;
  state.players.forEach((hero) => {
    if (hero.dead || !hero.targetId || isIncapacitated(hero, state.time)) return;
    const target = findUnit(state, hero.targetId);
    if (!isValidTarget(state, hero, target)) {
      hero.targetId = "";
      return;
    }
    const stats = heroStats(hero);
    const rt = heroRuntime(world, hero.id);

    if (attackDistance(state, hero, target) <= stats.range) {
      world.paths.delete(hero.id);
      if (state.time >= rt.nextAttackAt) {
        const haste = (state.time < rt.hasteUntil ? SKILLS.passoAttackSpeed : 0) + SKILLS.furiaAttackSpeed * rageLevel(hero);
        rt.nextAttackAt = state.time + 1000 / heroAttacksPerSecond(hero, haste);
        revealHero(world, hero.id);
        performAttack(world, hero, target, heroDamage(hero) * damageMultiplier(hero, state.time, isTower(state, target)) + takeEmpowered(world, hero), stats.range, PROJECTILE_SPEED.hero, basicProjectile(hero));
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
