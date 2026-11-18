import { describe, expect, it } from "vitest";
import { HEROES, MINION, SKILLS, TILE_SIZE, levelMultiplier, qBlockedReason, type HeroType } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { createHero } from "./heroLifecycle";
import { LANE } from "./minionLifecycle";
import { castQ } from "./skills";

const Y = LANE.blue.y;
const X = 1500; // meio da lane azul, longe das torres

function hero(world: World, id: string, type: HeroType, team: "blue" | "red", x: number, y = Y) {
  const h = createHero(id, id, team, type, x, y);
  world.state.players.set(id, h);
  return h;
}

function minion(world: World, id: string, team: "blue" | "red", x: number, y = Y) {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = MINION.melee.hp;
  world.state.minions.set(id, m);
  // Sem runtime de IA: o minion fica parado (o sistema de minions ignora quem não tem runtime).
  return m;
}

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity; // números exatos de HP e mana
  return world;
}

describe("uso da Q", () => {
  it("gasta mana, entra em recarga e não pode ser usada de novo antes do tempo", () => {
    const world = setup();
    const m = hero(world, "m", "maga", "blue", X);
    const q = HEROES.maga.q;
    expect(castQ(world, m, { x: X + 200, y: Y })).toBe(true);
    expect(m.mana).toBe(HEROES.maga.mana - q.manaCost);
    expect(m.qReadyAt).toBe(world.state.time + q.cooldownSeconds * 1000);
    expect(qBlockedReason(m, world.state.time)).toBe("cooldown");
    expect(castQ(world, m, { x: X + 200, y: Y })).toBe(false);
    run(world, q.cooldownSeconds * 1000);
    expect(castQ(world, m, { x: X + 200, y: Y })).toBe(true);
  });

  it("sem mana suficiente não usa", () => {
    const world = setup();
    const a = hero(world, "a", "arqueiro", "blue", X);
    a.mana = HEROES.arqueiro.q.manaCost - 1;
    expect(qBlockedReason(a, world.state.time)).toBe("mana");
    expect(castQ(world, a, { x: X + 100, y: Y })).toBe(false);
    expect(a.mana).toBe(HEROES.arqueiro.q.manaCost - 1);
    expect(world.state.projectiles.size).toBe(0);
  });

  it("dano da Q escala com o nível", () => {
    const world = setup();
    const a = hero(world, "a", "arqueiro", "blue", X);
    a.level = 3;
    const e = minion(world, "e", "red", X + 100);
    castQ(world, a, { x: X + 300, y: Y });
    run(world, 500);
    expect(e.hp).toBe(MINION.melee.hp - Math.round(HEROES.arqueiro.q.damage * levelMultiplier(3)));
  });
});

describe("Investida (Cavaleiro)", () => {
  it("avança 150 px e fere uma vez cada inimigo atropelado", () => {
    const world = setup();
    const k = hero(world, "k", "cavaleiro", "blue", X);
    const e1 = minion(world, "e1", "red", X + 60);
    const e2 = hero(world, "e2", "maga", "red", X + 120, Y + 10);
    const ally = minion(world, "ally", "blue", X + 90, Y - 10);
    const far = minion(world, "far", "red", X + 60, Y + 80);
    expect(castQ(world, k, { x: X + 1000, y: Y })).toBe(true);
    run(world, 500);
    // A colisão suave pode empurrar uns pixels ao atravessar os minions.
    expect(Math.abs(k.x - (X + SKILLS.investidaDistance))).toBeLessThanOrEqual(4);
    expect(e1.hp).toBe(MINION.melee.hp - HEROES.cavaleiro.q.damage);
    expect(e2.hp).toBe(e2.maxHp - HEROES.cavaleiro.q.damage);
    expect(ally.hp).toBe(ally.maxHp);
    expect(far.hp).toBe(far.maxHp);
    expect(world.dashes.size).toBe(0);
  });

  it("para antes de entrar na água", () => {
    const world = setup();
    // Ponte nas colunas 48–51; a linha 12 (logo acima da lane) é rio nessas colunas.
    const bridgeX = 49.5 * TILE_SIZE;
    const k = hero(world, "k", "cavaleiro", "blue", bridgeX, 13.6 * TILE_SIZE);
    castQ(world, k, { x: bridgeX, y: 0 });
    run(world, 500);
    expect(world.grid.isBlockedAt(k.x, k.y)).toBe(false);
    expect(k.y).toBeGreaterThan(13 * TILE_SIZE);
  });

  it("cancela o alvo e o caminho, e ignora a investida colado na parede", () => {
    const world = setup();
    const k = hero(world, "k", "cavaleiro", "blue", X);
    k.targetId = "algo";
    world.paths.set("k", [{ x: X - 300, y: Y }]);
    castQ(world, k, { x: X + 200, y: Y });
    expect(k.targetId).toBe("");
    expect(world.paths.has("k")).toBe(false);

    const wall = hero(world, "w", "cavaleiro", "blue", 1.3 * TILE_SIZE, 1.5 * TILE_SIZE); // encostado na borda
    expect(castQ(world, wall, { x: -100, y: 1.5 * TILE_SIZE })).toBe(false);
    expect(wall.mana).toBe(HEROES.cavaleiro.mana);
  });
});

