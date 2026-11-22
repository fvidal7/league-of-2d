// Coruja: a marca do Rasante e onde ela pousa quando voa (Voo e Mergulho, por cima de paredes e água).
// O lançamento das habilidades fica em skills.ts; a passiva Olhos da noite, em vision.ts.

import { HERO_RADIUS, SKILLS, healShieldMultiplier, skillMultiplier, type Vec2 } from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { heroRuntime, type HitInfo, type World } from "../world";
import { applyDamage, healHero } from "./damage";
import { damageMultiplier } from "./heroStats";
import { fits } from "./movement";

/** Folga do pouso contra paredes (a mesma dos deslocamentos). */
const LANDING_CLEARANCE = HERO_RADIUS - 6;
const LANDING_STEP = 4;

/**
 * Onde a Coruja pousa voando de `from` até `to`: o próprio `to` se o chão ali é livre; senão o ponto
 * livre mais perto dele voltando pela linha do voo (no pior caso, onde ela estava).
 */
export function landingSpot(world: World, from: Vec2, to: Vec2): Vec2 {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  for (let d = dist; d > 0; d -= LANDING_STEP) {
    const k = d / dist;
    const p = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
    if (fits(world.grid, p.x, p.y, LANDING_CLEARANCE)) return p;
  }
  return { x: from.x, y: from.y };
}

/** Rasante acertou: `unit` fica marcada (uma marca por Coruja; a nova troca a anterior). */
export function markUnit(world: World, hero: Hero, unit: Unit): void {
  if (unit.dead) return;
  const rt = heroRuntime(world, hero.id);
  rt.markId = unit.id;
  rt.markUntil = world.state.time + SKILLS.rasanteMarkSeconds * 1000;
  world.events.push({
    type: "skill",
    payload: { kind: "marcaCoruja", heroId: hero.id, x: unit.x, y: unit.y, radius: 0, targetId: unit.id },
  });
}

/**
 * Depois de um golpe: auto-ataque ou habilidade da Coruja na unidade marcada gasta a marca (dano a
 * mais e cura nela). O dano a mais não é auto-ataque nem habilidade, então não gasta nada de novo.
 */
export function onCorujaHit(world: World, target: Unit, sourceId: string, hit: HitInfo): void {
  if (!hit.basicAttack && !hit.skill) return;
  const hero = world.state.players.get(sourceId);
  if (!hero || hero.heroType !== "coruja" || hero.dead) return;
  const rt = heroRuntime(world, hero.id);
  const now = world.state.time;
  if (rt.markId !== target.id || now >= rt.markUntil) return;
  rt.markUntil = 0;
  world.events.push({
    type: "skill",
    payload: { kind: "marcaGasta", heroId: hero.id, x: target.x, y: target.y, radius: 0, targetId: target.id },
  });
  const scale = skillMultiplier(hero);
  if (!target.dead) applyDamage(world, target, SKILLS.rasanteMarkDamage * scale * damageMultiplier(hero, now), hero.id, { type: "fisico" });
  healHero(world, hero, SKILLS.rasanteMarkHeal * scale * healShieldMultiplier(hero), hero.id);
}
