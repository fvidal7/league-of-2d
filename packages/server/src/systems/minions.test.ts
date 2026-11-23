import { describe, expect, it } from "vitest";
import { GOLD, HEROES, MINION, WAVE, XP, levelMultiplier, xpToNextLevel } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { chooseMinionTarget } from "./minionAI";
import { spawnWave } from "./minionLifecycle";
import { LANE } from "../testing/world";
import { grantXp } from "./rewards";
import { updateSeparation } from "./separation";

const LANE_Y = LANE.blue.y;

function addMinion(world: World, id: string, team: "blue" | "red", x: number, y = LANE_Y, kind = "melee"): Minion {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = kind;
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = kind === "ranged" ? MINION.ranged.hp : MINION.melee.hp;
  world.state.minions.set(id, m);
  world.minions.set(id, { nextAttackAt: 0, repathAt: 0, laneOffset: 0, mode: "lane" });
  return m;
}

function minionsOf(world: World, team: string): Minion[] {
  return [...world.state.minions.values()].filter((m) => m.team === team);
}

describe("ondas", () => {
  it("primeira onda no tempo certo e depois a cada intervalo, 3+2 por time", () => {
    const world = newWorld({ waves: true });
    run(world, WAVE.firstWaveSeconds * 1000 - 100);
    expect(world.state.minions.size).toBe(0);
    run(world, 200);
    for (const team of ["blue", "red"]) {
      const kinds = minionsOf(world, team).map((m) => m.kind);
      expect(kinds.filter((k) => k === "melee")).toHaveLength(WAVE.melee);
      expect(kinds.filter((k) => k === "ranged")).toHaveLength(WAVE.ranged);
    }
    world.state.minions.clear(); // tira a primeira onda para contar só a próxima
    world.minions.clear();
    run(world, WAVE.intervalSeconds * 1000);
    expect(world.state.minions.size).toBe(2 * (WAVE.melee + WAVE.ranged));
  });

  it("a onda azul anda pela lane em direção à base vermelha", () => {
    const world = newWorld();
    spawnWave(world, "blue");
    const before = minionsOf(world, "blue").map((m) => m.x);
    run(world, 3000);
    const after = minionsOf(world, "blue").map((m) => m.x);
    after.forEach((x, i) => expect(x).toBeGreaterThan(before[i]! + 200));
    for (const m of minionsOf(world, "blue")) expect(Math.abs(m.y - LANE_Y)).toBeLessThanOrEqual(MINION.laneSpread + 15);
  });
});

