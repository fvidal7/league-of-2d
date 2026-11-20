import { describe, expect, it } from "vitest";
import {
  HEROES,
  ITEMS,
  SHOP,
  getSpawnPoint,
  heroDamage,
  heroMoveSpeed,
  laneMap,
  netWorth,
  skillCooldownMs,
} from "@moba/shared";
import { newWorld } from "../testing/world";
import type { World } from "../world";
import { createHero } from "./heroLifecycle";
import { LANE } from "./minionLifecycle";
import { buyItem, sellItem } from "./shop";

const BASE = getSpawnPoint(laneMap, "blue");

function setup(at = BASE) {
  const world = newWorld();
  const hero = createHero("a", "a", "blue", "cavaleiro", at.x, at.y);
  hero.gold = 5000;
  world.state.players.set("a", hero);
  return { world, hero };
}

function buy(world: World, id: string) {
  return buyItem(world, world.state.players.get("a")!, id);
}

describe("loja", () => {
  it("compra na base: gasta ouro, ocupa espaço e o HP extra entra no atual", () => {
    const { world, hero } = setup();
    hero.hp = 300;
    expect(buy(world, "cota")).toBe(true);
    expect(hero.gold).toBe(5000 - ITEMS.cota.cost);
    expect([...hero.items]).toEqual(["cota"]);
    expect(hero.maxHp).toBe(HEROES.cavaleiro.hp + ITEMS.cota.bonus.hp!);
    expect(hero.hp).toBe(300 + ITEMS.cota.bonus.hp!);
  });

  it("fora da base não compra; morto compra de qualquer lugar", () => {
    const { world, hero } = setup({ x: 1500, y: LANE.blue.y });
    expect(buy(world, "espada")).toBe(false);
    expect(hero.items.length).toBe(0);
    hero.dead = true;
    expect(buy(world, "espada")).toBe(true);
  });

  it("recusa sem ouro, com os espaços cheios, item único repetido ou item que não existe", () => {
    const { world, hero } = setup();
    hero.gold = ITEMS.botas.cost - 1;
    expect(buy(world, "botas")).toBe(false);
    hero.gold = 10000;
    expect(buy(world, "botas")).toBe(true);
    expect(buy(world, "botas")).toBe(false);
    expect(buy(world, "excalibur")).toBe(false);
    for (let i = hero.items.length; i < SHOP.slots; i++) expect(buy(world, "espada")).toBe(true);
    expect(buy(world, "espada")).toBe(false);
    expect(hero.items.length).toBe(SHOP.slots);
  });

  it("vender devolve metade do preço e tira o bônus", () => {
    const { world, hero } = setup();
    buy(world, "botas");
    buy(world, "armadura");
    const gold = hero.gold;
    expect(sellItem(world, hero, 1)).toBe(true);
    expect(hero.gold).toBe(gold + Math.floor(ITEMS.armadura.cost / 2));
    expect([...hero.items]).toEqual(["botas"]);
    expect(hero.maxHp).toBe(HEROES.cavaleiro.hp);
    expect(hero.hp).toBeLessThanOrEqual(hero.maxHp);
    expect(sellItem(world, hero, 3)).toBe(false);
  });

  it("itens mudam dano, velocidade e recarga", () => {
    const { world, hero } = setup();
    const damage = heroDamage(hero);
    const speed = heroMoveSpeed(hero);
    const cooldown = skillCooldownMs(hero, "Q");
    buy(world, "espada");
    buy(world, "botas");
    buy(world, "amuleto");
    expect(heroDamage(hero)).toBe(damage + 12);
    expect(heroMoveSpeed(hero)).toBe(speed + 25);
    expect(skillCooldownMs(hero, "Q")).toBeCloseTo(cooldown * 0.85);
  });

  it("patrimônio soma o ouro na mão e o preço dos itens (vender só perde a diferença)", () => {
    const { world, hero } = setup();
    expect(netWorth(hero)).toBe(5000);
    buy(world, "cota");
    buy(world, "botas");
    expect(netWorth(hero)).toBe(5000);
    sellItem(world, hero, 0);
    expect(netWorth(hero)).toBe(5000 - (ITEMS.cota.cost - Math.floor(ITEMS.cota.cost * SHOP.sellRefund)));
  });
});
