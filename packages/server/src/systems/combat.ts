// Auto-ataque dos heróis: perseguir o alvo, atacar no ritmo certo e aplicar dano.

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
import { Projectile, type Hero, type Unit } from "@moba/shared/schema";
import { findUnit, heroRuntime, isHero, nextId, type World } from "../world";
import { killHero } from "./heroLifecycle";

/** Pode mirar nessa unidade? (existe, está viva e é inimiga) */
export function isValidTarget(attacker: Unit, target: Unit | undefined): target is Unit {
  return !!target && !target.dead && target.team !== attacker.team && target.id !== attacker.id;
}

/** Aplica dano numa unidade e resolve a morte. Ignora alvos já mortos. */
export function applyDamage(world: World, target: Unit, amount: number, sourceId: string): void {
  if (target.dead || amount <= 0) return;
  const dealt = Math.min(target.hp, Math.round(amount));
  target.hp -= dealt;
  world.events.push({ type: "hit", payload: { targetId: target.id, sourceId, amount: dealt } });
  if (target.hp > 0) return;
  if (isHero(world.state, target)) killHero(world, target, sourceId);
  // Minions e torres entram nos próximos marcos.
}

export function heroDamage(hero: Hero): number {
  const stats = HEROES[hero.heroType as HeroType] ?? HEROES.cavaleiro;
  return stats.damage * levelMultiplier(hero.level);
}

function spawnProjectile(world: World, source: Unit, target: Unit, damage: number, speed: number): void {
  const p = new Projectile();
  p.id = nextId(world, "p");
  p.kind = "ranged";
  p.x = source.x;
  p.y = source.y;
  p.targetId = target.id;
  p.ownerTeam = source.team;
  p.speed = speed;
  world.state.projectiles.set(p.id, p);
  world.projectiles.set(p.id, { damage, sourceId: source.id });
}

/** Um golpe: corpo a corpo aplica na hora; à distância solta um projétil teleguiado. */
export function performAttack(world: World, attacker: Unit, target: Unit, damage: number, range: number): void {
  if (range >= RANGED_THRESHOLD) spawnProjectile(world, attacker, target, damage, PROJECTILE_SPEED.hero);
  else applyDamage(world, target, damage, attacker.id);
}

/** Heróis com alvo: persegue até entrar no alcance, para e ataca no ritmo da velocidade de ataque. */
export function updateHeroCombat(world: World): void {
  const { state } = world;
  state.players.forEach((hero) => {
    if (hero.dead || !hero.targetId) return;
    const target = findUnit(state, hero.targetId);
    if (!isValidTarget(hero, target)) {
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
