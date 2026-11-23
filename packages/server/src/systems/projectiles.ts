// Projéteis teleguiados: seguem o alvo e aplicam o dano ao chegar.

import { SKILLS, type Vec2 } from "@moba/shared";
import { Projectile, type Unit } from "@moba/shared/schema";
import { findUnit, isHero, nextId, type HitInfo, type ProjectileRuntime, type World } from "../world";
import { applyDamage } from "./damage";
import { healAlongJet, sweepTidalWave } from "./guardia";
import { ricochet, updateBoomerang } from "./malabarista";
import { renewPoison } from "./poison";
import { explodeFireball, hitAlongSegment, hitFirstEnemy, hitFirstHero, pierceUnits, pullToHero, spitPoison } from "./skills";

/**
 * "basicArrow" é o ataque básico do Arqueiro; "arrow" é a Flecha perfurante (Q); "cacador", a R dele.
 * "shuriken" é a Q do Ninja; "chamado", a W da Princesa. "cuspe" é o ataque básico do Envenenador
 * (renova o veneno: passiva Toxina); "cuspeVenenoso", a Q dele (para no 2º herói ou no 3º minion).
 * "faca" é o ataque básico do Malabarista (e as facas que pulam); "bumerangue", a Q dele.
 */
export type ProjectileKind =
  | "tower"
  | "ranged"
  | "basicArrow"
  | "fireball"
  | "arrow"
  | "cacador"
  | "shuriken"
  | "chamado"
  | "cuspe"
  | "cuspeVenenoso"
  | "faca"
  | "bumerangue"
  | "jato"
  | "maremoto";

export function spawnProjectile(
  world: World,
  source: Unit,
  target: Unit,
  damage: number,
  speed: number,
  kind: ProjectileKind,
  hit: HitInfo,
  /** De onde sai (padrão: de quem atirou); a faca que ricocheteia sai de quem ela acertou. */
  from: Vec2 = source,
): string {
  const p = new Projectile();
  p.id = nextId(world, "p");
  p.kind = kind;
  p.x = from.x;
  p.y = from.y;
  p.targetId = target.id;
  p.ownerTeam = source.team;
  p.speed = speed;
  world.state.projectiles.set(p.id, p);
  world.projectiles.set(p.id, { damage, sourceId: source.id, hit });
  return p.id;
}

export function updateProjectiles(world: World, dt: number): void {
  const { state } = world;
  const previousSlot = world.castSlot;
  for (const [id, p] of state.projectiles) {
    const rt = world.projectiles.get(id);
    // Projétil de habilidade: os golpes dele vão para o resumo da morte com ela.
    world.castSlot = rt?.slot;
    if (rt && !p.targetId) {
      if (updateSkillshot(world, p, rt, dt)) removeProjectile(world, id);
      continue;
    }
    const target = findUnit(state, p.targetId);
    if (!rt || !target || target.dead) {
      removeProjectile(world, id);
      continue;
    }
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;
    if (dist <= step) {
      applyDamage(world, target, rt.damage, rt.sourceId, rt.hit ?? { type: "fisico" });
      if (p.kind === "cuspe") {
        const poisoned = state.players.get(target.id) ?? state.minions.get(target.id);
        if (poisoned) renewPoison(world, poisoned, SKILLS.toxinaRenewSeconds);
      }
      // Ricochete do Malabarista: a faca pula para o inimigo mais perto (sem crítico de novo).
      if (rt.bounce) ricochet(world, rt.sourceId, target, rt.bounce, { type: rt.hit?.type ?? "fisico", basicAttack: true });
      removeProjectile(world, id);
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
  }
  world.castSlot = previousSlot;
}

/**
 * Skillshot: anda em linha reta até (targetX, targetY). A flecha fere quem atravessa no caminho;
 * a Flecha do caçador para no primeiro herói; a shuriken, no primeiro inimigo; a bola de fogo explode ao chegar. Devolve true quando acabou.
 */
function updateSkillshot(world: World, p: Projectile, rt: ProjectileRuntime, dt: number): boolean {
  if (p.kind === "bumerangue") return updateBoomerang(world, p, rt, dt);
  const from = { x: p.x, y: p.y };
  const end = { x: p.targetX, y: p.targetY };
  const dx = end.x - from.x;
  const dy = end.y - from.y;
  const dist = Math.hypot(dx, dy);
  const step = p.speed * dt;
  const arrived = dist <= step;
  const to = arrived ? end : { x: from.x + (dx / dist) * step, y: from.y + (dy / dist) * step };
  p.x = to.x;
  p.y = to.y;

  if (p.kind === "arrow" && rt.hitIds) {
    hitAlongSegment(world, rt.sourceId, p.ownerTeam, from, to, SKILLS.arrowWidth, rt.damage, rt.hitIds);
  }
  if (p.kind === "chamado" && rt.hitIds) {
    // Atravessa todos; no fim, a Princesa vai até o último herói inimigo que a luz acertou.
    for (const unit of hitAlongSegment(world, rt.sourceId, p.ownerTeam, from, to, SKILLS.chamadoWidth, rt.damage, rt.hitIds)) {
      if (isHero(world.state, unit)) rt.lastHeroId = unit.id;
    }
    if (arrived && rt.lastHeroId) pullToHero(world, rt.sourceId, rt.lastHeroId);
  }
  if (p.kind === "cacador" && hitFirstHero(world, rt.sourceId, p.ownerTeam, from, to, SKILLS.cacadorWidth, rt.damage)) {
    return true;
  }
  if (p.kind === "shuriken" && hitFirstEnemy(world, rt.sourceId, p.ownerTeam, from, to, SKILLS.shurikenWidth, rt.damage)) {
    return true;
  }
  if (p.kind === "cuspeVenenoso" && rt.hitIds) {
    // Atravessa envenenando cada um; para no último herói ou no último minion permitido.
    const limits = { maxHeroes: SKILLS.cuspeMaxHeroes, maxMinions: SKILLS.cuspeMaxMinions };
    const stopped = pierceUnits(world, rt.sourceId, p.ownerTeam, from, to, SKILLS.cuspeWidth, rt.damage, rt.hitIds, limits, (unit) =>
      spitPoison(world, rt.sourceId, unit, rt.poisonDps ?? 0),
    );
    if (stopped) return true;
  }
  if (p.kind === "jato" && rt.hitIds) {
    // Atravessa tudo: fere os inimigos e cura os heróis aliados do caminho.
    hitAlongSegment(world, rt.sourceId, p.ownerTeam, from, to, SKILLS.jatoWidth, rt.damage, rt.hitIds);
    healAlongJet(world, rt, p.ownerTeam, from, to);
  }
  if (p.kind === "maremoto") sweepTidalWave(world, rt, p.ownerTeam, from, to, end);
  if (arrived && p.kind === "fireball") explodeFireball(world, rt.sourceId, p.ownerTeam, end, rt.damage);
  return arrived;
}

function removeProjectile(world: World, id: string): void {
  world.state.projectiles.delete(id);
  world.projectiles.delete(id);
}
