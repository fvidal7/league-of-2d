import { describe, expect, it } from "vitest";
import { HEROES, MONSTER, SKILLS, levelMultiplier } from "./balance";
import { isLethalHit } from "./epic";
import { heroAttackDamage } from "./heroStats";

const kuru = { heroType: "arqueiro", level: 1, items: [] as string[], hp: 625, maxHp: 625, epicBuffUntil: 0 };

describe("aviso de último golpe", () => {
  it("o dano do auto-ataque conta nível e itens", () => {
    expect(heroAttackDamage(kuru, 0)).toBe(HEROES.arqueiro.damage);
    const lv3 = { ...kuru, level: 3, items: ["machado"] };
    expect(heroAttackDamage(lv3, 0)).toBeCloseTo(HEROES.arqueiro.damage * levelMultiplier(3) + 12);
  });

  it("conta a Bênção do Ciclope enquanto ela vale", () => {
    const blessed = { ...kuru, epicBuffUntil: 5000 };
    expect(heroAttackDamage(blessed, 1000)).toBeCloseTo(HEROES.arqueiro.damage * (1 + MONSTER.buffDamage));
    expect(heroAttackDamage(blessed, 5000)).toBe(HEROES.arqueiro.damage);
  });

  it("conta a Fúria do Belzebu", () => {
    const hurt = { heroType: "berserker", level: 1, items: [], hp: 1, maxHp: 830, epicBuffUntil: 0 };
    expect(heroAttackDamage(hurt, 0)).toBeCloseTo(HEROES.berserker.damage * (1 + SKILLS.furiaDamage));
  });

  it("mata quando o dano arredondado cobre o HP", () => {
    expect(isLethalHit(40, 40)).toBe(true);
    expect(isLethalHit(41, 40.4)).toBe(false);
    expect(isLethalHit(41, 40.5)).toBe(true);
    expect(isLethalHit(0, 40)).toBe(false);
  });

  it("minion perto de aliado com a Bênção leva menos", () => {
    const reduced = Math.round(100 * (1 - MONSTER.buffMinionDamageTaken));
    expect(isLethalHit(reduced, 100, true)).toBe(true);
    expect(isLethalHit(reduced + 1, 100, true)).toBe(false);
  });
});
