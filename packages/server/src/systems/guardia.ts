// Guardiã das marés: a cura do Jato d'água, a Bolha (escudo que estoura empurrando) e o Maremoto (onda
// que arrasta os inimigos). O lançamento fica em skills.ts; a passiva Ressaca (bater em parede, água ou
// torre atordoa), nos deslocamentos com `slam` (displacement.ts).

import { HERO_RADIUS, SKILLS, direction, distanceToSegment, type Vec2 } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { skillTargets, type ProjectileRuntime, type World } from "../world";
import { applyDamage, healHero } from "./damage";
import { displace } from "./displacement";
import { skillHit } from "./skills";
import { shield } from "./status";

/** Bolha: herói aliado vivo (ela inclusa) mais perto do ponto mirado, a até `SKILLS.bolhaCastRange` dela. */
export function bubbleTarget(world: World, hero: Hero, aim: Vec2): Hero {
  let best = hero;
  let bestDist = Math.hypot(hero.x - aim.x, hero.y - aim.y);
  world.state.players.forEach((h) => {
    if (h.dead || h.team !== hero.team || h === hero) return;
    if (Math.hypot(h.x - hero.x, h.y - hero.y) > SKILLS.bolhaCastRange + HERO_RADIUS) return;
    const d = Math.hypot(h.x - aim.x, h.y - aim.y);
    if (d < bestDist) {
      bestDist = d;
      best = h;
    }
  });
  return best;
}

/** Bolha no aliado: o escudo e, quando ele acabar, o estouro. Uma bolha por herói (a nova troca a anterior). */
export function startBubble(world: World, hero: Hero, ally: Hero, amount: number): void {
  shield(world, ally, amount, SKILLS.bolhaSeconds, hero.id);
  world.bubbles.set(ally.id, { sourceId: hero.id, team: hero.team, until: world.state.time + SKILLS.bolhaSeconds * 1000 });
  world.events.push({ type: "skill", payload: { kind: "bolha", heroId: hero.id, x: ally.x, y: ally.y, radius: 0, targetId: ally.id } });
}

/**
 * A cada tick: a bolha cujo escudo quebrou ou acabou estoura e empurra os inimigos em volta do
 * aliado (heróis e minions; monstros neutros não saem do lugar). Aliado morto: some sem empurrar.
 */
export function updateBubbles(world: World): void {
  const { state } = world;
  if (world.bubbles.size === 0) return;
  for (const [allyId, b] of world.bubbles) {
    const ally = state.players.get(allyId);
    if (!ally || ally.dead) {
      world.bubbles.delete(allyId);
      const at = ally ?? { x: 0, y: 0 };
      world.events.push({ type: "skill", payload: { kind: "bolhaEstoura", heroId: b.sourceId, x: at.x, y: at.y, radius: 0, targetId: allyId } });
      continue;
    }
    const broken = ally.shieldHp <= 0 || state.time >= ally.shieldUntil;
    if (!broken && state.time < b.until) continue;
    world.bubbles.delete(allyId);
    for (const { unit, radius } of skillTargets(state, b.team)) {
      if (Math.hypot(unit.x - ally.x, unit.y - ally.y) > SKILLS.bolhaPushRadius + radius) continue;
      const pushed = state.players.get(unit.id) ?? state.minions.get(unit.id);
      if (!pushed) continue;
      const dir = direction(ally, pushed) ?? { x: b.team === "blue" ? 1 : -1, y: 0 };
      const end = { x: pushed.x + dir.x * SKILLS.bolhaPushDistance, y: pushed.y + dir.y * SKILLS.bolhaPushDistance };
      displace(world, pushed, end, SKILLS.bolhaPushSpeed, { sourceId: b.sourceId, slam: true });
    }
    world.events.push({
      type: "skill",
      payload: { kind: "bolhaEstoura", heroId: b.sourceId, x: ally.x, y: ally.y, radius: SKILLS.bolhaPushRadius, targetId: allyId },
    });
  }
}

/** Jato d'água: cura os heróis aliados (não quem lançou) que o feixe atravessou neste trecho. */
export function healAlongJet(world: World, rt: ProjectileRuntime, team: string, from: Vec2, to: Vec2): void {
  if (!rt.heal || !rt.healedIds) return;
  for (const ally of world.state.players.values()) {
    if (ally.dead || ally.team !== team || rt.healedIds.has(ally.id)) continue;
    if (distanceToSegment(ally, from, to) > HERO_RADIUS + SKILLS.jatoWidth) continue;
    rt.healedIds.add(ally.id);
    healHero(world, ally, rt.heal, rt.sourceId);
  }
}

/**
 * Maremoto: quem a onda pega neste trecho leva o dano e vai junto com ela até o fim (`end`), batendo
 * em parede, água ou torre pelo caminho (Ressaca). No fim fica lento.
 */
export function sweepTidalWave(world: World, rt: ProjectileRuntime, team: string, from: Vec2, to: Vec2, end: Vec2): void {
  if (!rt.hitIds) return;
  const { state } = world;
  const dir = direction(from, end) ?? direction(from, to);
  for (const { unit, radius } of skillTargets(state, team)) {
    if (rt.hitIds.has(unit.id) || distanceToSegment(unit, from, to) > radius + SKILLS.maremotoWidth) continue;
    rt.hitIds.add(unit.id);
    applyDamage(world, unit, rt.damage, rt.sourceId, skillHit(world, rt.sourceId));
    const carried = state.players.get(unit.id) ?? state.minions.get(unit.id);
    if (!carried || carried.dead || !dir) continue;
    // Vai até a linha do fim da onda (quem estava um pouco à frente dela não passa do fim).
    const left = Math.max(0, (end.x - carried.x) * dir.x + (end.y - carried.y) * dir.y);
    const stop = { x: carried.x + dir.x * left, y: carried.y + dir.y * left };
    displace(world, carried, stop, SKILLS.maremotoSpeed, { sourceId: rt.sourceId, slam: true, slowSeconds: SKILLS.maremotoSlowSeconds });
  }
}
