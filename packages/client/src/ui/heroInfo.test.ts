import { describe, expect, it } from "vitest";
import {
  HEROES,
  HERO_TYPES,
  ITEMS,
  SKILLS,
  SKILL_SLOTS,
  healShieldMultiplier,
  levelMultiplier,
  skillMultiplier,
  type ItemId,
} from "@moba/shared";
import { HERO_INFO, heroSheetHtml, itemTipHtml, skillAmounts, skillCostLine, skillHtml } from "./heroInfo";

const lvl1 = (heroType: string, items: string[] = []) => ({ heroType, level: 1, items });

describe("textos dos heróis", () => {
  it("todo herói tem função e descrição de Q/W/R", () => {
    for (const type of HERO_TYPES) {
      expect(HERO_INFO[type].role, type).not.toBe("");
      for (const slot of SKILL_SLOTS) expect(HERO_INFO[type][slot], `${type} ${slot}`).not.toBe("");
    }
  });

  it("habilidade com dano no balance mostra algum número", () => {
    for (const type of HERO_TYPES) {
      for (const slot of SKILL_SLOTS) {
        if (HEROES[type].skills[slot].damage > 0) expect(skillAmounts(lvl1(type), slot).length, `${type} ${slot}`).toBeGreaterThan(0);
      }
    }
  });

  it("no nível 1 sem itens o número é o do balance", () => {
    expect(skillAmounts(lvl1("maga"), "Q")).toEqual([{ label: "Dano", value: String(HEROES.maga.skills.Q.damage) }]);
    expect(skillAmounts(lvl1("cavaleiro"), "W")).toEqual([{ label: "Escudo", value: String(HEROES.cavaleiro.skills.W.damage) }]);
  });

  it("cresce com o nível e com os itens, como no servidor", () => {
    const hero = { heroType: "monge", level: 5, items: ["calice", "tomo"] };
    const power = HEROES.monge.skills.Q.damage * skillMultiplier(hero);
    expect(skillMultiplier(hero)).toBeGreaterThan(levelMultiplier(5));
    expect(skillAmounts(hero, "Q")).toEqual([
      { label: "Cura", value: String(Math.round(power * healShieldMultiplier(hero))) },
      { label: "Dano", value: String(Math.round(power * SKILLS.palmaDamageFraction)) },
    ]);
  });

  it("a recarga mostrada já tem a redução dos itens", () => {
    const base = HEROES.maga.skills.Q.cooldownSeconds;
    const cdr = ITEMS.pingente.bonus.cooldown ?? 0;
    expect(skillCostLine(lvl1("maga"), "Q")).toBe(`${base} s · ${HEROES.maga.skills.Q.manaCost} mana`);
    expect(skillCostLine(lvl1("maga", ["pingente"]), "Q")).toBe(
      `${String(Math.round(base * (1 - cdr) * 10) / 10).replace(".", ",")} s · ${HEROES.maga.skills.Q.manaCost} mana`,
    );
  });

  it("habilidade ainda trancada diz em que nível libera", () => {
    expect(skillHtml(lvl1("maga"), "R")).toContain("libera no nível 5");
    expect(skillHtml({ heroType: "maga", level: 5, items: [] }, "R")).not.toContain("libera");
  });

  it("a ficha traz a passiva e as três habilidades", () => {
    const html = heroSheetHtml(lvl1("envenenador"));
    expect(html).toContain("Toxina");
    expect(html.match(/class="skill-icon"/g)?.length).toBe(3);
  });

  it("a dica do item traz os atributos e a passiva", () => {
    const id: ItemId = "trovejante";
    const html = itemTipHtml(id);
    expect(html).toContain(ITEMS[id].name);
    expect(html).toContain("Pancada");
  });
});