describe("Bola de fogo (Maga)", () => {
  it("explode no ponto e fere em área só os inimigos dentro do raio", () => {
    const world = setup();
    const m = hero(world, "m", "maga", "blue", X);
    const at = { x: X + 300, y: Y };
    const inside = minion(world, "in", "red", at.x + 40, at.y);
    const edge = hero(world, "edge", "cavaleiro", "red", at.x, at.y - SKILLS.fireballRadius - 10);
    const outside = minion(world, "out", "red", at.x + SKILLS.fireballRadius + 30, at.y);
    const ally = minion(world, "ally", "blue", at.x, at.y + 20);
    castQ(world, m, at);
    tick(world);
    expect(inside.hp).toBe(MINION.melee.hp); // ainda voando
    run(world, 1000);
    expect(inside.hp).toBe(MINION.melee.hp - HEROES.maga.q.damage);
    expect(edge.hp).toBe(edge.maxHp - HEROES.maga.q.damage); // pega pela borda do corpo
    expect(outside.hp).toBe(MINION.melee.hp);
    expect(ally.hp).toBe(MINION.melee.hp);
    expect(world.events.some((e) => e.type === "skill" && e.payload.kind === "fireball")).toBe(true);
  });

  it("mirar longe demais limita ao alcance máximo", () => {
    const world = setup();
    const m = hero(world, "m", "maga", "blue", X);
    castQ(world, m, { x: X + 5000, y: Y });
    const p = [...world.state.projectiles.values()][0]!;
    expect(p.targetX).toBeCloseTo(X + SKILLS.fireballCastRange);
  });
});

describe("Flecha perfurante (Arqueiro)", () => {
  it("atravessa todos na linha, até 300 px, sem acertar ninguém duas vezes", () => {
    const world = setup();
    const a = hero(world, "a", "arqueiro", "blue", X);
    const e1 = minion(world, "e1", "red", X + 80);
    const e2 = minion(world, "e2", "red", X + 200, Y + 10);
    const e3 = hero(world, "e3", "maga", "red", X + 280);
    const beyond = minion(world, "beyond", "red", X + SKILLS.arrowLength + 60);
    castQ(world, a, { x: X + 50, y: Y });
    run(world, 1000);
    const dmg = HEROES.arqueiro.q.damage;
    expect(e1.hp).toBe(MINION.melee.hp - dmg);
    expect(e2.hp).toBe(MINION.melee.hp - dmg);
    expect(e3.hp).toBe(e3.maxHp - dmg);
    expect(beyond.hp).toBe(MINION.melee.hp);
    expect(world.state.projectiles.size).toBe(0);
  });

  it("skill não fere torres", () => {
    const world = newWorld({ towers: true });
    const outer = world.state.towers.get("outer_red")!;
    const a = hero(world, "a", "arqueiro", "blue", outer.x - 150, outer.y);
    castQ(world, a, { x: outer.x, y: outer.y });
    run(world, 500);
    expect(outer.hp).toBe(outer.maxHp);
  });
});
