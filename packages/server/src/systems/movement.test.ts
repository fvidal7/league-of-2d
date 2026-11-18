import { describe, expect, it } from "vitest";
import { HEROES } from "@moba/shared";
import { Hero, MatchState } from "@moba/shared/schema";
import { advanceAlongPath, updateMovement, type PathTable } from "./movement";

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
