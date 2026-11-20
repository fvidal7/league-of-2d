import { describe, expect, it } from "vitest";
import { ITEMS, MINION, SHOP } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld } from "../testing/world";
import type { World } from "../world";
import { applyDamage } from "./damage";
import { fear } from "./fear";
import { createHero } from "./heroLifecycle";
import { LANE } from "./minionLifecycle";
import { root, slow, stun } from "./status";

const Y = LANE.blue.y;
const X = 1500;

function hero(world: World, id: string, team: "blue" | "red", items: string[] = []) {
  const h = createHero(id, id, team, "cavaleiro", X, Y);
  for (const item of items) h.items.push(item);
  h.maxHp = h.hp = 5000;
  world.state.players.set(id, h);
  return h;
}

describe("itens de tanque", () => {
  it("redução de dano: a Cota tira 8% de tudo que o herói leva", () => {
    const world = newWorld();
    world.nextRegenAt = Infinity;
    hero(world, "src", "red");
    const h = hero(world, "h", "blue", ["cota"]);
    applyDamage(world, h, 100, "src");
    expect(h.hp).toBe(5000 - Math.round(100 * (1 - ITEMS.cota.bonus.damageReduction!)));
  });

  it("a redução somada para no limite", () => {
    const world = newWorld();
    world.nextRegenAt = Infinity;
    hero(world, "src", "red");
    const h = hero(world, "h", "blue", ["couraca", "egide", "armadura"]); // 15 + 20 + 12 = 47%
    applyDamage(world, h, 1000, "src");
    expect(h.hp).toBe(5000 - Math.round(1000 * (1 - SHOP.maxDamageReduction)));
  });

  it("minion não ganha a redução de herói", () => {
    const world = newWorld();
    hero(world, "src", "blue");
    const m = new Minion();
    m.id = "m";
    m.team = "red";
    m.kind = "melee";
    m.x = X + 400;
    m.y = Y;
    m.hp = m.maxHp = MINION.melee.hp;
    world.state.minions.set("m", m);
    applyDamage(world, m, 100, "src");
    expect(m.hp).toBe(MINION.melee.hp - 100);
  });

  it("Capa da firmeza: atordoar, prender, lentidão e medo duram 30% menos no herói", () => {
    const world = newWorld();
    const src = hero(world, "src", "red");
    const h = hero(world, "h", "blue", ["capa"]);
    const plain = hero(world, "p", "blue");
    const t = world.state.time;
    const factor = 1 - ITEMS.capa.bonus.tenacity!;
    for (const u of [h, plain]) {
      stun(world, u, 1);
      root(world, u, 1);
      slow(world, u, 2);
      fear(world, u, 1, src.id, src);
    }
    expect(h.stunUntil).toBeCloseTo(t + 1000 * factor);
    expect(h.rootUntil).toBeCloseTo(t + 1000 * factor);
    expect(h.slowUntil).toBeCloseTo(t + 2000 * factor);
    expect(h.fearUntil).toBeCloseTo(t + 1000 * factor);
    expect(plain.stunUntil).toBe(t + 1000);
    expect(plain.fearUntil).toBe(t + 1000);
  });
});
