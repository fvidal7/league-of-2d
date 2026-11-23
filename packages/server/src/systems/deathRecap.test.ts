import { describe, expect, it } from "vitest";
import { DEATH_RECAP, HEROES, MINION, levelMultiplier, type DeathRecap, type HeroType } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { LANE, newWorld, run } from "../testing/world";
import type { World } from "../world";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { applyPoison } from "./poison";
import { castSkill } from "./skills";

const Y = LANE.blue.y;
const X = 1500; // meio da lane azul, longe das torres

function hero(world: World, id: string, type: HeroType, team: "blue" | "red", x: number, level = 5) {
  const h = createHero(id, id, team, type, x, Y);
  h.level = level;
  h.maxHp = Math.round(HEROES[type].hp * levelMultiplier(level));
  h.hp = h.maxHp;
  h.maxMana = h.mana = 10_000;
  world.state.players.set(id, h);
  return h;
}

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity;
  return world;
}

function recaps(world: World): DeathRecap[] {
  return world.events.filter((e) => e.type === "deathRecap").map((e) => e.payload as DeathRecap);
}

describe("resumo da morte", () => {
  it("soma o dano por herói e habilidade, inclusive projétil, queda com atraso e auto-ataque", () => {
    const world = setup();
    const maga = hero(world, "maga", "maga", "red", X + 300);
    const victim = hero(world, "v", "cavaleiro", "blue", X);
    victim.maxHp = victim.hp = 5000;

    expect(castSkill(world, maga, "Q", victim)).toBe(true); // Bola de fogo: projétil
    expect(castSkill(world, maga, "R", victim)).toBe(true); // Meteoro: cai depois
    run(world, 2000);
    applyDamage(world, victim, 40, maga.id, { type: "fisico", basicAttack: true });
    applyDamage(world, victim, 40, maga.id, { type: "fisico", basicAttack: true });
    world.events.length = 0;
    applyDamage(world, victim, 99_999, maga.id, { type: "fisico", basicAttack: true });

    const [recap] = recaps(world);
    expect(recap).toBeDefined();
    expect(recap!.victimId).toBe(victim.id);
    expect(recap!.killerId).toBe(maga.id);
    const byTag = Object.fromEntries(recap!.entries.map((e) => [e.tag, e]));
    expect(byTag.Q).toMatchObject({ source: "hero", id: maga.id, heroType: "maga", hits: 1, type: "magico" });
    expect(byTag.R).toMatchObject({ source: "hero", hits: 1, type: "magico" });
    expect(byTag.auto).toMatchObject({ hits: 3, type: "fisico" });
    expect(recap!.entries.length).toBe(3);
    // Do maior para o menor, e o total é a soma.
    const amounts = recap!.entries.map((e) => e.amount);
    expect([...amounts].sort((a, b) => b - a)).toEqual(amounts);
    expect(recap!.total).toBe(amounts.reduce((a, b) => a + b, 0));
    // O registro é limpo com a morte.
    expect(world.damageTaken.has(victim.id)).toBe(false);
  });

  it("o avanço marca os golpes com a habilidade dele (Investida = Q)", () => {
    const world = setup();
    const cav = hero(world, "cav", "cavaleiro", "red", X + 100);
    const victim = hero(world, "v", "maga", "blue", X);
    victim.hp = 1;
    expect(castSkill(world, cav, "Q", { x: X - 200, y: Y })).toBe(true);
    run(world, 1000);
    const [recap] = recaps(world);
    expect(recap!.entries).toEqual([expect.objectContaining({ source: "hero", id: cav.id, tag: "Q", hits: 1 })]);
  });

  it("veneno, minions e torre aparecem cada um na sua linha", () => {
    const world = newWorld({ towers: true });
    world.nextRegenAt = Infinity;
    const switchHero = hero(world, "sw", "envenenador", "red", X + 300);
    const victim = hero(world, "v", "cavaleiro", "blue", X);
    victim.maxHp = victim.hp = 5000;
    const m = new Minion();
    m.id = "m1";
    m.team = "red";
    m.kind = "ranged";
    m.x = X + 100;
    m.y = Y;
    m.hp = m.maxHp = MINION.ranged.hp;
    world.state.minions.set(m.id, m);
    const tower = [...world.state.towers.values()].find((t) => t.team === "red")!;

    applyPoison(world, victim, 40, 2, switchHero.id);
    applyDamage(world, victim, 20, m.id, { type: "fisico" });
    applyDamage(world, victim, 20, m.id, { type: "fisico" });
    applyDamage(world, victim, 120, tower.id, { type: "fisico" });
    run(world, 2500);
    applyDamage(world, victim, 99_999, tower.id, { type: "fisico" });

    const entries = recaps(world)[0]!.entries;
    expect(entries.find((e) => e.source === "hero")).toMatchObject({ id: switchHero.id, tag: "veneno", type: "magico" });
    expect(entries.find((e) => e.source === "minion")).toMatchObject({ id: "ranged", amount: 40, hits: 2 });
    expect(entries.find((e) => e.source === "tower")).toMatchObject({ id: tower.id, hits: 2 });
  });

  it(`só conta os últimos ${DEATH_RECAP.windowSeconds} s`, () => {
    const world = setup();
    const kuru = hero(world, "k", "arqueiro", "red", X + 300);
    const victim = hero(world, "v", "cavaleiro", "blue", X);
    victim.maxHp = victim.hp = 5000;
    applyDamage(world, victim, 300, kuru.id, { type: "fisico", basicAttack: true });
    world.state.time += DEATH_RECAP.windowSeconds * 1000 + 1;
    applyDamage(world, victim, 99_999, kuru.id, { type: "fisico", skill: true, tag: "R" });
    const entries = recaps(world)[0]!.entries;
    expect(entries).toEqual([expect.objectContaining({ tag: "R", hits: 1 })]);
  });
});
