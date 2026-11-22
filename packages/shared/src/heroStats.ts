// Atributos do herói já com nível e itens. O servidor usa para simular; o cliente, para mostrar.
import {
  CRIT,
  HEROES,
  ITEMS,
  ITEM_PASSIVE,
  MONSTER,
  REGEN,
  RESIST,
  SHOP,
  SKILLS,
  SKILL_SCALING,
  levelMultiplier,
  type DamageType,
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
  const total: TotalBonus = {
    damage: 0,
    hp: 0,
    mana: 0,
    speed: 0,
    attackSpeed: 0,
    hpRegen: 0,
    manaRegen: 0,
    cooldown: 0,
    damageReduction: 0,
    tenacity: 0,
    lifesteal: 0,
    omnivamp: 0,
    critChance: 0,
    critDamage: 0,
    abilityPower: 0,
    healShieldPower: 0,
    armor: 0,
    magicResist: 0,
    armorPen: 0,
    magicPen: 0,
  };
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

/**
 * Fúria do Berserker (passiva): 0 com o HP cheio, 1 com `SKILLS.furiaFullHp` do HP ou menos,
 * em linha reta no meio. Outros heróis: sempre 0.
 */
export function rageLevel(hero: { heroType: string; hp: number; maxHp: number }): number {
  if (hero.heroType !== "berserker" || hero.maxHp <= 0) return 0;
  const missing = 1 - hero.hp / hero.maxHp;
  return Math.max(0, Math.min(1, missing / (1 - SKILLS.furiaFullHp)));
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

/**
 * Fração do dano que o herói leva de fato, com a redução dos itens (0.8 = leva 80%). `extra` soma
 * outra redução (runa de escudo do time) dentro do mesmo limite.
 */
export function damageTakenMultiplier(hero: HeroLike, extra = 0): number {
  return 1 - Math.min(SHOP.maxDamageReduction, itemBonus(hero.items).damageReduction + extra);
}

/** Fração da duração de atordoar, prender, medo e lentidão que vale nele, com a tenacidade dos itens. */
export function crowdControlMultiplier(hero: HeroLike): number {
  return 1 - Math.min(SHOP.maxTenacity, itemBonus(hero.items).tenacity);
}

/** Recarga da habilidade em ms, já com os itens. */
export function skillCooldownMs(hero: HeroLike, slot: SkillSlot): number {
  return baseStats(hero.heroType).skills[slot].cooldownSeconds * 1000 * (1 - cooldownReduction(hero));
}

/**
 * Quanto as habilidades do herói crescem com o nível e os itens: as mágicas com o poder de
 * habilidade, as físicas com o dano dos itens (`SKILL_SCALING`). Multiplica dano, cura e escudo.
 */
export function skillMultiplier(hero: HeroLike): number {
  const bonus = itemBonus(hero.items);
  const items =
    baseStats(hero.heroType).skillType === "magico"
      ? heroAbilityPower(hero) * SKILL_SCALING.perAbilityPower
      : bonus.damage * SKILL_SCALING.perBonusDamage;
  return levelMultiplier(hero.level) * (1 + items);
}

/**
 * Poder de habilidade do herói: o dos itens, mais a Fonte arcana do Cajado de cristal (fração da
 * mana máxima), tudo aumentado pelo Amplificar do Grimório do grão-mago.
 */
export function heroAbilityPower(hero: HeroLike): number {
  const items = [...hero.items];
  let ap = itemBonus(items).abilityPower;
  if (items.includes("cajado")) ap += heroMaxMana(hero) * ITEM_PASSIVE.fonteArcanaManaFraction;
  if (items.includes("grimorio")) ap *= 1 + ITEM_PASSIVE.amplificarFraction;
  return ap;
}

/** Dano (ou escudo, ou cura) da habilidade no nível atual, com os itens. */
export function skillPower(hero: HeroLike, slot: SkillSlot): number {
  return baseStats(hero.heroType).skills[slot].damage * skillMultiplier(hero);
}

/** Curas e escudos das habilidades do herói ficam este tanto maiores (força de cura e escudo). */
export function healShieldMultiplier(hero: HeroLike): number {
  return 1 + itemBonus(hero.items).healShieldPower;
}

/** Chance de acerto crítico do auto-ataque, já com o limite. */
export function critChance(hero: HeroLike): number {
  return Math.min(SHOP.maxCritChance, itemBonus(hero.items).critChance);
}

/** Multiplicador do dano no acerto crítico. */
export function critMultiplier(hero: HeroLike): number {
  return CRIT.baseMultiplier + itemBonus(hero.items).critDamage;
}

/** Quanto o crítico aumenta o auto-ataque na média (para contas de dano por segundo dos bots). */
export function averageCritFactor(hero: HeroLike): number {
  return 1 + critChance(hero) * (critMultiplier(hero) - 1);
}

/**
 * Fração do dano causado que vira cura: roubo de vida (só auto-ataque) mais vampirismo (tudo). Com
 * a Presa do sanguinário e o HP abaixo de `ITEM_PASSIVE.frenesiHp`, o vampirismo dobra (Frenesi).
 */
export function vampFraction(hero: HeroLike & { hp?: number; maxHp?: number }, basicAttack: boolean): number {
  const bonus = itemBonus(hero.items);
  const frenzy =
    [...hero.items].includes("presaSanguinario") && hero.hp !== undefined && !!hero.maxHp && hero.hp < hero.maxHp * ITEM_PASSIVE.frenesiHp;
  return bonus.omnivamp * (frenzy ? 2 : 1) + (basicAttack ? bonus.lifesteal : 0);
}

/**
 * Multiplicador de dano do momento, para auto-ataque e habilidades: Bênção do Ciclope (contra torre
 * e nexus, `vsStructure`, ela vale mais, para ajudar a empurrar) e Fúria do Berserker.
 */
export function heroDamageMultiplier(
  hero: { heroType: string; hp: number; maxHp: number; epicBuffUntil: number },
  time: number,
  vsStructure = false,
): number {
  const rage = 1 + SKILLS.furiaDamage * rageLevel(hero);
  if (time >= hero.epicBuffUntil) return rage;
  return rage * (1 + (vsStructure ? MONSTER.buffStructureDamage : MONSTER.buffDamage));
}

/**
 * Dano de um auto-ataque do herói agora, contra quem não é estrutura (sem o bônus da Bomba de
 * fumaça, que só o servidor conhece). O cliente usa para avisar o último golpe.
 */
export function heroAttackDamage(
  hero: HeroLike & { hp: number; maxHp: number; epicBuffUntil: number },
  time: number,
): number {
  return heroDamage(hero) * heroDamageMultiplier(hero, time);
}

/** Armadura do herói (itens). */
export function heroArmor(hero: HeroLike): number {
  return itemBonus(hero.items).armor;
}

/** Resistência mágica do herói (itens). */
export function heroMagicResist(hero: HeroLike): number {
  return itemBonus(hero.items).magicResist;
}

/** Fração do dano que passa por uma resistência (armadura ou RM) já descontada a penetração. */
export function resistMultiplier(resist: number): number {
  return RESIST.formula / (RESIST.formula + Math.max(0, resist));
}

/**
 * Fração de um golpe do tipo `type` que o herói `target` leva pela armadura ou RM, com a penetração
 * do herói atacante (`attacker`, se houver). `extraResist` soma armadura e RM de fora dos itens
 * (aura do Estandarte da vanguarda). Dano verdadeiro passa inteiro.
 */
export function resistDamageMultiplier(target: HeroLike, type: DamageType, attacker?: HeroLike, extraResist = 0): number {
  if (type === "verdadeiro") return 1;
  const pen = attacker ? itemBonus(attacker.items) : undefined;
  if (type === "fisico") return resistMultiplier(heroArmor(target) + extraResist - (pen?.armorPen ?? 0));
  return resistMultiplier((heroMagicResist(target) + extraResist) * (1 - Math.min(1, pen?.magicPen ?? 0)));
}
