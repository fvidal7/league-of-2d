import { describe, expect, it } from "vitest";
import { HERO_TYPES, ITEMS } from "./balance";
import { HERO_BUILD, quickBuyPick } from "./builds";

const maga = (gold: number, items: string[] = [], potions = 0) => ({ heroType: "maga", gold, items, potions });

describe("lista de compra dos heróis", () => {
  it("todo herói tem 4 itens finais que existem", () => {
    for (const type of HERO_TYPES) {
      expect(HERO_BUILD[type]).toHaveLength(4);
      for (const id of HERO_BUILD[type]) expect(ITEMS[id]).toBeDefined();
    }
  });
});

describe("compra rápida", () => {
  it("no começo: o primeiro item inicial da lista e, com o troco, uma poção", () => {
    expect(quickBuyPick(maga(500))).toEqual({ kind: "item", id: "tomo", cost: ITEMS.tomo.cost });
    expect(quickBuyPick(maga(500 - ITEMS.tomo.cost, ["tomo"]))).toEqual({ kind: "consumable", id: "pocao", cost: 50 });
  });

  it("sem ouro para nada, mostra o próximo item (para saber quanto falta)", () => {
    expect(quickBuyPick(maga(10, ["tomo"], 2))).toMatchObject({ kind: "item", id: "botas" });
    expect(quickBuyPick(maga(10, ["tomo"], 0))).toMatchObject({ kind: "item", id: "botas" });
  });

  it("com 2 poções não oferece mais poção antes do item", () => {
    expect(quickBuyPick(maga(100, ["tomo"], 2))).toMatchObject({ kind: "item", id: "botas" });
  });

  it("melhoria custa só a diferença", () => {
    const owned = ["tomo", "botas", "varinha", "cristal"];
    expect(quickBuyPick(maga(5000, owned))).toEqual({
      kind: "item",
      id: "grimorio",
      cost: ITEMS.grimorio.cost - ITEMS.tomo.cost,
    });
  });

  it("pula o que um item fora da lista impede (outro par de botas, espaços cheios)", () => {
    // Botas aladas no lugar das do sábio: as botas da lista ficam de fora.
    expect(quickBuyPick(maga(5000, ["tomo", "botasAladas"]))).toMatchObject({ id: "varinha" });
    // 4 espaços com itens fora da lista: só sobram melhorias dos que tem (nenhuma) e poções.
    expect(quickBuyPick(maga(5000, ["machado", "arcoCurto", "colete", "gema"], 3))).toBeUndefined();
  });

  it("com a lista completa, poções até o máximo", () => {
    const full = ["grimorio", "botasSabio", "pergaminho", "cajado"];
    expect(quickBuyPick(maga(5000, full, 2))).toMatchObject({ kind: "consumable", id: "pocao" });
    expect(quickBuyPick(maga(5000, full, 3))).toBeUndefined();
  });
});
