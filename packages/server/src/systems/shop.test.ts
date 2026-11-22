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
import { LANE } from "../testing/world";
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
    expect(buy(world, "colete")).toBe(true);
    expect(hero.gold).toBe(5000 - ITEMS.colete.cost);
    expect([...hero.items]).toEqual(["colete"]);
    expect(hero.maxHp).toBe(HEROES.cavaleiro.hp + ITEMS.colete.bonus.hp!);
    expect(hero.hp).toBe(300 + ITEMS.colete.bonus.hp!);
  });

  it("fora da base não compra; morto compra de qualquer lugar", () => {
    const { world, hero } = setup({ x: 1500, y: LANE.blue.y });
    expect(buy(world, "machado")).toBe(false);
    expect(hero.items.length).toBe(0);
    hero.dead = true;
    expect(buy(world, "machado")).toBe(true);
  });

  it("recusa sem ouro, com os espaços cheios, item único repetido ou item que não existe", () => {
    const { world, hero } = setup();
    hero.gold = ITEMS.botas.cost - 1;
    expect(buy(world, "botas")).toBe(false);
    hero.gold = 10000;
    expect(buy(world, "botas")).toBe(true);
    expect(buy(world, "botas")).toBe(false);
    expect(buy(world, "excalibur")).toBe(false);
    for (let i = hero.items.length; i < SHOP.slots; i++) expect(buy(world, "machado")).toBe(true);
    expect(buy(world, "machado")).toBe(false);
    expect(hero.items.length).toBe(SHOP.slots);
  });

  it("vender devolve metade do preço e tira o bônus", () => {
    const { world, hero } = setup();
    buy(world, "botas");
    buy(world, "ourico");
    const gold = hero.gold;
    expect(sellItem(world, hero, 1)).toBe(true);
    expect(hero.gold).toBe(gold + Math.floor(ITEMS.ourico.cost / 2));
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
    buy(world, "machado");
    buy(world, "botas");
    buy(world, "pingente");
    expect(heroDamage(hero)).toBe(damage + ITEMS.machado.bonus.damage!);
    expect(heroMoveSpeed(hero)).toBe(speed + 25);
    expect(skillCooldownMs(hero, "Q")).toBeCloseTo(cooldown * (1 - ITEMS.pingente.bonus.cooldown!));
  });

  it("patrimônio soma o ouro na mão e o preço dos itens (vender só perde a diferença)", () => {
    const { world, hero } = setup();
    expect(netWorth(hero)).toBe(5000);
    buy(world, "colete");
    buy(world, "botas");
    expect(netWorth(hero)).toBe(5000);
    sellItem(world, hero, 0);
    expect(netWorth(hero)).toBe(5000 - (ITEMS.colete.cost - Math.floor(ITEMS.colete.cost * SHOP.sellRefund)));
  });

  it("um par de botas só: com Botas, não compra outras; a melhoria troca as Botas no mesmo espaço", () => {
    const { world, hero } = setup();
    expect(buy(world, "botas")).toBe(true);
    expect(buy(world, "botas")).toBe(false);
    expect(buy(world, "machado")).toBe(true);
    const gold = hero.gold;
    expect(buy(world, "botasSabio")).toBe(true);
    expect([...hero.items]).toEqual(["botasSabio", "machado"]);
    expect(hero.gold).toBe(gold - (ITEMS.botasSabio.cost - ITEMS.botas.cost));
    expect(buy(world, "botas")).toBe(false);
    expect(buy(world, "botasAladas")).toBe(false);
  });

  it("melhoria de botas sem as Botas paga o preço cheio; com outra melhoria, não compra", () => {
    const { world, hero } = setup();
    expect(buy(world, "botasCacador")).toBe(true);
    expect(hero.gold).toBe(5000 - ITEMS.botasCacador.cost);
    expect(buy(world, "botasFirmeza")).toBe(false);
  });

  it("melhorias são únicas; iniciais podem repetir", () => {
    const { world } = setup();
    expect(buy(world, "tomo")).toBe(true);
    expect(buy(world, "tomo")).toBe(true);
    expect(buy(world, "grimorio")).toBe(true);
    expect(buy(world, "grimorio")).toBe(false);
  });
});
