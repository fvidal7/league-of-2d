// Ouro, XP e subida de nível.

import { GOLD, XP, distance, xpToNextLevel, type Vec2 } from "@moba/shared";
import type { Hero, Minion } from "@moba/shared/schema";
import type { World } from "../world";
import { refreshHeroStats } from "./heroStats";
import { recordLastHit } from "./matchStats";

export function giveGold(world: World, hero: Hero, amount: number, at: Vec2): void {
  hero.gold += amount;
  world.events.push({ type: "reward", payload: { heroId: hero.id, gold: amount, x: at.x, y: at.y } });
}

/** Soma XP e sobe de nível quando completa xpToNextLevel, até o nível máximo. Com `world`, avisa os clientes. */
export function grantXp(hero: Hero, amount: number, world?: World): void {
  if (hero.level >= XP.maxLevel || amount <= 0) return;
  hero.xp += amount;
  while (hero.level < XP.maxLevel && hero.xp >= xpToNextLevel(hero.level)) {
    hero.xp -= xpToNextLevel(hero.level);
    levelUp(hero);
    world?.events.push({ type: "levelUp", payload: { heroId: hero.id, level: hero.level } });
  }
  if (hero.level >= XP.maxLevel) hero.xp = 0;
}

/** Sobe um nível: HP e mana máximos crescem e os atuais ganham a mesma diferença. */
export function levelUp(hero: Hero): void {
  hero.level += 1;
  refreshHeroStats(hero);
}

/**
 * Minion morreu: ouro cheio para quem deu o último golpe, uma fração (GOLD.minionShare) para os outros
 * heróis inimigos vivos por perto e XP dividido entre eles.
 */
export function rewardMinionKill(world: World, minion: Minion, sourceId: string): void {
  const { state } = world;
  const killer = state.players.get(sourceId);
  const isSuper = minion.kind === "super";
  const gold = isSuper ? GOLD.superMinionLastHit : GOLD.minionLastHit;
  const lastHitter = killer && killer.team !== minion.team ? killer : undefined;
  if (lastHitter) {
    giveGold(world, lastHitter, gold, minion);
    recordLastHit(world, lastHitter, "minion");
  }

  const xp = isSuper ? XP.minionSuper : minion.kind === "ranged" ? XP.minionRanged : XP.minionMelee;
  const receivers: Hero[] = [];
  state.players.forEach((hero) => {
    if (!hero.dead && hero.team !== minion.team && distance(hero, minion) <= XP.shareRadius) receivers.push(hero);
  });
  for (const hero of receivers) grantXp(hero, Math.round(xp / receivers.length), world);
  // A parte de quem estava perto entra calada (sem "+4" flutuando para cada minion da onda).
  const share = Math.round(gold * GOLD.minionShare);
  for (const hero of receivers) if (hero !== lastHitter) hero.gold += share;
}

export function heroKillXp(victimLevel: number): number {
  return XP.heroKillBase + XP.heroKillPerVictimLevel * victimLevel;
}
