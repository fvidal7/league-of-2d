// Assistências e abate roubado. Quem ajudou num abate de herói: causou dano na vítima (o registro do
// resumo da morte, World.damageTaken) ou curou ou deu escudo em quem abateu (World.recentSupport)
// nos últimos ASSIST.windowSeconds. Abate de torre, minion ou monstro vai para o último herói
// inimigo que bateu na vítima nesse tempo.

import { ASSIST, XP, distance } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";
import { giveGold, grantXp, heroKillXp } from "./rewards";

/** Curou ou deu escudo num aliado (ele mesmo não conta). Chamado pela estatística de cura e de escudo. */
export function recordSupport(world: World, target: Hero, sourceId: string): void {
  if (sourceId === target.id) return;
  let bySource = world.recentSupport.get(target.id);
  if (!bySource) {
    bySource = new Map();
    world.recentSupport.set(target.id, bySource);
  }
  bySource.set(sourceId, world.state.time);
}

/** Heróis inimigos da vítima que bateram nela dentro da janela, do golpe mais novo para o mais antigo. */
function recentAttackers(world: World, victim: Hero): Hero[] {
  const { state } = world;
  const since = state.time - ASSIST.windowSeconds * 1000;
  const seen = new Set<string>();
  const out: Hero[] = [];
  const log = world.damageTaken.get(victim.id) ?? [];
  for (let i = log.length - 1; i >= 0; i--) {
    const taken = log[i]!;
    if (taken.at < since) break;
    if (taken.entry.source !== "hero" || seen.has(taken.entry.id)) continue;
    seen.add(taken.entry.id);
    const hero = state.players.get(taken.entry.id);
    if (hero && hero.team !== victim.team) out.push(hero);
  }
  return out;
}

/**
 * Quem leva o abate: o próprio `killerId` se for um herói inimigo; senão (torre, minion, monstro),
 * o último herói inimigo que bateu na vítima dentro da janela, se houver.
 */
export function resolveKiller(world: World, victim: Hero, killerId: string): string {
  const killer = world.state.players.get(killerId);
  if (killer) return killerId;
  return recentAttackers(world, victim)[0]?.id ?? killerId;
}

/** Quem ganha assistência no abate de `victim` por `killer` (em ordem de quem bateu por último). */
export function assistIds(world: World, victim: Hero, killer: Hero): string[] {
  const { state } = world;
  const since = state.time - ASSIST.windowSeconds * 1000;
  const ids = recentAttackers(world, victim)
    .filter((h) => h.team === killer.team && h.id !== killer.id)
    .map((h) => h.id);
  for (const [sourceId, at] of world.recentSupport.get(killer.id) ?? []) {
    if (at < since || ids.includes(sourceId)) continue;
    const helper = state.players.get(sourceId);
    if (helper && helper.team === killer.team && helper.id !== killer.id) ids.push(sourceId);
  }
  return ids;
}

/** Ouro de cada assistente quando `count` dividem o abate (0 sem assistentes). */
export function assistShare(count: number): number {
  return count > 0 ? Math.round(ASSIST.goldPool / count) : 0;
}

/**
 * Paga os assistentes: dividem ASSIST.goldPool e cada um vivo, a até XP.shareRadius da vítima, ganha
 * ASSIST.xpFraction do XP do abate.
 */
export function rewardAssists(world: World, victim: Hero, ids: readonly string[]): void {
  const gold = assistShare(ids.length);
  const xp = Math.round(heroKillXp(victim.level) * ASSIST.xpFraction);
  for (const id of ids) {
    const hero = world.state.players.get(id);
    if (!hero) continue;
    hero.assists = Math.min(65535, hero.assists + 1);
    giveGold(world, hero, gold, victim);
    if (!hero.dead && distance(hero, victim) <= XP.shareRadius) grantXp(hero, xp, world);
  }
}
