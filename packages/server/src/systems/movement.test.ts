import { describe, expect, it } from "vitest";
import { CollisionGrid, HEROES, TILE_SIZE } from "@moba/shared";
import { Hero, MatchState } from "@moba/shared/schema";
import { createWorld } from "../world";
import { advanceAlongPath, stepWithCollision, updateMovement, updateSteering, type PathTable } from "./movement";

describe("advanceAlongPath", () => {
  it("anda a distância pedida em direção ao primeiro ponto", () => {
    const pos = { x: 0, y: 0 };
    const path = [{ x: 100, y: 0 }];
    expect(advanceAlongPath(pos, path, 30)).toBe(false);
    expect(pos).toEqual({ x: 30, y: 0 });
  });

  it("usa a sobra para seguir ao próximo ponto (faz a curva no mesmo tick)", () => {
    const pos = { x: 0, y: 0 };
    const path = [
      { x: 10, y: 0 },
      { x: 10, y: 100 },
    ];
    advanceAlongPath(pos, path, 30);
    expect(pos).toEqual({ x: 10, y: 20 });
    expect(path).toHaveLength(1);
  });

  it("para exatamente no fim e avisa que acabou", () => {
    const pos = { x: 0, y: 0 };
    const path = [{ x: 5, y: 0 }];
    expect(advanceAlongPath(pos, path, 30)).toBe(true);
    expect(pos).toEqual({ x: 5, y: 0 });
  });
});

describe("updateMovement", () => {
  function setup() {
    const state = new MatchState();
    const hero = new Hero();
    hero.heroType = "cavaleiro";
    state.players.set("a", hero);
    const paths: PathTable = new Map([["a", [{ x: 1000, y: 0 }]]]);
    return { state, hero, paths };
  }

  it("move o herói na velocidade dele", () => {
    const { state, hero, paths } = setup();
    updateMovement(state, paths, 0.5);
    expect(hero.x).toBeCloseTo(HEROES.cavaleiro.speed * 0.5);
  });

  it("herói morto não anda e perde o caminho", () => {
    const { state, hero, paths } = setup();
    hero.dead = true;
    updateMovement(state, paths, 1);
    expect(hero.x).toBe(0);
    expect(paths.size).toBe(0);
  });
});

/** Grid 10×10 livre com uma parede na coluna 5 (x de 160 a 192). */
function walledGrid(): CollisionGrid {
  const blocked = new Uint8Array(100);
  for (let row = 0; row < 10; row++) blocked[row * 10 + 5] = 1;
  return new CollisionGrid(10, 10, TILE_SIZE, blocked);
}

describe("stepWithCollision", () => {
  it("anda livre na direção pedida", () => {
    const pos = { x: 50, y: 50 };
    stepWithCollision(walledGrid(), pos, { x: 1, y: 0 }, 20);
    expect(pos).toEqual({ x: 70, y: 50 });
  });

  it("para antes da parede, com folga", () => {
    const grid = walledGrid();
    const pos = { x: 140, y: 100 };
    for (let i = 0; i < 20; i++) stepWithCollision(grid, pos, { x: 1, y: 0 }, 5);
    expect(pos.x).toBeLessThan(160);
    expect(pos.x).toBeGreaterThanOrEqual(140);
    expect(pos.y).toBe(100);
  });

  it("na diagonal contra a parede, desliza ao longo dela", () => {
    const grid = walledGrid();
    const pos = { x: 145, y: 100 };
    const d = Math.SQRT1_2;
    for (let i = 0; i < 10; i++) stepWithCollision(grid, pos, { x: d, y: d }, 5);
    expect(pos.x).toBeLessThan(160);
    expect(pos.y).toBeGreaterThan(130);
  });

  it("não sai do mapa", () => {
    const pos = { x: 20, y: 20 };
    for (let i = 0; i < 10; i++) stepWithCollision(walledGrid(), pos, { x: -1, y: 0 }, 5);
    expect(pos.x).toBeGreaterThan(0);
  });
});

describe("updateSteering", () => {
  function setup() {
    const state = new MatchState();
    const hero = new Hero();
    hero.id = "a";
    hero.heroType = "cavaleiro";
    hero.x = 50;
    hero.y = 50;
    state.players.set("a", hero);
    const world = createWorld(state, { grid: walledGrid() });
    world.steer.set("a", { x: 0, y: 1 });
    return { world, hero };
  }

  it("anda na direção apertada na velocidade do herói", () => {
    const { world, hero } = setup();
    updateSteering(world, 0.5);
    expect(hero.y).toBeCloseTo(50 + HEROES.cavaleiro.speed * 0.5);
    expect(hero.x).toBe(50);
  });

  it("morto ou atordoado não anda, mas guarda a direção", () => {
    const { world, hero } = setup();
    hero.dead = true;
    updateSteering(world, 0.5);
    expect(hero.y).toBe(50);
    hero.dead = false;
    hero.stunUntil = 1000;
    updateSteering(world, 0.5);
    expect(hero.y).toBe(50);
    expect(world.steer.has("a")).toBe(true);
    hero.stunUntil = 0;
    updateSteering(world, 0.1);
    expect(hero.y).toBeGreaterThan(50);
  });

  it("no meio de um deslocamento, quem move é o deslocamento", () => {
    const { world, hero } = setup();
    world.dashes.set("a", { end: { x: 50, y: 50 }, speed: 0, damage: 0, hitIds: new Set() });
    updateSteering(world, 0.5);
    expect(hero.y).toBe(50);
  });

  it("esquece a direção de herói que saiu da partida", () => {
    const { world } = setup();
    world.state.players.delete("a");
    updateSteering(world, 0.1);
    expect(world.steer.size).toBe(0);
  });
});
