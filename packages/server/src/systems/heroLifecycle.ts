// Criação, morte, respawn e regeneração dos heróis.

import { GOLD, HEROES, REGEN, RESPAWN, getSpawnPoint, laneMap, levelMultiplier, type HeroType, type Team } from "@moba/shared";
import { Hero } from "@moba/shared/schema";
import type { World } from "../world";

/** Aplica HP/mana máximos do tipo e nível, opcionalmente enchendo os dois. */
export function applyHeroStats(hero: Hero, refill: boolean): void {
  const stats = HEROES[hero.heroType as HeroType] ?? HEROES.cavaleiro;
  const mult = levelMultiplier(hero.level);
  hero.maxHp = Math.round(stats.hp * mult);
  hero.maxMana = stats.mana;
  if (refill) {
    hero.hp = hero.maxHp;
    hero.mana = hero.maxMana;
  }
}

export function createHero(id: string, name: string, team: Team, heroType: HeroType, x: number, y: number): Hero {
  const hero = new Hero();
  hero.id = id;
  hero.name = name;
  hero.team = team;
  hero.heroType = heroType;
  hero.x = x;
  hero.y = y;
  applyHeroStats(hero, true);
  return hero;
}

export function respawnSeconds(level: number): number {
  return RESPAWN.baseSeconds + RESPAWN.perLevelSeconds * level;
}

/** Herói morreu: conta o abate, agenda o respawn e cancela o que ele estava fazendo. */
export function killHero(world: World, hero: Hero, killerId: string): void {
  const { state } = world;
  hero.dead = true;
  hero.hp = 0;
  hero.targetId = "";
  hero.deaths += 1;
  hero.respawnAt = state.time + respawnSeconds(hero.level) * 1000;
  world.paths.delete(hero.id);

  if (hero.team === "blue") state.killsRed += 1;
  else state.killsBlue += 1;

  const killer = state.players.get(killerId);
  if (killer && killer.team !== hero.team) {
    killer.kills += 1;
    killer.gold += GOLD.heroKill;
  }
}

/** Revive quem já cumpriu o tempo de respawn, na base do time. */
export function updateRespawn(world: World): void {
  const { state } = world;
  state.players.forEach((hero) => {
    if (!hero.dead || state.time < hero.respawnAt) return;
    const spawn = getSpawnPoint(laneMap, hero.team as Team);
    hero.x = spawn.x;
    hero.y = spawn.y;
    hero.dead = false;
    hero.respawnAt = 0;
    hero.targetId = "";
    applyHeroStats(hero, true);
    world.paths.delete(hero.id);
  });
}

/** Regeneração uma vez por segundo (menos patches do que regenerar um pouquinho a cada tick). */
export function updateRegen(world: World): void {
  const { state } = world;
  if (state.time < world.nextRegenAt) return;
  world.nextRegenAt = state.time + 1000;
  state.players.forEach((hero) => {
    if (hero.dead) return;
    if (hero.hp < hero.maxHp) hero.hp = Math.min(hero.maxHp, hero.hp + REGEN.hpPerSecond);
    if (hero.mana < hero.maxMana) hero.mana = Math.min(hero.maxMana, hero.mana + REGEN.manaPerSecond);
  });
}
