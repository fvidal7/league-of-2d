// Auto-ataque dos heróis: perseguir o alvo, atacar no ritmo certo e soltar o golpe.

import {
  CHASE_REPATH_MS,
  HERO_ATTACK,
  PROJECTILE_SPEED,
  RANGED_THRESHOLD,
  SKILLS,
  critChance,
  critMultiplier,
  findPath,
  heroAttacksPerSecond,
  isFlying,
  isIncapacitated,
  rageLevel,
  type Vec2,
} from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { attackDistance, findUnit, heroRuntime, isTower, type HitInfo, type World } from "../world";
import { applyDamage, isValidTarget } from "./damage";
import { revealHero } from "./vision";
import { damageMultiplier, heroDamage, heroStats } from "./heroStats";
import { attackPassiveDamage, attackSpeedPassive } from "./itemPassives";
import { onMalabaristaAttack } from "./malabarista";
import { spawnProjectile, type ProjectileKind } from "./projectiles";

export { heroDamage } from "./heroStats";

/** Projétil do ataque básico de cada herói à distância (só muda o desenho no cliente). */
function basicProjectile(hero: Hero): ProjectileKind {
  if (hero.heroType === "arqueiro") return "basicArrow";
  if (hero.heroType === "malabarista") return "faca";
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
  hit: HitInfo = { type: "fisico" },
): string | undefined {
  if (range >= RANGED_THRESHOLD) return spawnProjectile(world, attacker, target, damage, projectileSpeed, projectileKind, hit);
  applyDamage(world, target, damage, attacker.id, hit);
  return undefined;
}

/**
 * Dano de um auto-ataque do herói agora: sorteia o acerto crítico (que multiplica o golpe, sem o
 * bônus da Bomba de fumaça) e gasta esse bônus.
 */
function heroAttackHit(world: World, hero: Hero, target: Unit): { damage: number; hit: HitInfo } {
  const base = heroDamage(hero) * damageMultiplier(hero, world.state.time, isTower(world.state, target));
  const crit = world.random() < critChance(hero);
  const damage = (crit ? base * critMultiplier(hero) : base) + attackPassiveDamage(world, hero, target, base) + takeEmpowered(world, hero);
  return { damage, hit: crit ? { type: "fisico", basicAttack: true, crit: true } : { type: "fisico", basicAttack: true } };
}

/**
 * Ordem de atacar (clique, botão de ataque). Andando pelo joystick/WASD, a direção continua valendo:
 * o ataque sai quando der, sem parar de andar para perseguir (ver `HERO_ATTACK`). Sem direção, o
 * sistema de combate persegue e bate. Devolve false se o alvo não vale.
 */
export function orderAttack(world: World, hero: Hero, targetId: string): boolean {
  const target = findUnit(world.state, targetId);
  if (!isValidTarget(world.state, hero, target)) return false;
  hero.targetId = target.id;
  world.paths.delete(hero.id);
  world.attackMoves.delete(hero.id);
  if (world.steer.has(hero.id)) {
    const rt = heroRuntime(world, hero.id);
    rt.steerAttackUntil = Math.max(world.state.time, rt.nextAttackAt) + HERO_ATTACK.steerAttackGraceMs;
  }
  return true;
}

/**
 * Direção do joystick/WASD. (0, 0) só para de andar (um ataque pedido andando vira ataque normal).
 * Começar a andar cancela caminho, alvo e ataque-movimento; mudar de direção andando mantém o
 * ataque pedido.
 */
export function orderMoveDir(world: World, hero: Hero, dir: Vec2): void {
  if (dir.x === 0 && dir.y === 0) {
    world.steer.delete(hero.id);
    return;
  }
  if (!world.steer.has(hero.id)) hero.targetId = "";
  world.paths.delete(hero.id);
  world.attackMoves.delete(hero.id);
  world.steer.set(hero.id, dir);
}

/** O herói acabou de dar um auto-ataque e ainda não pode andar. */
export function isAttackLocked(world: World, heroId: string): boolean {
  const rt = world.heroes.get(heroId);
  return !!rt && world.state.time < rt.attackLockUntil;
}

/**
 * Heróis com alvo: persegue até entrar no alcance, para e ataca no ritmo da velocidade de ataque.
 * Andando pelo joystick/WASD não persegue: bate uma vez quando o alvo estiver no alcance.
 */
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
    const steering = world.steer.has(hero.id);
    // Voando (Coruja): não ataca; sem direção apertada, voa reto até o alvo e bate depois de pousar.
    if (isFlying(hero, state.time)) {
      if (!steering) world.paths.set(hero.id, [{ x: target.x, y: target.y }]);
      return;
    }
    if (steering && state.time > rt.steerAttackUntil) {
      hero.targetId = "";
      return;
    }

    // Pirueta do Malabarista: o próximo auto-ataque alcança mais longe.
    const range = stats.range + (state.time < rt.piruetaUntil ? SKILLS.piruetaRange : 0);
    if (attackDistance(state, hero, target) <= range) {
      world.paths.delete(hero.id);
      if (state.time >= rt.nextAttackAt) {
        const haste =
          (state.time < rt.hasteUntil ? SKILLS.passoAttackSpeed : 0) +
          (state.time < rt.lequeUntil ? SKILLS.lequeAttackSpeed : 0) +
          SKILLS.furiaAttackSpeed * rageLevel(hero) +
          attackSpeedPassive(world, hero);
        const interval = 1000 / heroAttacksPerSecond(hero, haste);
        rt.nextAttackAt = state.time + interval;
        rt.attackLockUntil = state.time + Math.min(HERO_ATTACK.moveLockMaxMs, interval * HERO_ATTACK.moveLockFraction);
        revealHero(world, hero.id);
        rt.piruetaUntil = 0;
        const { damage, hit } = heroAttackHit(world, hero, target);
        const projectileId = performAttack(world, hero, target, damage, stats.range, PROJECTILE_SPEED.hero, basicProjectile(hero), hit);
        if (hero.heroType === "malabarista") onMalabaristaAttack(world, hero, target, damage, hit, projectileId);
        // Andando: um golpe por pedido (segurar o botão de ataque pede de novo).
        if (steering) hero.targetId = "";
      }
      return;
    }
    if (steering) return;

    // Fora de alcance: vai atrás do alvo, recalculando o caminho de tempos em tempos.
    if (state.time >= rt.repathAt || !world.paths.has(hero.id)) {
      rt.repathAt = state.time + CHASE_REPATH_MS;
      world.paths.set(hero.id, findPath(world.grid, hero, target));
    }
  });
}
