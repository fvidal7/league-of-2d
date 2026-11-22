// Mecânicas que fazem a partida acabar: super minions, respawn que cresce com o relógio,
// Bênção do Ciclope empurrando e melhorias de item.

import { describe, expect, it } from "vitest";
import { GOLD, ITEMS, MINION, MONSTER, RESPAWN, WAVE, buyBlockedReason, getSpawnPoint, laneMap, minionPower } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld } from "../testing/world";
import type { World } from "../world";
import { applyDamage } from "./damage";
import { createHero, respawnSeconds, updateRegen } from "./heroLifecycle";
import { damageMultiplier } from "./heroStats";
import { spawnWave, updateWaves } from "./minionLifecycle";
import { LANE } from "../testing/world";
import { paceSummary } from "./pace";
import { buyItem } from "./shop";

function minionsOf(world: World, team: string): Minion[] {
  return [...world.state.minions.values()].filter((m) => m.team === team);
}

describe("super minions", () => {
  it("só vêm na onda do time que derrubou a torre interna inimiga", () => {
    const world = newWorld({ towers: true });
    spawnWave(world, "blue");
    expect(minionsOf(world, "blue").some((m) => m.kind === "super")).toBe(false);

    world.state.towers.get("inner_red")!.dead = true;
    world.state.minions.clear();
    spawnWave(world, "blue");
    spawnWave(world, "red");
    const supers = minionsOf(world, "blue").filter((m) => m.kind === "super");
    expect(supers).toHaveLength(WAVE.super);
    expect(supers[0]!.maxHp).toBe(MINION.super.hp);
    expect(minionsOf(world, "blue")).toHaveLength(WAVE.super + WAVE.melee + WAVE.ranged);
    expect(minionsOf(world, "red").some((m) => m.kind === "super")).toBe(false);
  });

  it("o último golpe num super minion dá mais ouro", () => {
    const world = newWorld({ towers: true });
    world.state.towers.get("inner_blue")!.dead = true;
    spawnWave(world, "red");
    const sup = minionsOf(world, "red").find((m) => m.kind === "super")!;
    const hero = createHero("a", "A", "blue", "arqueiro", sup.x - 100, sup.y);
    world.state.players.set("a", hero);
    applyDamage(world, sup, 99999, "a", { type: "verdadeiro" });
    expect(hero.gold).toBe(GOLD.superMinionLastHit);
  });
});

describe("ritmo da lane", () => {
  it("minions nascem mais fortes com o tempo, até o limite", () => {
    expect(minionPower(0)).toBe(1);
    expect(minionPower(10 * 60_000)).toBeCloseTo(1 + 10 * WAVE.powerPerMinute);
    expect(minionPower(120 * 60_000)).toBe(1 + WAVE.maxPower);

    const world = newWorld({ towers: true });
    world.state.time = 5 * 60_000;
    spawnWave(world, "blue");
    const melee = minionsOf(world, "blue").find((m) => m.kind === "melee")!;
    expect(melee.maxHp).toBe(Math.round(MINION.melee.hp * minionPower(5 * 60_000)));
    expect(world.minions.get(melee.id)!.power).toBeCloseTo(minionPower(5 * 60_000));
  });

  it("na virada os dois times ganham super minions, com aviso uma vez só", () => {
    const world = newWorld({ towers: true });
    world.state.time = WAVE.superForAllMinutes * 60_000;
    world.nextWaveAt = world.state.time;
    updateWaves(world);
    for (const team of ["blue", "red"]) {
      expect(minionsOf(world, team).filter((m) => m.kind === "super")).toHaveLength(WAVE.super);
    }
    expect(world.events.filter((e) => e.type === "lateWaves")).toHaveLength(1);
    world.state.time = world.nextWaveAt;
    updateWaves(world);
    expect(world.events.filter((e) => e.type === "lateWaves")).toHaveLength(1);
  });
});

describe("ouro passivo", () => {
  it("a fração acumula e o herói só recebe moedas inteiras", () => {
    const world = newWorld();
    const hero = createHero("a", "A", "blue", "arqueiro", 0, 0);
    world.state.players.set("a", hero);
    for (let s = 0; s < 10; s++) {
      world.state.time = s * 1000;
      updateRegen(world);
      expect(Number.isInteger(hero.gold)).toBe(true);
    }
    expect(hero.gold).toBe(Math.floor(10 * GOLD.passivePerSecond));
  });
});

