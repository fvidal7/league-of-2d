import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ITEMS, type ItemId } from "@moba/shared";
import { ITEM_CATEGORY, shopChains } from "./shopLayout";
import { itemIcon } from "../ui/icons";

const PUBLIC = fileURLToPath(new URL("../../public/", import.meta.url));
const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

describe("vitrine da loja", () => {
  it("todo item tem ícone em public/", () => {
    for (const id of ITEM_IDS) expect(existsSync(PUBLIC + itemIcon(id)), id).toBe(true);
  });

  it("cada item aparece uma vez, com a melhoria na mesma categoria e logo depois do item de origem", () => {
    const shown = (["ataque", "defesa", "magia"] as const).flatMap((cat) => shopChains(cat));
    expect(shown.flat().sort()).toEqual([...ITEM_IDS].sort());
    for (const chain of shown) {
      const [base, ...upgrades] = chain;
      for (const up of upgrades) {
        expect(ITEMS[up].upgradeFrom).toBe(base);
        expect(ITEM_CATEGORY[up]).toBe(ITEM_CATEGORY[base!]);
      }
    }
  });
});
