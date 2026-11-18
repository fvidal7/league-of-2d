// Ouro, XP e subida de nível.

import { GOLD, XP, distance, type Vec2 } from "@moba/shared";
import type { Hero, Minion } from "@moba/shared/schema";
import type { World } from "../world";
import { applyHeroStats } from "./heroStats";

export function giveGold(world: World, hero: Hero, amount: number, at: Vec2): void {
  hero.gold += amount;
  world.events.push({ type: "reward", payload: { heroId: hero.id, gold: amount, x: at.x, y: at.y } });
}

/** Soma XP e sobe de nível a cada XP.perLevel, até o nível máximo. Com `world`, avisa os clientes. */
export function grantXp(hero: Hero, amount: number, world?: World): void {
  if (hero.level >= XP.maxLevel || amount <= 0) return;
  hero.xp += amount;
  while (hero.xp >= XP.perLevel && hero.level < XP.maxLevel) {
    hero.xp -= XP.perLevel;
    levelUp(hero);
    world?.events.push({ type: "levelUp", payload: { heroId: hero.id, level: hero.level } });
  }
  if (hero.level >= XP.maxLevel) hero.xp = 0;
}

/** Sobe um nível: o HP máximo cresce e o HP atual ganha a mesma diferença. */
export function levelUp(hero: Hero): void {
  const oldMax = hero.maxHp;
  hero.level += 1;
  applyHeroStats(hero, false);
  if (!hero.dead) hero.hp = Math.min(hero.maxHp, hero.hp + (hero.maxHp - oldMax));
}

/** Minion morreu: ouro para quem deu o último golpe e XP dividido entre os inimigos por perto. */
export function rewardMinionKill(world: World, minion: Minion, sourceId: string): void {
  const { state } = world;
  const killer = state.players.get(sourceId);
  if (killer && killer.team !== minion.team) giveGold(world, killer, GOLD.minionLastHit, minion);

  const xp = minion.kind === "ranged" ? XP.minionRanged : XP.minionMelee;
  const receivers: Hero[] = [];
  state.players.forEach((hero) => {
    if (!hero.dead && hero.team !== minion.team && distance(hero, minion) <= XP.shareRadius) receivers.push(hero);
  });
  for (const hero of receivers) grantXp(hero, Math.round(xp / receivers.length), world);
}

export function heroKillXp(victimLevel: number): number {
  return XP.heroKillBase + XP.heroKillPerVictimLevel * victimLevel;
}
