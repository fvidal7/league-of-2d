import { describe, expect, it } from "vitest";
import { MINION } from "@moba/shared";
import { MatchState, Minion } from "@moba/shared/schema";
import { newWorld, tick } from "../testing/world";
import { createWorld, type World } from "../world";
import { applyDamage, healHero } from "./damage";
import { createHero, killHero, updateRespawn } from "./heroLifecycle";
import { fillWithBots, startMatch } from "./lobby";
import { statsSnapshot } from "./matchStats";
import { shield } from "./status";

const Y = 480;

function setup() {
  const world = newWorld({ towers: true, monsters: true });
  world.random = () => 0.99; // sem crítico
  const ana = createHero("ana", "Ana", "blue", "monge", 1000, Y);
  const bia = createHero("bia", "Bia", "blue", "cavaleiro", 1040, Y);
  const red = createHero("red", "Red", "red", "ninja", 1080, Y);
  for (const h of [ana, bia, red]) world.state.players.set(h.id, h);
  return { world, ana, bia, red };
}

function minion(world: World, id: string, team: "blue" | "red", x: number): Minion {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.x = x;
  m.y = Y;
  m.hp = m.maxHp = MINION.melee.hp;
  world.state.minions.set(id, m);
  return m;
}

describe("estatísticas da partida", () => {
  it("dano em herói, em estrutura e em minion, e o recebido (com o escudo)", () => {
    const { world, ana, red } = setup();
    shield(world, red, 30, 3);
    applyDamage(world, red, 100, ana.id, { type: "verdadeiro" });
    applyDamage(world, world.state.towers.get("outer_red")!, 50, ana.id, { type: "verdadeiro" });
    applyDamage(world, minion(world, "m1", "red", 1200), 40, ana.id, { type: "verdadeiro" });
    // Golpe de minion: entra no recebido, não no dano de ninguém.
    applyDamage(world, ana, 20, "m1", { type: "verdadeiro" });

    const a = statsSnapshot(world, ana.id);
    expect(a).toMatchObject({ damageToHeroes: 100, damageToStructures: 50, damageToUnits: 40, damageTaken: 20 });
    expect(statsSnapshot(world, red.id).damageTaken).toBe(100);
  });

  it("cura separada entre aliados e ele mesmo, só o que entrou", () => {
    const { world, ana, bia } = setup();
    bia.hp = bia.maxHp - 30;
    ana.hp = ana.maxHp - 100;
    healHero(world, bia, 80, ana.id); // só cabem 30
    healHero(world, ana, 50, ana.id);
    expect(statsSnapshot(world, ana.id)).toMatchObject({ healAllies: 30, healSelf: 50 });
  });

  it("escudo dado a aliados e a si mesmo; sem dono não conta", () => {
    const { world, ana, bia } = setup();
    shield(world, bia, 100, 3, ana.id);
    shield(world, ana, 60, 3, ana.id);
    shield(world, bia, 500, 3);
    expect(statsSnapshot(world, ana.id)).toMatchObject({ shieldAllies: 100, shieldSelf: 60 });
  });

  it("últimos golpes em minions e monstros contam no estado; os da torre não", () => {
    const { world, ana } = setup();
    applyDamage(world, minion(world, "m1", "red", 1200), 9999, ana.id, { type: "verdadeiro" });
    applyDamage(world, minion(world, "m2", "red", 1200), 9999, "outer_blue", { type: "verdadeiro" });
    const cogumelo = [...world.state.monsters.values()].find((m) => m.kind === "cogumelo")!;
    cogumelo.dead = false;
    cogumelo.hp = 10;
    applyDamage(world, cogumelo, 9999, ana.id, { type: "verdadeiro" });
    expect(statsSnapshot(world, ana.id)).toMatchObject({ minionKills: 1, monsterKills: 1 });
    expect(ana.cs).toBe(2);
  });

  it("tempo morto: soma a cada renascer e conta até agora quem ainda está morto", () => {
    const { world, ana, red } = setup();
    world.state.time = 10_000;
    killHero(world, ana, red.id);
    world.state.time = ana.respawnAt;
    updateRespawn(world);
    expect(ana.dead).toBe(false);
    const first = statsSnapshot(world, ana.id).deadMs;
    expect(first).toBeGreaterThan(0);

    world.state.time = 100_000;
    killHero(world, ana, red.id);
    world.state.time = 103_000;
    expect(statsSnapshot(world, ana.id).deadMs).toBe(first + 3_000);
  });

  it("numa partida de bots a soma bate com os eventos hit e heal", () => {
    const state = new MatchState();
    state.teamSize = 2;
    const world = createWorld(state);
    fillWithBots(world, { devSolo: true }, "monge");
    startMatch(world);
    const dealt = new Map<string, number>();
    const taken = new Map<string, number>();
    const healed = new Map<string, number>();
    const add = (m: Map<string, number>, id: string, v: number) => m.set(id, (m.get(id) ?? 0) + v);
    for (let t = 0; t < 3 * 60_000; t += 50) {
      tick(world);
      for (const e of world.events) {
        if (e.type === "hit") {
          if (state.players.has(e.payload.sourceId)) add(dealt, e.payload.sourceId, e.payload.amount);
          if (state.players.has(e.payload.targetId)) add(taken, e.payload.targetId, e.payload.amount);
        } else if (e.type === "heal" && state.players.has(e.payload.sourceId)) {
          add(healed, e.payload.sourceId, e.payload.amount);
        }
      }
      world.events.length = 0;
    }
    let anyDamage = 0;
    for (const hero of state.players.values()) {
      const s = statsSnapshot(world, hero.id);
      const out = s.damageToHeroes + s.damageToStructures + s.damageToUnits;
      expect(out).toBe(dealt.get(hero.id) ?? 0);
      expect(s.damageTaken).toBe(taken.get(hero.id) ?? 0);
      expect(s.healAllies + s.healSelf).toBe(healed.get(hero.id) ?? 0);
      expect(hero.cs).toBe(s.minionKills + s.monsterKills);
      anyDamage += out;
    }
    expect(anyDamage).toBeGreaterThan(0);
  }, 30_000);
});
