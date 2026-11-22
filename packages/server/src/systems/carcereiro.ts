// Carcereiro: a passiva Grilhões, o Elo de ferro (corrente presa num herói inimigo) e a Sentença.
// O lançamento das habilidades (e o Açoite) fica em skills.ts.

import { HERO_RADIUS, SKILLS, direction, type SkillEffect, type Vec2 } from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { findUnit, isHero, type HitInfo, type World } from "../world";
import { healHero } from "./damage";
import { displace } from "./displacement";
import { root, slow } from "./status";

function skillEvent(world: World, kind: SkillEffect, heroId: string, at: Vec2, targetId?: string, stacks?: number): void {
  world.events.push({
    type: "skill",
    payload: {
      kind,
      heroId,
      x: at.x,
      y: at.y,
      radius: 0,
      ...(targetId ? { targetId } : {}),
      ...(stacks !== undefined ? { stacks } : {}),
    },
  });
}

/**
 * Elo de ferro e Sentença: herói inimigo vivo e à vista mais perto do ponto mirado (até
 * `SKILLS.eloSearchRadius` dele), a até `range` do Carcereiro.
 */
export function jailTarget(world: World, hero: Hero, aim: Vec2, range: number): Hero | undefined {
  let best: Hero | undefined;
  let bestDist = Infinity;
  const { state } = world;
  state.players.forEach((h) => {
    if (h.dead || h.hidden || h.team === hero.team || state.time < h.airborneUntil) return;
    if (Math.hypot(h.x - hero.x, h.y - hero.y) > range + HERO_RADIUS) return;
    const d = Math.hypot(h.x - aim.x, h.y - aim.y);
    if (d <= SKILLS.eloSearchRadius && d < bestDist) {
      bestDist = d;
      best = h;
    }
  });
  return best;
}

/**
 * Grilhões: mais um no herói. No último ele fica preso e não ganha outro por um tempo. Os grilhões
 * somem `SKILLS.grilhoesSeconds` depois do último.
 */
export function addShackle(world: World, source: Hero, target: Hero): void {
  const { state } = world;
  if (target.dead || target.team === source.team) return;
  const now = state.time;
  let rec = world.shackles.get(target.id);
  if (rec && now < rec.immuneUntil) return;
  if (!rec || now >= rec.until) {
    rec = { sourceId: source.id, stacks: 0, until: 0, immuneUntil: 0 };
    world.shackles.set(target.id, rec);
  }
  rec.sourceId = source.id;
  rec.stacks += 1;
  rec.until = now + SKILLS.grilhoesSeconds * 1000;
  if (rec.stacks >= SKILLS.grilhoesStacks) {
    rec.stacks = 0;
    rec.until = 0;
    rec.immuneUntil = now + SKILLS.grilhoesCooldownSeconds * 1000;
    root(world, target, SKILLS.grilhoesRootSeconds);
    skillEvent(world, "grilhaoPreso", source.id, target, target.id);
    return;
  }
  skillEvent(world, "grilhao", source.id, target, target.id, rec.stacks);
}

/** Depois de um golpe: auto-ataque ou habilidade do Carcereiro num herói inimigo põe um grilhão. */
export function onCarcereiroHit(world: World, target: Unit, sourceId: string, hit: HitInfo): void {
  if (!hit.basicAttack && !hit.skill) return;
  const { state } = world;
  if (target.dead || !isHero(state, target)) return;
  const hero = state.players.get(sourceId);
  if (!hero || hero.heroType !== "carcereiro" || hero.dead) return;
  addShackle(world, hero, target);
}

/** Elo de ferro: prende a corrente no herói (um elo por Carcereiro; o novo troca o anterior). */
export function startTether(world: World, hero: Hero, target: Hero): void {
  if (world.tethers.has(hero.id)) skillEvent(world, "eloFim", hero.id, hero);
  world.tethers.set(hero.id, { targetId: target.id, until: world.state.time + SKILLS.eloSeconds * 1000 });
  world.events.push({
    type: "skill",
    payload: { kind: "elo", heroId: hero.id, x: target.x, y: target.y, radius: 0, fromX: hero.x, fromY: hero.y, targetId: target.id },
  });
  addShackle(world, hero, target);
}

