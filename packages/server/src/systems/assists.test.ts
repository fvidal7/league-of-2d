import { describe, expect, it } from "vitest";
import { ASSIST, GOLD, XP, type ServerEvents } from "@moba/shared";
import { LANE, newWorld } from "../testing/world";
import type { World } from "../world";
import { applyDamage, healHero } from "./damage";
import { heroKillXp } from "./rewards";
import { createHero } from "./heroLifecycle";
import { shield } from "./status";

const Y = LANE.blue.y;
const X = 1500;

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity;
  const add = (id: string, team: "blue" | "red", x = X) => {
    const h = createHero(id, id, team, "cavaleiro", x, Y);
    h.maxHp = h.hp = 1000;
    world.state.players.set(id, h);
    return h;
  };
  // Azul: a (quem abate), b e c (aliados). Vermelho: v (vítima) e w.
  return { world, a: add("a", "blue"), b: add("b", "blue"), c: add("c", "blue"), v: add("v", "red", X + 100), w: add("w", "red") };
}

function hit(world: World, targetId: string, sourceId: string, amount = 100) {
  applyDamage(world, world.state.players.get(targetId)!, amount, sourceId, { type: "verdadeiro" });
}

function lastKill(world: World): ServerEvents["kill"] {
  const kills = world.events.filter((e) => e.type === "kill");
  return kills[kills.length - 1]!.payload as ServerEvents["kill"];
}

describe("assistências", () => {
  it("quem bateu na vítima dentro da janela ganha assistência; antes dela, não", () => {
    const { world, a, b, c, v } = setup();
    world.state.time = 1000;
    hit(world, "v", "c"); // fora da janela quando ela morrer
    world.state.time += (ASSIST.windowSeconds + 1) * 1000;
    hit(world, "v", "b");
    world.state.time += 2000;
    hit(world, "v", "a", 10_000);

    expect(v.dead).toBe(true);
    expect(lastKill(world)).toMatchObject({ killerId: "a", assistIds: ["b"], assistGold: ASSIST.goldPool });
    expect(a.kills).toBe(1);
    expect(a.assists).toBe(0);
    expect(b.assists).toBe(1);
    expect(c.assists).toBe(0);
  });

  it("os assistentes dividem o ouro; o XP vai para cada um perto e vivo", () => {
    const { world, a, b, c, v } = setup();
    c.x = v.x + XP.shareRadius + 200; // longe: ganha o ouro, não o XP
    const gold = { a: a.gold, b: b.gold, c: c.gold };
    world.state.time = 5000;
    hit(world, "v", "b");
    hit(world, "v", "c");
    hit(world, "v", "a", 10_000);

    const share = Math.round(ASSIST.goldPool / 2);
    expect(lastKill(world).assistIds.sort()).toEqual(["b", "c"]);
    expect(lastKill(world).assistGold).toBe(share);
    expect(a.gold - gold.a).toBe(GOLD.heroKill);
    expect(b.gold - gold.b).toBe(share);
    expect(c.gold - gold.c).toBe(share);
    expect(a.xp).toBe(heroKillXp(v.level));
    expect(b.xp).toBe(Math.round(heroKillXp(v.level) * ASSIST.xpFraction));
    expect(c.xp).toBe(0);
  });

  it("curar ou dar escudo em quem abateu dá assistência; em outro aliado, não", () => {
    const { world, a, b, c } = setup();
    world.state.time = 5000;
    a.hp = 500;
    healHero(world, a, 100, "b");
    shield(world, c, 100, 3, "c"); // escudo nele mesmo não conta
    hit(world, "v", "a", 10_000);
    expect(lastKill(world).assistIds).toEqual(["b"]);

    const v2 = createHero("v2", "v2", "red", "cavaleiro", X, Y);
    world.state.players.set("v2", v2);
    world.state.time += 1000;
    shield(world, a, 100, 3, "c");
    hit(world, "v2", "a", 10_000);
    expect(lastKill(world).assistIds.sort()).toEqual(["b", "c"]);
  });

  it("a cura que a vítima recebeu de um aliado dela não dá assistência a ninguém", () => {
    const { world, w, v } = setup();
    world.state.time = 5000;
    v.hp = 500;
    healHero(world, v, 100, w.id);
    hit(world, "v", "a", 10_000);
    expect(lastKill(world).assistIds).toEqual([]);
    expect(w.assists).toBe(0);
  });

  it("abate da torre vai para o último herói inimigo que bateu na vítima (abate roubado)", () => {
    const { world, a, b, v } = setup();
    world.state.time = 5000;
    hit(world, "v", "a");
    world.state.time += 500;
    hit(world, "v", "b");
    world.state.time += 500;
    const killsBefore = world.state.killsBlue;
    hit(world, "v", "outer_red_torre_qualquer", 10_000);

    expect(v.dead).toBe(true);
    expect(lastKill(world)).toMatchObject({ killerId: "b", assistIds: ["a"] });
    expect(b.kills).toBe(1);
    expect(a.assists).toBe(1);
    expect(world.state.killsBlue).toBe(killsBefore + 1);
  });

  it("morte para torre sem herói inimigo batendo há pouco fica com a torre", () => {
    const { world, a, v } = setup();
    world.state.time = 1000;
    hit(world, "v", "a");
    world.state.time += (ASSIST.windowSeconds + 1) * 1000;
    hit(world, "v", "torre", 10_000);

    expect(lastKill(world)).toMatchObject({ killerId: "torre", assistIds: [], assistGold: 0 });
    expect(a.kills).toBe(0);
    expect(v.dead).toBe(true);
  });
});