describe("combate dos minions", () => {
  it("ondas que se encontram brigam até um lado acabar", () => {
    const world = newWorld();
    addMinion(world, "b1", "blue", 1500);
    addMinion(world, "r1", "red", 1600);
    run(world, 1500);
    const b1 = world.state.minions.get("b1");
    const r1 = world.state.minions.get("r1");
    expect(b1?.targetId).toBe("r1");
    expect(r1?.targetId).toBe("b1");
    expect(b1!.hp).toBeLessThan(MINION.melee.hp);
    run(world, 30_000);
    expect(world.state.minions.size).toBeLessThanOrEqual(1);
  });

  it("prefere minion a herói", () => {
    const world = newWorld();
    const m = addMinion(world, "b1", "blue", 1500);
    world.state.players.set("h", createHero("h", "H", "red", "cavaleiro", 1560, LANE_Y));
    addMinion(world, "r1", "red", 1650);
    expect(chooseMinionTarget(world, m)?.id).toBe("r1");
  });

  it("troca para o herói que atacou um herói aliado por perto", () => {
    const world = newWorld();
    const m = addMinion(world, "b1", "blue", 1500);
    addMinion(world, "r1", "red", 1600);
    const ally = createHero("ally", "Aliado", "blue", "maga", 1520, LANE_Y + 40);
    const enemy = createHero("enemy", "Inimigo", "red", "cavaleiro", 1560, LANE_Y + 40);
    world.state.players.set("ally", ally);
    world.state.players.set("enemy", enemy);
    tick(world);
    applyDamage(world, ally, 10, "enemy", { type: "verdadeiro" });
    expect(chooseMinionTarget(world, m)?.id).toBe("enemy");
  });

  it("volta para a lane quando o alvo foge para longe", () => {
    const world = newWorld();
    const m = addMinion(world, "b1", "blue", 1500);
    const hero = createHero("h", "H", "red", "cavaleiro", 1600, LANE_Y);
    world.state.players.set("h", hero);
    tick(world);
    expect(m.targetId).toBe("h");
    hero.x = 1500 + MINION.leashRadius + 100;
    tick(world);
    expect(m.targetId).toBe("");
  });

  it("troca o herói perseguido por um minion inimigo que entra no raio", () => {
    const world = newWorld();
    const m = addMinion(world, "b1", "blue", 1500);
    world.state.players.set("h", createHero("h", "H", "red", "cavaleiro", 1600, LANE_Y));
    tick(world);
    expect(m.targetId).toBe("h");
    // O herói se esconde atrás de um minion do próprio time.
    addMinion(world, "r1", "red", m.x + 120);
    tick(world);
    expect(m.targetId).toBe("r1");
  });

  it("persegue um herói só por uma distância curta e depois volta para a lane", () => {
    const world = newWorld();
    // Trecho da lane sem arbusto por perto (num arbusto o herói sumiria e o minion largaria antes).
    const m = addMinion(world, "b1", "blue", 900);
    const hero = createHero("h", "H", "red", "cavaleiro", 1000, LANE_Y + 60);
    world.state.players.set("h", hero);
    tick(world);
    expect(m.targetId).toBe("h");
    const start = { x: m.x, y: m.y };
    // O herói foge, sempre um pouco à frente do minion, até ele desistir.
    let ticks = 0;
    while (m.targetId === "h" && ticks < 100) {
      hero.x = m.x + 60;
      hero.y = m.y - 60;
      tick(world);
      ticks++;
      expect(hero.hidden).toBe(false);
    }
    expect(m.targetId).toBe("");
    expect(Math.hypot(m.x - start.x, m.y - start.y)).toBeLessThanOrEqual(MINION.heroChaseDistance + 10);
    // Mesmo com o herói ainda perto, ignora ele por um tempo e segue a lane.
    run(world, MINION.heroGiveUpMs - 500);
    expect(m.targetId).toBe("");
  });

  it("não dá para puxar o minion para dentro da selva aos poucos", () => {
    const world = newWorld();
    const m = addMinion(world, "b1", "blue", 900);
    const hero = createHero("h", "H", "red", "cavaleiro", 900, LANE_Y - 150);
    world.state.players.set("h", hero);
    // O herói fica sempre um pouco para fora da lane, no raio de aggro do minion, por 15 s.
    let farthest = 0;
    for (let i = 0; i < 300; i++) {
      hero.x = m.x;
      hero.y = m.y - 150;
      hero.hp = hero.maxHp;
      tick(world);
      farthest = Math.max(farthest, LANE_Y - m.y);
    }
    expect(farthest).toBeLessThanOrEqual(MINION.heroLaneLeash);
  });

  it("torre prioriza minion em vez de herói", () => {
    const world = newWorld({ towers: true });
    const outer = world.state.towers.get("outer_red")!;
    world.state.players.set("h", createHero("h", "H", "blue", "cavaleiro", outer.x - 80, outer.y));
    addMinion(world, "b1", "blue", outer.x - 200);
    tick(world);
    expect(outer.targetId).toBe("b1");
  });
});

