import { describe, expect, it } from "vitest";
import { GOLD, KILL_STREAK, killBounty, type ServerEvents } from "@moba/shared";
import { LANE, newWorld, run } from "../testing/world";
import type { World } from "../world";
import { createHero, killHero } from "./heroLifecycle";

const Y = LANE.blue.y;

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity; // sem ouro passivo, só o dos abates
  const add = (id: string, team: "blue" | "red") => {
    const h = createHero(id, id, team, "cavaleiro", 1500, Y);
    world.state.players.set(id, h);
    return h;
  };
  return { world, a: add("a", "blue"), b: add("b", "red"), c: add("c", "red"), d: add("d", "red") };
}

/** Último evento de abate. */
function lastKill(world: World): ServerEvents["kill"] {
  const kills = world.events.filter((e) => e.type === "kill");
  return kills[kills.length - 1]!.payload as ServerEvents["kill"];
}

function revive(...heroes: { dead: boolean; hp: number; maxHp: number }[]) {
  for (const h of heroes) {
    h.dead = false;
    h.hp = h.maxHp;
  }
}

describe("recompensa por sequência", () => {
  it("cresce a cada abate além do primeiro, até o máximo", () => {
    expect(killBounty(0)).toBe(0);
    expect(killBounty(1)).toBe(0);
    expect(killBounty(2)).toBe(KILL_STREAK.bountyPerKill);
    expect(killBounty(3)).toBe(KILL_STREAK.bountyPerKill * 2);
    expect(killBounty(99)).toBe(KILL_STREAK.bountyMax);
  });

  it("a sequência sobe com os abates e zera ao morrer; quem encerra ganha a recompensa", () => {
    const { world, a, b, c, d } = setup();
    killHero(world, b, "a");
    killHero(world, c, "a");
    killHero(world, d, "a");
    expect(a.streak).toBe(3);
    revive(b);
    const before = b.gold;
    killHero(world, a, "b");
    expect(a.streak).toBe(0);
    expect(b.gold - before).toBe(GOLD.heroKill + killBounty(3));
    expect(lastKill(world)).toMatchObject({ killerId: "b", victimId: "a", bounty: killBounty(3), victimStreak: 3, streak: 1 });
  });

  it("morrer para torre ou minion zera a sequência sem recompensa", () => {
    const { world, a, b, c } = setup();
    killHero(world, b, "a");
    killHero(world, c, "a");
    killHero(world, a, "torre_qualquer");
    expect(a.streak).toBe(0);
    expect(lastKill(world)).toMatchObject({ multi: 0, bounty: 0, victimStreak: 2 });
  });
});

describe("abates seguidos", () => {
  it("conta duplo, triplo... com até a janela entre um e outro", () => {
    const { world, b, c, d } = setup();
    killHero(world, b, "a");
    expect(lastKill(world).multi).toBe(1);
    run(world, KILL_STREAK.multiKillWindowMs - 100);
    killHero(world, c, "a");
    expect(lastKill(world).multi).toBe(2);
    run(world, KILL_STREAK.multiKillWindowMs - 100);
    killHero(world, d, "a");
    expect(lastKill(world).multi).toBe(3);
  });

  it("passou da janela, recomeça do 1", () => {
    const { world, b, c } = setup();
    killHero(world, b, "a");
    run(world, KILL_STREAK.multiKillWindowMs + 100);
    killHero(world, c, "a");
    expect(lastKill(world).multi).toBe(1);
  });
});