/** O herói está preso por um Elo de ferro inimigo (fica à vista, mesmo num arbusto)? */
export function isTethered(world: World, heroId: string): boolean {
  for (const [sourceId, t] of world.tethers) {
    if (t.targetId !== heroId || world.state.time >= t.until) continue;
    const source = world.state.players.get(sourceId);
    if (source && !source.dead) return true;
  }
  return false;
}

/**
 * Multiplicador do dano que `target` leva de `sourceId`: o Carcereiro leva menos do herói preso no
 * Elo dele; o herói sentenciado leva mais de todo o time do Carcereiro (heróis, minions, torres).
 */
export function jailerDamageMultiplier(world: World, target: Unit, sourceId: string): number {
  const { state } = world;
  let mult = 1;
  const tether = world.tethers.get(target.id);
  if (tether && tether.targetId === sourceId && state.time < tether.until) mult *= 1 - SKILLS.eloDamageReduction;
  const sentence = world.sentences.get(target.id);
  if (sentence && state.time < sentence.until && findUnit(state, sourceId)?.team === sentence.team) {
    mult *= 1 + SKILLS.sentencaDamageBonus;
  }
  return mult;
}

/** Sentença: o herói fica marcado (uma por herói; a nova troca a anterior). */
export function sentence(world: World, hero: Hero, target: Hero): void {
  world.sentences.set(target.id, { sourceId: hero.id, team: hero.team, until: world.state.time + SKILLS.sentencaSeconds * 1000 });
  skillEvent(world, "sentenca", hero.id, target, target.id);
}

/** O herói morreu: se estava sentenciado, o Carcereiro se cura e a W dele volta. */
export function onSentencedDeath(world: World, hero: Hero): void {
  const rec = world.sentences.get(hero.id);
  if (!rec) return;
  world.sentences.delete(hero.id);
  const { state } = world;
  if (state.time >= rec.until) return;
  const jailer = state.players.get(rec.sourceId);
  if (!jailer || jailer.dead) return;
  healHero(world, jailer, jailer.maxHp * SKILLS.sentencaHealFraction, jailer.id);
  jailer.wReadyAt = state.time;
  skillEvent(world, "sentencaCumprida", jailer.id, hero, hero.id);
}

/**
 * A cada tick: o Elo de ferro acaba (tempo, morte de um dos dois) ou estica (os dois a mais de
 * `SKILLS.eloBreakRange`): o herói é puxado até o Carcereiro e fica atordoado ao parar. Também limpa
 * sentenças e grilhões vencidos. Acabou o tempo sem esticar: o herói fica lento.
 */
export function updateCarcereiro(world: World): void {
  const { state } = world;
  for (const [sourceId, t] of world.tethers) {
    const hero = state.players.get(sourceId);
    const target = state.players.get(t.targetId);
    if (!hero || hero.dead || !target || target.dead || state.time >= t.until) {
      world.tethers.delete(sourceId);
      if (hero && !hero.dead && target && !target.dead) slow(world, target, SKILLS.eloEndSlowSeconds);
      skillEvent(world, "eloFim", sourceId, hero ?? { x: 0, y: 0 });
      continue;
    }
    // No ar (Mergulho) a corrente espera ela cair.
    if (state.time < target.airborneUntil) continue;
    if (Math.hypot(target.x - hero.x, target.y - hero.y) <= SKILLS.eloBreakRange) continue;
    world.tethers.delete(sourceId);
    const dir = direction(hero, target) ?? { x: 1, y: 0 };
    const end = { x: hero.x + dir.x * SKILLS.eloPullStop, y: hero.y + dir.y * SKILLS.eloPullStop };
    displace(world, target, end, SKILLS.eloPullSpeed, { sourceId, stunSeconds: SKILLS.eloStunSeconds });
    world.events.push({
      type: "skill",
      payload: { kind: "eloPuxao", heroId: sourceId, x: end.x, y: end.y, radius: 0, fromX: target.x, fromY: target.y, targetId: target.id },
    });
  }
  if (world.sentences.size > 0) {
    for (const [id, s] of world.sentences) if (state.time >= s.until) world.sentences.delete(id);
  }
  if (world.shackles.size > 0) {
    for (const [id, s] of world.shackles) if (state.time >= s.until && state.time >= s.immuneUntil) world.shackles.delete(id);
  }
}
