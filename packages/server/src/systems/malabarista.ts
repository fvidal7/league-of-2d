// Malabarista: passiva Ricochete, a volta da Faca bumerangue e as facas extras do Leque de lâminas.
// O lançamento das habilidades fica em skills.ts; aqui, o que acontece com as facas.

import { SKILLS, critChance, critMultiplier, distanceToSegment, type Vec2 } from "@moba/shared";
import type { Hero, Projectile, Unit } from "@moba/shared/schema";
import { heroRuntime, isHero, isMonster, isTower, skillTargets, type HitInfo, type ProjectileRuntime, type World } from "../world";
import { applyDamage } from "./damage";
import { damageMultiplier, heroDamage } from "./heroStats";
import { spawnProjectile } from "./projectiles";
import { skillHit } from "./skills";

/**
 * Inimigos perto de `around` (até `radius` + corpo) para as facas pularem: sem `exclude`, sem herói
 * escondido e do mesmo "lado" do alvo (de monstro neutro só para monstro; de minion, herói ou
 * estrutura nunca para monstro, para não puxar um acampamento na lane). Heróis primeiro, depois os
 * mais perto.
 */
export function knifeTargets(world: World, team: string, around: Unit, radius: number, exclude: ReadonlySet<string>): Unit[] {
  const { state } = world;
  const fromMonster = isMonster(state, around);
  const out: { unit: Unit; d: number; hero: boolean }[] = [];
  for (const { unit, radius: r } of skillTargets(state, team)) {
    if (exclude.has(unit.id) || unit.id === around.id) continue;
    if (isMonster(state, unit) !== fromMonster) continue;
    const hero = isHero(state, unit);
    if (hero && unit.hidden) continue;
    const d = Math.hypot(unit.x - around.x, unit.y - around.y);
    if (d <= radius + r) out.push({ unit, d, hero });
  }
  out.sort((a, b) => (a.hero === b.hero ? a.d - b.d : a.hero ? -1 : 1));
  return out.map((o) => o.unit);
}

/** Uma faca que pula de `from` (a unidade atingida) para o inimigo mais perto dela, se houver. */
export function ricochet(world: World, sourceId: string, from: Unit, damage: number, hit: HitInfo): void {
  const hero = world.state.players.get(sourceId);
  if (!hero || damage <= 0 || isTower(world.state, from)) return;
  const next = knifeTargets(world, hero.team, from, SKILLS.ricocheteRadius, new Set())[0];
  if (!next) return;
  spawnProjectile(world, hero, next, damage, SKILLS.facaSpeed, "faca", { ...hit, ricochet: true, tag: "passiva" }, from);
}

/**
 * Depois de cada auto-ataque do Malabarista (`projectileId` = a faca dele): conta para a passiva
 * (todo crítico e todo `ricocheteEvery`-ésimo golpe em unidade, não em estrutura, ricocheteiam ao
 * chegar) e, com o Leque ligado, solta as facas extras.
 */
export function onMalabaristaAttack(world: World, hero: Hero, target: Unit, damage: number, hit: HitInfo, projectileId: string | undefined): void {
  const { state } = world;
  const rt = heroRuntime(world, hero.id);
  if (!isTower(state, target)) {
    rt.ricocheteCount += 1;
    const bounce = !!hit.crit || rt.ricocheteCount % SKILLS.ricocheteEvery === 0;
    // Facas girando em volta dele no cliente: quantos golpes faltam para o próximo pulo.
    hero.passiveStacks = rt.ricocheteCount % SKILLS.ricocheteEvery;
    const proj = projectileId ? world.projectiles.get(projectileId) : undefined;
    if (bounce && proj) proj.bounce = damage * SKILLS.ricocheteFraction;
  }
  if (state.time >= rt.lequeUntil) return;
  // Leque de lâminas: facas extras em outros inimigos perto do alvo, cada uma com o crítico dela.
  const base = heroDamage(hero) * damageMultiplier(hero, state.time) * SKILLS.lequeFraction;
  for (const extra of knifeTargets(world, hero.team, target, SKILLS.lequeRadius, new Set()).slice(0, SKILLS.lequeKnives)) {
    const crit = world.random() < critChance(hero);
    spawnProjectile(world, hero, extra, crit ? base * critMultiplier(hero) : base, SKILLS.facaSpeed, "faca", {
      type: "fisico",
      basicAttack: true,
      ricochet: true,
      tag: "R",
      ...(crit ? { crit: true } : {}),
    });
  }
}

/**
 * Faca bumerangue (Q): vai em linha até o ponto e volta até o Malabarista (onde ele estiver agora),
 * ferindo cada inimigo uma vez na ida e uma na volta. Herói acertado nas duas passadas leva a volta
 * como crítico, e ela ricocheteia. Devolve true quando acabou (voltou, ou ele morreu).
 */
export function updateBoomerang(world: World, p: Projectile, rt: ProjectileRuntime, dt: number): boolean {
  const { state } = world;
  const boomerang = rt.boomerang;
  const hero = state.players.get(rt.sourceId);
  if (!boomerang || !rt.hitIds || !hero || hero.dead) return true;
  if (boomerang.returning) {
    p.targetX = hero.x;
    p.targetY = hero.y;
  }
  const from: Vec2 = { x: p.x, y: p.y };
  const end: Vec2 = { x: p.targetX, y: p.targetY };
  const dist = Math.hypot(end.x - from.x, end.y - from.y);
  const step = p.speed * dt;
  const arrived = dist <= step;
  const to = arrived ? end : { x: from.x + ((end.x - from.x) / dist) * step, y: from.y + ((end.y - from.y) / dist) * step };
  p.x = to.x;
  p.y = to.y;

  const hits: Unit[] = [];
  for (const { unit, radius } of skillTargets(state, p.ownerTeam)) {
    if (rt.hitIds.has(unit.id) || distanceToSegment(unit, from, to) > radius + SKILLS.bumerangueWidth) continue;
    rt.hitIds.add(unit.id);
    hits.push(unit);
  }
  for (const unit of hits) {
    const hero2 = isHero(state, unit);
    if (!boomerang.returning) {
      if (hero2) boomerang.outHeroIds.add(unit.id);
      applyDamage(world, unit, rt.damage, rt.sourceId, skillHit(world, rt.sourceId));
      continue;
    }
    if (hero2 && boomerang.outHeroIds.has(unit.id)) {
      // Pegou na ida e na volta: a volta é crítica e ricocheteia.
      const damage = rt.damage * critMultiplier(hero);
      const at = { x: unit.x, y: unit.y };
      applyDamage(world, unit, damage, rt.sourceId, { ...skillHit(world, rt.sourceId), crit: true });
      world.events.push({ type: "skill", payload: { kind: "bumerangue", heroId: rt.sourceId, x: at.x, y: at.y, radius: 0 } });
      ricochet(world, rt.sourceId, unit, damage * SKILLS.ricocheteFraction, { type: skillHit(world, rt.sourceId).type });
    } else {
      applyDamage(world, unit, rt.damage, rt.sourceId, skillHit(world, rt.sourceId));
    }
  }

  if (!arrived) return false;
  if (boomerang.returning) return true;
  // Chegou na ponta: volta, e cada inimigo pode levar a faca de novo.
  boomerang.returning = true;
  rt.hitIds = new Set();
  return false;
}
