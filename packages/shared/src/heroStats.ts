// Atributos do herói já com nível e itens. O servidor usa para simular; o cliente, para mostrar.
import {
  HEROES,
  ITEMS,
  REGEN,
  SHOP,
  levelMultiplier,
  type HeroStats,
  type HeroType,
  type ItemBonus,
  type ItemId,
  type SkillSlot,
} from "./balance";

/** O mínimo de um herói para calcular atributos (serve para o schema e para testes). */
export interface HeroLike {
  heroType: string;
  level: number;
  items: Iterable<string>;
}

export type TotalBonus = Required<ItemBonus>;

export function isItemId(v: unknown): v is ItemId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(ITEMS, v);
}

export function baseStats(heroType: string): HeroStats {
  return HEROES[heroType as HeroType] ?? HEROES.cavaleiro;
}

/** Soma dos bônus de todos os itens. */
export function itemBonus(items: Iterable<string>): TotalBonus {
  const total: TotalBonus = { damage: 0, hp: 0, mana: 0, speed: 0, attackSpeed: 0, hpRegen: 0, manaRegen: 0, cooldown: 0 };
  for (const id of items) {
    if (!isItemId(id)) continue;
    const bonus = ITEMS[id].bonus;
    for (const key of Object.keys(total) as (keyof TotalBonus)[]) total[key] += bonus[key] ?? 0;
  }
  return total;
}

export function heroMaxHp(hero: HeroLike): number {
  return Math.round(baseStats(hero.heroType).hp * levelMultiplier(hero.level) + itemBonus(hero.items).hp);
}

export function heroMaxMana(hero: HeroLike): number {
  return Math.round(baseStats(hero.heroType).mana * levelMultiplier(hero.level) + itemBonus(hero.items).mana);
}

/** Dano do auto-ataque. */
export function heroDamage(hero: HeroLike): number {
  return baseStats(hero.heroType).damage * levelMultiplier(hero.level) + itemBonus(hero.items).damage;
}

/** Ataques por segundo. `extra`: bônus temporário (ex.: Passo ágil), na mesma fração dos itens. */
export function heroAttacksPerSecond(hero: HeroLike, extra = 0): number {
  return baseStats(hero.heroType).attacksPerSecond * (1 + itemBonus(hero.items).attackSpeed + extra);
}

/** Velocidade de movimento sem efeitos de status (px/s). */
export function heroMoveSpeed(hero: HeroLike): number {
  return baseStats(hero.heroType).speed + itemBonus(hero.items).speed;
}

/** Regeneração por segundo. */
export function heroRegen(hero: HeroLike): { hp: number; mana: number } {
  const bonus = itemBonus(hero.items);
  return { hp: REGEN.hpPerSecond + bonus.hpRegen, mana: REGEN.manaPerSecond + bonus.manaRegen };
}

/** Redução de recarga dos itens, já com o limite. */
export function cooldownReduction(hero: HeroLike): number {
  return Math.min(SHOP.maxCooldownReduction, itemBonus(hero.items).cooldown);
}

/** Recarga da habilidade em ms, já com os itens. */
export function skillCooldownMs(hero: HeroLike, slot: SkillSlot): number {
  return baseStats(hero.heroType).skills[slot].cooldownSeconds * 1000 * (1 - cooldownReduction(hero));
}

/** Dano (ou escudo) da habilidade no nível atual. */
export function skillPower(hero: HeroLike, slot: SkillSlot): number {
  return baseStats(hero.heroType).skills[slot].damage * levelMultiplier(hero.level);
}
