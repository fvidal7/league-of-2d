import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HERO_TYPES, ITEMS, SKILL_SLOTS, type ItemId } from "@moba/shared";
import { CATEGORY_NAME, HERO_CATEGORY, ITEM_CATEGORY, shopChains, type Category } from "./shopLayout";
import { heroFace, heroSheet, itemIcon, roleIcon, skillIcon } from "../ui/icons";

const PUBLIC = fileURLToPath(new URL("../../public/", import.meta.url));
const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

describe("vitrine da loja", () => {
  it("todo item tem ícone em public/", () => {
    for (const id of ITEM_IDS) expect(existsSync(PUBLIC + itemIcon(id)), id).toBe(true);
  });

  it("todo herói tem retrato, folha e ícone de Q/W/R em public/", () => {
    for (const type of HERO_TYPES) {
      expect(existsSync(PUBLIC + heroFace(type)), type).toBe(true);
      expect(existsSync(PUBLIC + heroSheet(type)), type).toBe(true);
      for (const slot of SKILL_SLOTS) expect(existsSync(PUBLIC + skillIcon(type, slot)), `${type} ${slot}`).toBe(true);
      expect(existsSync(PUBLIC + roleIcon(HERO_CATEGORY[type])), `${type} função`).toBe(true);
    }
  });

  it("cada item aparece uma vez, com a melhoria na mesma aba e logo depois do item de origem", () => {
    const shown = (Object.keys(CATEGORY_NAME) as Category[]).flatMap((cat) => shopChains(cat));
    expect(shown.flatMap((c) => [c.base, ...c.upgrades]).sort()).toEqual([...ITEM_IDS].sort());
    for (const { base, upgrades } of shown) {
      for (const up of upgrades) {
        expect(ITEMS[up].upgradeFrom).toBe(base);
        expect(ITEM_CATEGORY[up]).toBe(ITEM_CATEGORY[base]);
      }
    }
  });

  it("cada classe tem 3 itens iniciais com uma melhoria cada; as Botas têm uma melhoria por classe", () => {
    for (const cat of ["lutador", "assassino", "atirador", "mago", "tanque", "suporte"] as const) {
      const chains = shopChains(cat);
      expect(chains, cat).toHaveLength(3);
      for (const { upgrades } of chains) expect(upgrades).toHaveLength(1);
    }
    const [boots] = shopChains("utilidade");
    expect(boots?.base).toBe("botas");
    expect(boots?.upgrades).toHaveLength(6);
  });

  it("todo herói abre a loja numa aba de classe", () => {
    for (const type of HERO_TYPES) expect(HERO_CATEGORY[type]).not.toBe("utilidade");
  });
});
