// Coruja: a marca do Rasante, o Voo guiado (por cima de paredes e água) e onde ela pousa (Voo e Mergulho).
// O lançamento das habilidades fica em skills.ts; a passiva Olhos da noite, em vision.ts.

import { HERO_RADIUS, SKILLS, findPath, healShieldMultiplier, isFlying, skillMultiplier, type Vec2 } from "@moba/shared";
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

/**
 * Caminho do herói até `to`: voando (Coruja), reto por cima de tudo; senão, o A* de sempre.
 * Fora do mapa fica no limite dele.
 */
export function heroPath(world: World, hero: Hero, to: Vec2): Vec2[] {
  if (!isFlying(hero, world.state.time)) return findPath(world.grid, hero, to);
  return [{ x: Math.min(world.grid.widthPx - 1, Math.max(0, to.x)), y: Math.min(world.grid.heightPx - 1, Math.max(0, to.y)) }];
}

/** Voo (W): levanta voo; o jogador continua guiando como andando (caminho e direção seguem valendo). */
export function startFlight(world: World, hero: Hero): void {
  const rt = heroRuntime(world, hero.id);
  hero.flyingUntil = world.state.time + SKILLS.vooSeconds * 1000;
  hero.targetId = "";
  world.attackMoves.delete(hero.id);
  rt.flying = true;
  rt.groundX = hero.x;
  rt.groundY = hero.y;
  // O caminho que já fazia (A*) continua; um destino novo, a partir de agora, vai reto.
}

/** Chão livre mais perto de `at` (anéis de 8 px até `SKILLS.vooLandingSearch`), ou undefined. */
export function nearestGround(world: World, at: Vec2): Vec2 | undefined {
  if (fits(world.grid, at.x, at.y, LANDING_CLEARANCE)) return { x: at.x, y: at.y };
  for (let r = LANDING_STEP * 2; r <= SKILLS.vooLandingSearch; r += LANDING_STEP * 2) {
    const steps = Math.max(8, Math.round((2 * Math.PI * r) / 12));
    let best: Vec2 | undefined;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const p = { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r };
      if (fits(world.grid, p.x, p.y, LANDING_CLEARANCE)) {
        best = p;
        break;
      }
    }
    if (best) return best;
  }
  return undefined;
}

/**
 * A cada tick: guarda o último chão livre de quem está voando e faz pousar quem o voo acabou (em
 * cima de parede ou água, no chão livre mais perto). O caminho que sobrou é refeito pelo chão.
 */
export function updateFlights(world: World): void {
  const { state } = world;
  for (const [id, rt] of world.heroes) {
    if (!rt.flying) continue;
    const hero = state.players.get(id);
    if (!hero || hero.dead) {
      rt.flying = false;
      continue;
    }
    if (isFlying(hero, state.time)) {
      if (fits(world.grid, hero.x, hero.y, LANDING_CLEARANCE)) {
        rt.groundX = hero.x;
        rt.groundY = hero.y;
      }
      continue;
    }
    rt.flying = false;
    hero.flyingUntil = 0;
    const spot = nearestGround(world, hero) ?? { x: rt.groundX, y: rt.groundY };
    if (spot.x !== hero.x || spot.y !== hero.y) {
      hero.x = spot.x;
      hero.y = spot.y;
    }
    const path = world.paths.get(id);
    const goal = path?.[path.length - 1];
    if (goal) {
      const ground = findPath(world.grid, hero, goal);
      if (ground.length > 0) world.paths.set(id, ground);
      else world.paths.delete(id);
    }
    world.events.push({ type: "skill", payload: { kind: "pouso", heroId: id, x: hero.x, y: hero.y, radius: 0 } });
  }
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
  if (!target.dead) applyDamage(world, target, SKILLS.rasanteMarkDamage * scale * damageMultiplier(hero, now), hero.id, { type: "fisico", tag: "Q" });
  healHero(world, hero, SKILLS.rasanteMarkHeal * scale * healShieldMultiplier(hero), hero.id);
}