describe("resumo de ritmo", () => {
  it("diz formato e mapa, duração, vencedor e quando cada torre caiu", () => {
    const world = newWorld();
    world.state.time = 10 * 60_000 + 5_000;
    world.state.winner = "blue";
    const line = paceSummary(world.state, [{ towerId: "outer_red", time: 4 * 60_000 }]);
    expect(line).toContain("2v2 lane1");
    expect(line).toContain("duração 10:05");
    expect(line).toContain("vencedor blue");
    expect(line).toContain("outer_red 4:00");
  });
});

describe("respawn", () => {
  it("no começo depende só do nível; depois cresce com o relógio até o máximo", () => {
    const early = respawnSeconds(8, (RESPAWN.lateStartMinutes - 1) * 60_000);
    expect(early).toBe(RESPAWN.baseSeconds + RESPAWN.perLevelSeconds * 8);
    const late = respawnSeconds(8, (RESPAWN.lateStartMinutes + 10) * 60_000);
    expect(late).toBeCloseTo(early + RESPAWN.perLateMinuteSeconds * 10);
    expect(respawnSeconds(8, 120 * 60_000)).toBe(RESPAWN.maxSeconds);
  });
});

describe("Bênção do Ciclope empurrando", () => {
  it("vale mais contra torres e nexus", () => {
    const hero = createHero("a", "A", "blue", "arqueiro", 0, 0);
    hero.epicBuffUntil = 10_000;
    expect(damageMultiplier(hero, 0)).toBeCloseTo(1 + MONSTER.buffDamage);
    expect(damageMultiplier(hero, 0, true)).toBeCloseTo(1 + MONSTER.buffStructureDamage);
    expect(damageMultiplier(hero, 10_000, true)).toBe(1);
  });

  it("minion perto de um aliado com a Bênção leva menos dano", () => {
    const world = newWorld();
    const y = LANE.blue.y;
    const hero = createHero("a", "A", "blue", "cavaleiro", 1000, y);
    hero.epicBuffUntil = 10_000;
    world.state.players.set("a", hero);
    const near = new Minion();
    Object.assign(near, { id: "n", team: "blue", kind: "melee", x: 1100, y, hp: 300, maxHp: 300 });
    const far = new Minion();
    Object.assign(far, { id: "f", team: "blue", kind: "melee", x: 1000 + MONSTER.buffMinionRadius + 50, y, hp: 300, maxHp: 300 });
    world.state.minions.set("n", near);
    world.state.minions.set("f", far);

    applyDamage(world, near, 100, "x", { type: "verdadeiro" });
    applyDamage(world, far, 100, "x", { type: "verdadeiro" });
    expect(near.hp).toBe(300 - Math.round(100 * (1 - MONSTER.buffMinionDamageTaken)));
    expect(far.hp).toBe(200);
  });
});

describe("melhorias de item", () => {
  const BASE = getSpawnPoint(laneMap, "blue");

  function setup(items: string[]) {
    const world = newWorld();
    const hero = createHero("a", "A", "blue", "cavaleiro", BASE.x, BASE.y);
    hero.gold = 5000;
    hero.items.push(...items);
    world.state.players.set("a", hero);
    return { world, hero };
  }

  it("com os espaços cheios troca o item de origem pagando só a diferença", () => {
    const { world, hero } = setup(["botas", "machado", "colete", "arcoCurto"]);
    expect(buyItem(world, hero, "carrasco")).toBe(true);
    expect([...hero.items]).toEqual(["botas", "carrasco", "colete", "arcoCurto"]);
    expect(hero.gold).toBe(5000 - (ITEMS.carrasco.cost - ITEMS.machado.cost));
  });

  it("sem o item de origem paga o preço cheio e precisa de espaço livre", () => {
    const { world, hero } = setup(["botas"]);
    expect(buyItem(world, hero, "carrasco")).toBe(true);
    expect(hero.gold).toBe(5000 - ITEMS.carrasco.cost);

    const full = setup(["botas", "colete", "arcoCurto", "pingente"]);
    expect(buyBlockedReason(full.world.map, full.hero, "carrasco")).toBe("full");
  });
});
