import { describe, expect, it } from "vitest";
import { ATTACK_MOVE, MINION } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run } from "../testing/world";
import type { World } from "../world";
import { startAttackMove } from "./attackMove";
import { createHero } from "./heroLifecycle";
import { LANE } from "./minionLifecycle";

const Y = LANE.blue.y;

function addMinion(world: World, id: string, team: "blue" | "red", x: number): Minion {
  const m = new Minion();
  Object.assign(m, { id, team, kind: "melee", x, y: Y, hp: MINION.melee.hp, maxHp: MINION.melee.hp });
  world.state.minions.set(id, m);
  // Parado: sem runtime o minion não anda nem ataca.
  return m;
}

function setup() {
  const world = newWorld();
  const hero = createHero("a", "A", "blue", "arqueiro", 1000, Y);
  world.state.players.set("a", hero);
  return { world, hero };
}

describe("ataque-movimento", () => {
  it("sem inimigos anda até o ponto e termina ao chegar", () => {
    const { world, hero } = setup();
    startAttackMove(world, hero, { x: 1300, y: Y });
    run(world, 4000);
    expect(Math.abs(hero.x - 1300)).toBeLessThan(20);
    expect(world.attackMoves.has("a")).toBe(false);
  });

  it("ataca o inimigo que aparece no caminho e depois volta a andar até o ponto", () => {
    const { world, hero } = setup();
    const m = addMinion(world, "r1", "red", 1250);
    m.hp = 1;
    startAttackMove(world, hero, { x: 1600, y: Y });
    run(world, 300);
    expect(hero.targetId).toBe("r1");
    run(world, 1500);
    expect(world.state.minions.has("r1")).toBe(false);
    run(world, 5000);
    expect(Math.abs(hero.x - 1600)).toBeLessThan(20);
    expect(world.attackMoves.has("a")).toBe(false);
  });

  it("escolhe o inimigo mais próximo e ignora monstros neutros e aliados", () => {
    const { world, hero } = setup();
    addMinion(world, "ally", "blue", 1030);
    addMinion(world, "far", "red", 1000 + ATTACK_MOVE.acquireRadius - 10);
    addMinion(world, "near", "red", 1100);
    startAttackMove(world, hero, { x: 1600, y: Y });
    run(world, 50);
    expect(hero.targetId).toBe("near");
  });

  it("acaba quando o herói morre", () => {
    const { world, hero } = setup();
    startAttackMove(world, hero, { x: 1600, y: Y });
    hero.dead = true;
    hero.respawnAt = Infinity; // sem isso renasceria no mesmo tick
    run(world, 50);
    expect(world.attackMoves.has("a")).toBe(false);
  });
});
