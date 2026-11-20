import { MONSTER, SKILLS, baseStats, heroMaxHp, heroMaxMana, rageLevel } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";

export { heroDamage } from "@moba/shared";

/** Números fixos do tipo do herói (alcance, velocidade base, habilidades). */
export function heroStats(hero: Hero) {
  return baseStats(hero.heroType);
}

/**
 * Multiplicador de dano do momento, para auto-ataque e habilidades: Bênção do Ciclope (contra torre
 * e nexus, `vsStructure`, ela vale mais, para ajudar a empurrar) e Fúria do Berserker.
 */
export function damageMultiplier(hero: Hero, time: number, vsStructure = false): number {
  const rage = 1 + SKILLS.furiaDamage * rageLevel(hero);
  if (time >= hero.epicBuffUntil) return rage;
  return rage * (1 + (vsStructure ? MONSTER.buffStructureDamage : MONSTER.buffDamage));
}

/** Aplica HP/mana máximos do tipo, nível e itens, opcionalmente enchendo os dois. */
export function applyHeroStats(hero: Hero, refill: boolean): void {
  hero.maxHp = heroMaxHp(hero);
  hero.maxMana = heroMaxMana(hero);
  if (refill) {
    hero.hp = hero.maxHp;
    hero.mana = hero.maxMana;
  }
}

/**
 * Recalcula os máximos depois de subir de nível ou trocar de item: o que o máximo ganhou entra
 * também no atual (e o que perdeu não deixa o atual passar do novo máximo).
 */
export function refreshHeroStats(hero: Hero): void {
  const oldHp = hero.maxHp;
  const oldMana = hero.maxMana;
  applyHeroStats(hero, false);
  if (hero.dead) return;
  hero.hp = Math.max(1, Math.min(hero.maxHp, hero.hp + Math.max(0, hero.maxHp - oldHp)));
  hero.mana = Math.min(hero.maxMana, hero.mana + Math.max(0, hero.maxMana - oldMana));
}
