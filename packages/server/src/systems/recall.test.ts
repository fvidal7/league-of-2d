import { describe, expect, it } from "vitest";
import { CONSUMABLES, MAPS, RECALL, getSpawnPoint, laneMap, shopZone } from "@moba/shared";
import { newWorld, run, tick } from "../testing/world";
import { buyConsumable, useConsumable } from "./consumables";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { startRecall } from "./recall";
import { castSkill } from "./skills";
import { stun } from "./status";

const CHANNEL_MS = RECALL.channelSeconds * 1000;

/** Herói azul no meio do mapa, longe da base. */
function setup() {
  const world = newWorld();
  const hero = createHero("h", "Herói", "blue", "cavaleiro", 1600, 480);
  world.state.players.set(hero.id, hero);
  return { world, state: world.state, hero };
}

describe("voltar para a base", () => {
  it("canaliza RECALL.channelSeconds parado e aparece na base", () => {
    const { world, state, hero } = setup();
    world.paths.set(hero.id, [{ x: 1800, y: 480 }]);
    expect(startRecall(world, hero)).toBe(true);
    expect(world.paths.has(hero.id)).toBe(false);
    expect(hero.recallUntil).toBe(state.time + CHANNEL_MS);

    run(world, CHANNEL_MS - 100);
    expect(hero.x).toBe(1600);
    expect(hero.recallUntil).toBeGreaterThan(0);

    run(world, 200);
    const spawn = getSpawnPoint(laneMap, "blue");
    expect({ x: hero.x, y: hero.y }).toEqual(spawn);
    expect(hero.recallUntil).toBe(0);
    const ev = world.events.find((e) => e.type === "skill" && e.payload.kind === "retorno");
    expect(ev?.payload).toMatchObject({ heroId: "h", fromX: 1600, fromY: 480 });
  });

  it("andar, atacar ou usar habilidade cancela", () => {
    const orders: ((w: ReturnType<typeof setup>) => void)[] = [
      ({ world, hero }) => world.paths.set(hero.id, [{ x: 1700, y: 480 }]),
      ({ world, hero }) => world.steer.set(hero.id, { x: 1, y: 0 }),
      ({ hero }) => (hero.targetId = "alguém"),
      ({ world, hero }) => castSkill(world, hero, "Q", { x: 1700, y: 480 }),
    ];
    for (const order of orders) {
      const s = setup();
      startRecall(s.world, s.hero);
      order(s);
      tick(s.world);
      expect(s.hero.recallUntil).toBe(0);
    }
  });

  it("levar dano, ficar atordoado ou morrer cancela", () => {
    const hurt = setup();
    startRecall(hurt.world, hurt.hero);
    applyDamage(hurt.world, hurt.hero, 10, "x", { type: "verdadeiro" });
    expect(hurt.hero.recallUntil).toBe(0);

    const stunned = setup();
    startRecall(stunned.world, stunned.hero);
    stun(stunned.world, stunned.hero, 0.5);
    tick(stunned.world);
    expect(stunned.hero.recallUntil).toBe(0);

    const dead = setup();
    startRecall(dead.world, dead.hero);
    applyDamage(dead.world, dead.hero, 99999, "x", { type: "verdadeiro" });
    expect(dead.hero.recallUntil).toBe(0);
  });

  it("não começa morto, atordoado ou já dentro da base", () => {
    const { world, hero } = setup();
    stun(world, hero, 1);
    expect(startRecall(world, hero)).toBe(false);

    const inBase = setup();
    const zone = shopZone(MAPS.lane1, "blue");
    inBase.hero.x = zone.x + zone.width / 2;
    inBase.hero.y = zone.y + zone.height / 2;
    expect(startRecall(inBase.world, inBase.hero)).toBe(false);
  });
});

describe("poção de vida", () => {
  const pot = CONSUMABLES.pocao;

  it("compra só na base (ou morto), até o máximo, e cobra o preço", () => {
    const { world, hero } = setup();
    hero.gold = 1000;
    expect(buyConsumable(world, hero, "pocao")).toBe(false); // longe da base
    const zone = shopZone(MAPS.lane1, "blue");
    hero.x = zone.x + zone.width / 2;
    hero.y = zone.y + zone.height / 2;
    for (let i = 0; i < pot.maxCarried; i++) expect(buyConsumable(world, hero, "pocao")).toBe(true);
    expect(buyConsumable(world, hero, "pocao")).toBe(false);
    expect(hero.potions).toBe(pot.maxCarried);
    expect(hero.gold).toBe(1000 - pot.maxCarried * pot.cost);
    expect(buyConsumable(world, hero, "nada")).toBe(false);
  });

  it("cura healPerSecond × seconds aos poucos e não deixa beber outra junto", () => {
    const { world, state, hero } = setup();
    world.nextRegenAt = 0;
    hero.potions = 2;
    hero.hp = 100;
    const before = hero.hp;
    expect(useConsumable(world, hero, "pocao")).toBe(true);
    expect(useConsumable(world, hero, "pocao")).toBe(false);
    expect(hero.potions).toBe(1);
    expect(hero.potionUntil).toBe(state.time + pot.seconds * 1000);
    run(world, pot.seconds * 1000 + 2000);
    // Regeneração normal do herói junto: 2 HP/s.
    const regen = 2 * (pot.seconds + 2);
    expect(hero.hp - before).toBeGreaterThanOrEqual(pot.healPerSecond * pot.seconds);
    expect(hero.hp - before).toBeLessThanOrEqual(pot.healPerSecond * (pot.seconds + 1) + regen + 2);
    expect(useConsumable(world, hero, "pocao")).toBe(true);
  });

  it("beber não cancela o retorno e morrer corta a poção", () => {
    const { world, hero } = setup();
    hero.potions = 1;
    startRecall(world, hero);
    useConsumable(world, hero, "pocao");
    tick(world);
    expect(hero.recallUntil).toBeGreaterThan(0);
    applyDamage(world, hero, 99999, "x", { type: "verdadeiro" });
    expect(hero.potionUntil).toBe(0);
    expect(useConsumable(world, hero, "pocao")).toBe(false);
  });
});