describe("ouro e XP", () => {
  it("last hit de herói dá ouro cheio; quem está perto ganha uma parte; XP é dividido", () => {
    const world = newWorld();
    const m = addMinion(world, "r1", "red", 1500);
    const a = createHero("a", "A", "blue", "cavaleiro", 1450, LANE_Y);
    const b = createHero("b", "B", "blue", "maga", 1400, LANE_Y + 60);
    const far = createHero("far", "Longe", "blue", "maga", 1500 - XP.shareRadius - 50, LANE_Y);
    [a, b, far].forEach((h) => world.state.players.set(h.id, h));

    applyDamage(world, m, 9999, "a", { type: "verdadeiro" });
    expect(world.state.minions.has("r1")).toBe(false);
    expect(a.gold).toBe(GOLD.minionLastHit);
    expect(b.gold).toBe(Math.round(GOLD.minionLastHit * GOLD.minionShare));
    expect(far.gold).toBe(0);
    expect(a.xp).toBe(XP.minionMelee / 2);
    expect(b.xp).toBe(XP.minionMelee / 2);
    expect(far.xp).toBe(0);
    expect(world.events.some((e) => e.type === "reward" && e.payload.heroId === "a")).toBe(true);
    // A parte de quem estava perto não vira número flutuante.
    expect(world.events.some((e) => e.type === "reward" && e.payload.heroId === "b")).toBe(false);
  });

  it("minion morto por torre ou minion dá só a parte do ouro (e XP) a quem está perto, vivo", () => {
    const world = newWorld();
    const m = addMinion(world, "r1", "red", 1500);
    const a = createHero("a", "A", "blue", "cavaleiro", 1450, LANE_Y);
    const dead = createHero("d", "Morto", "blue", "maga", 1460, LANE_Y);
    dead.dead = true;
    world.state.players.set("a", a);
    world.state.players.set("d", dead);
    applyDamage(world, m, 9999, "outer_blue", { type: "verdadeiro" });
    expect(a.gold).toBe(Math.round(GOLD.minionLastHit * GOLD.minionShare));
    expect(a.xp).toBe(XP.minionMelee);
    expect(dead.gold).toBe(0);
  });

  it("sobe de nível quando completa o XP do nível, com mais HP e dano, até o nível máximo", () => {
    const hero = createHero("a", "A", "blue", "cavaleiro", 0, 0);
    hero.hp = 600;
    grantXp(hero, 130);
    expect(hero.level).toBe(2);
    expect(hero.xp).toBe(30);
    expect(hero.maxHp).toBe(Math.round(HEROES.cavaleiro.hp * levelMultiplier(2)));
    expect(hero.hp).toBe(600 + (hero.maxHp - HEROES.cavaleiro.hp));
    // Cada nível pede mais XP que o anterior.
    expect(xpToNextLevel(2)).toBe(XP.firstLevel + XP.perLevelIncrease);
    grantXp(hero, xpToNextLevel(2) - 31);
    expect(hero.level).toBe(2);
    grantXp(hero, 1);
    expect(hero.level).toBe(3);
    expect(hero.xp).toBe(0);
    grantXp(hero, 10_000);
    expect(hero.level).toBe(XP.maxLevel);
    expect(hero.xp).toBe(0);
  });
});

describe("separação", () => {
  it("afasta unidades sobrepostas até não se sobreporem", () => {
    const world = newWorld();
    const a = addMinion(world, "a", "blue", 1500);
    const b = addMinion(world, "b", "blue", 1500);
    for (let i = 0; i < 20; i++) updateSeparation(world);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(19);
  });

  it("não empurra ninguém para dentro da água", () => {
    const world = newWorld();
    // Ponte: tiles 48–51, rio acima e abaixo da lane.
    const top = (13 + 0.2) * 32;
    const a = addMinion(world, "a", "blue", 49.5 * 32, top);
    addMinion(world, "b", "blue", 49.5 * 32, top + 4);
    for (let i = 0; i < 20; i++) updateSeparation(world);
    expect(world.grid.isBlockedAt(a.x, a.y)).toBe(false);
  });
});
