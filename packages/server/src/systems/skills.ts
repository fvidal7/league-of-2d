// Q dos três heróis: Investida (Cavaleiro), Bola de fogo (Maga) e Flecha perfurante (Arqueiro).

import {
  HERO_RADIUS,
  SKILLS,
  direction,
  distanceToSegment,
  hasLineOfSight,
  levelMultiplier,
  qBlockedReason,
  type Vec2,
} from "@moba/shared";
import { Projectile, type Hero } from "@moba/shared/schema";
import { nextId, skillTargets, type World } from "../world";
import { applyDamage } from "./damage";
import { heroStats } from "./heroStats";

/** Folga lateral da investida contra paredes (um pouco menor que o corpo do herói). */
const DASH_CLEARANCE = HERO_RADIUS - 6;
const DASH_STEP = 4;
/** Investida mais curta que isso (encostado em obstáculo) não acontece e não gasta nada. */
const MIN_DASH = 16;

/** Tenta usar a Q mirando em `aim`. Devolve false se não pôde (e nada é gasto). */
export function castQ(world: World, hero: Hero, aim: Vec2): boolean {
  const { state } = world;
  if (state.phase !== "playing" || world.dashes.has(hero.id)) return false;
  if (qBlockedReason(hero, state.time)) return false;

  const stats = heroStats(hero);
  const damage = stats.q.damage * levelMultiplier(hero.level);
  let cast = false;
  switch (hero.heroType) {
    case "cavaleiro":
      cast = startDash(world, hero, aim, damage);
      break;
    case "maga":
      cast = launchFireball(world, hero, aim, damage);
      break;
    case "arqueiro":
      cast = launchArrow(world, hero, aim, damage);
      break;
  }
  if (!cast) return false;
  hero.mana -= stats.q.manaCost;
  hero.qReadyAt = state.time + stats.q.cooldownSeconds * 1000;
  return true;
}

/** Ponto final da investida: até a distância máxima ou até o primeiro obstáculo. */
export function dashEnd(world: World, from: Vec2, dir: Vec2): Vec2 {
  let end = { x: from.x, y: from.y };
  for (let d = DASH_STEP; d <= SKILLS.investidaDistance; d += DASH_STEP) {
    const p = { x: from.x + dir.x * d, y: from.y + dir.y * d };
    if (!hasLineOfSight(world.grid, end, p, DASH_CLEARANCE)) break;
    end = p;
  }
  return end;
}

function startDash(world: World, hero: Hero, aim: Vec2, damage: number): boolean {
  const dir = direction(hero, aim);
  if (!dir) return false;
  const end = dashEnd(world, hero, dir);
  if (Math.hypot(end.x - hero.x, end.y - hero.y) < MIN_DASH) return false; // colado no obstáculo
  // A investida substitui qualquer ordem anterior.
  hero.targetId = "";
  world.paths.delete(hero.id);
  world.dashes.set(hero.id, { end, damage, hitIds: new Set() });
  world.events.push({ type: "skill", payload: { kind: "investida", heroId: hero.id, x: end.x, y: end.y, radius: 0 } });
  return true;
}

function launchFireball(world: World, hero: Hero, aim: Vec2, damage: number): boolean {
  // Mira além do alcance: a bola vai até o alcance máximo na mesma direção.
  const dist = Math.hypot(aim.x - hero.x, aim.y - hero.y);
  const k = dist > SKILLS.fireballCastRange ? SKILLS.fireballCastRange / dist : 1;
  const target = { x: hero.x + (aim.x - hero.x) * k, y: hero.y + (aim.y - hero.y) * k };
  spawnSkillshot(world, hero, "fireball", target, SKILLS.fireballSpeed, damage, false);
  return true;
}

function launchArrow(world: World, hero: Hero, aim: Vec2, damage: number): boolean {
  const dir = direction(hero, aim);
  if (!dir) return false;
  const target = { x: hero.x + dir.x * SKILLS.arrowLength, y: hero.y + dir.y * SKILLS.arrowLength };
  spawnSkillshot(world, hero, "arrow", target, SKILLS.arrowSpeed, damage, true);
  return true;
}

function spawnSkillshot(
  world: World,
  hero: Hero,
  kind: "fireball" | "arrow",
  target: Vec2,
  speed: number,
  damage: number,
  pierce: boolean,
): void {
  const p = new Projectile();
  p.id = nextId(world, "p");
  p.kind = kind;
  p.x = hero.x;
  p.y = hero.y;
  p.targetX = target.x;
  p.targetY = target.y;
  p.ownerTeam = hero.team;
  p.speed = speed;
  world.state.projectiles.set(p.id, p);
  world.projectiles.set(p.id, { damage, sourceId: hero.id, hitIds: pierce ? new Set() : undefined });
}

/** Dano em quem estiver a até `padding` do segmento percorrido, uma vez por unidade. */
export function hitAlongSegment(
  world: World,
  sourceId: string,
  team: string,
  from: Vec2,
  to: Vec2,
  padding: number,
  damage: number,
  hitIds: Set<string>,
): void {
  for (const { unit, radius } of skillTargets(world.state, team)) {
    if (hitIds.has(unit.id)) continue;
    if (distanceToSegment(unit, from, to) <= radius + padding) {
      hitIds.add(unit.id);
      applyDamage(world, unit, damage, sourceId);
    }
  }
}

/** Explosão da bola de fogo: dano em área em volta do ponto. */
export function explodeFireball(world: World, sourceId: string, team: string, at: Vec2, damage: number): void {
  for (const { unit, radius } of skillTargets(world.state, team)) {
    if (Math.hypot(unit.x - at.x, unit.y - at.y) <= SKILLS.fireballRadius + radius) {
      applyDamage(world, unit, damage, sourceId);
    }
  }
  world.events.push({
    type: "skill",
    payload: { kind: "fireball", heroId: sourceId, x: at.x, y: at.y, radius: SKILLS.fireballRadius },
  });
}

/** Avança as investidas em andamento, atropelando os inimigos no caminho. */
export function updateDashes(world: World, dt: number): void {
  const { state } = world;
  for (const [heroId, dash] of world.dashes) {
    const hero = state.players.get(heroId);
    if (!hero || hero.dead || state.phase !== "playing") {
      world.dashes.delete(heroId);
      continue;
    }
    const from = { x: hero.x, y: hero.y };
    const dx = dash.end.x - from.x;
    const dy = dash.end.y - from.y;
    const dist = Math.hypot(dx, dy);
    const step = SKILLS.investidaSpeed * dt;
    const to = dist <= step ? dash.end : { x: from.x + (dx / dist) * step, y: from.y + (dy / dist) * step };
    hero.x = to.x;
    hero.y = to.y;
    hitAlongSegment(world, heroId, hero.team, from, to, HERO_RADIUS + SKILLS.investidaHitPadding, dash.damage, dash.hitIds);
    if (to === dash.end) world.dashes.delete(heroId);
  }
}
