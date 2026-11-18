import { HEROES, levelMultiplier, type HeroType } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";

export function heroStats(hero: Hero) {
  return HEROES[hero.heroType as HeroType] ?? HEROES.cavaleiro;
}

/** Aplica HP/mana máximos do tipo e nível, opcionalmente enchendo os dois. */
export function applyHeroStats(hero: Hero, refill: boolean): void {
  const stats = heroStats(hero);
  hero.maxHp = Math.round(stats.hp * levelMultiplier(hero.level));
  hero.maxMana = stats.mana;
  if (refill) {
    hero.hp = hero.maxHp;
    hero.mana = hero.maxMana;
  }
}

export function heroDamage(hero: Hero): number {
  return heroStats(hero).damage * levelMultiplier(hero.level);
}
