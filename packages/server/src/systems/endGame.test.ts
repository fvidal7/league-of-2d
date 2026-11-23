// Fim de jogo que não trava: base exposta (o time sem torres tem o nexus mais fraco) e bots que
// fecham a partida quando o nexus inimigo está vulnerável e o time tem vantagem.

import { describe, expect, it } from "vitest";
import { BOT, BOT_DIFFICULTY, MINION, NEXUS, TICK_MS, isBaseExposed } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { addBot, canTakeNexus } from "./heroBot";
import { createHero } from "./heroLifecycle";
import { levelUp } from "./rewards";
import { destroyTower } from "./structures";

const NEXUS_RED = { x: 3024, y: 480 };

/** Derruba as torres (não o nexus) do time. */
function clearTowers(world: World, team: "blue" | "red"): void {
  for (const t of [...world.state.towers.values()]) {
    if (t.team === team && t.tier !== "nexus" && !t.dead) destroyTower(world, t);
  }
}

function addMinion(world: World, id: string, team: "blue" | "red", x: number, y: number): Minion {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.lane = "mid";
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = MINION.melee.hp;
  world.state.minions.set(id, m);
  world.minions.set(id, { nextAttackAt: 0, repathAt: 0, laneOffset: 0, mode: "lane" });
  return m;
}

/** Herói vermelho morto, renascendo daqui a `seconds`. */
function deadEnemy(world: World, id: string, seconds: number) {
  const h = createHero(id, id, "red", "cavaleiro", NEXUS_RED.x - 100, NEXUS_RED.y);
  h.dead = true;
  h.hp = 0;
  h.respawnAt = world.state.time + seconds * 1000;
  world.state.players.set(id, h);
  return h;
}

describe("base exposta", () => {
  it("só quando o time não tem mais nenhuma torre de pé", () => {
    const world = newWorld({ towers: true });
    expect(isBaseExposed(world.state.towers.values(), "red")).toBe(false);
    world.state.towers.get("outer_red")!.dead = true;
    expect(isBaseExposed(world.state.towers.values(), "red")).toBe(false);
    world.state.towers.get("inner_red")!.dead = true;
    expect(isBaseExposed(world.state.towers.values(), "red")).toBe(true);
    expect(isBaseExposed(world.state.towers.values(), "blue")).toBe(false);
  });

  it("o nexus exposto causa menos dano", () => {
    const hit = (exposed: boolean) => {
      const world = newWorld({ towers: true });
      if (exposed) clearTowers(world, "red");
      const hero = createHero("a", "A", "blue", "cavaleiro", NEXUS_RED.x - 150, NEXUS_RED.y);
      world.state.players.set("a", hero);
      const before = hero.hp;
      run(world, 900); // um tiro, já chegou
      return before - hero.hp;
    };
    const normal = hit(false);
    expect(normal).toBeCloseTo(NEXUS.damage, 0);
    expect(hit(true)).toBeCloseTo(normal * NEXUS.exposedDamageMultiplier, 0);
  });

  it("os minions inimigos causam mais dano no nexus exposto", () => {
    const damage = (exposed: boolean) => {
      const world = newWorld({ towers: true });
      clearTowers(world, "red");
      if (!exposed) world.state.towers.get("inner_red")!.dead = false; // de volta: o nexus fica invulnerável
      const nexus = world.state.towers.get("nexus_red")!;
      addMinion(world, "m", "blue", NEXUS_RED.x - 70, NEXUS_RED.y);
      tick(world);
      return nexus.maxHp - nexus.hp;
    };
    expect(damage(false)).toBe(0);
    expect(damage(true)).toBeCloseTo(MINION.melee.damage * NEXUS.exposedMinionDamageMultiplier, 5);
  });

  it("avisa uma vez por time, quando cai a última torre", () => {
    const world = newWorld({ towers: true });
    destroyTower(world, world.state.towers.get("outer_red")!);
    expect(world.events.filter((e) => e.type === "baseExposed")).toHaveLength(0);
    destroyTower(world, world.state.towers.get("inner_red")!);
    destroyTower(world, world.state.towers.get("outer_blue")!);
    const exposed = world.events.filter((e) => e.type === "baseExposed");
    expect(exposed).toHaveLength(1);
    expect(exposed[0]!.payload).toEqual({ team: "red" });
  });
});

describe("bots fecham a partida", () => {
  /** Bot azul perto da base vermelha (fora do alcance do nexus), com as torres vermelhas no chão. */
  function setup() {
    const world = newWorld({ towers: true });
    clearTowers(world, "red");
    const bot = addBot(world, "bot", "Bot", "blue", "cavaleiro");
    bot.x = NEXUS_RED.x - 450;
    bot.y = NEXUS_RED.y;
    return { world, bot };
  }

  it("com vantagem e ninguém defendendo, vai no nexus mesmo sem minion na frente", () => {
    const { world, bot } = setup();
    deadEnemy(world, "r", 40);
    tick(world);
    expect(bot.targetId).toBe("nexus_red");
  });

  it("prefere o nexus a farmar", () => {
    const { world, bot } = setup();
    deadEnemy(world, "r", 40);
    addMinion(world, "m", "red", bot.x + 60, bot.y + 40);
    tick(world);
    expect(bot.targetId).toBe("nexus_red");
  });

  it("sem vantagem não entra no alcance do nexus", () => {
    const { world, bot } = setup();
    // O inimigo renasce logo: conta como vivo.
    deadEnemy(world, "r", BOT.closeOutRespawnSeconds - 5);
    run(world, 2000);
    expect(bot.targetId).not.toBe("nexus_red");
    expect(Math.hypot(bot.x - NEXUS_RED.x, bot.y - NEXUS_RED.y)).toBeGreaterThan(NEXUS.range);
  });

  it("com inimigo vivo defendendo a base e sem ganhar a corrida, não vai", () => {
    const { world, bot } = setup();
    addBot(world, "ally", "Aliado", "blue", "arqueiro").x = bot.x - 40;
    world.state.players.set("r", createHero("r", "R", "red", "cavaleiro", NEXUS_RED.x - 150, NEXUS_RED.y - 200));
    tick(world);
    expect(bot.targetId).not.toBe("nexus_red");
    expect(bot.targetId).not.toBe("r");
  });

  it("com vantagem e ganhando a corrida, vai no defensor antes do nexus", () => {
    const { world, bot } = setup();
    const ally = addBot(world, "ally", "Aliado", "blue", "arqueiro");
    ally.x = bot.x - 40;
    ally.y = bot.y;
    deadEnemy(world, "r2", 40);
    world.state.players.set("r", createHero("r", "R", "red", "cavaleiro", NEXUS_RED.x - 150, NEXUS_RED.y - 200));
    for (const h of [bot, ally]) {
      for (let i = 1; i < 8; i++) levelUp(h);
      h.hp = h.maxHp;
      h.epicBuffUntil = world.state.time + 60_000;
    }
    tick(world);
    expect(bot.targetId).toBe("r");
  });

  it("com inimigo vivo longe, entra com um minion aliado na frente", () => {
    const { world, bot } = setup();
    world.state.players.set("r", createHero("r", "R", "red", "cavaleiro", 300, 480));
    deadEnemy(world, "r2", 40);
    const ally = addBot(world, "ally", "Aliado", "blue", "arqueiro");
    ally.x = bot.x - 40;
    ally.y = bot.y;
    tick(world);
    expect(bot.targetId).not.toBe("nexus_red");
    addMinion(world, "m", "blue", NEXUS_RED.x - 120, NEXUS_RED.y);
    run(world, BOT_DIFFICULTY.normal.thinkMs + TICK_MS);
    expect(bot.targetId).toBe("nexus_red");
  });

  it("com inimigo vivo longe e força para ganhar a corrida do nexus, entra sem minion", () => {
    const { world, bot } = setup();
    world.state.players.set("r", createHero("r", "R", "red", "cavaleiro", 300, 480));
    deadEnemy(world, "r2", 40);
    const ally = addBot(world, "ally", "Aliado", "blue", "arqueiro");
    ally.x = bot.x - 40;
    ally.y = bot.y;
    const nexus = world.state.towers.get("nexus_red")!;
    expect(canTakeNexus(world, nexus, [bot, ally])).toBe(false);
    // Nível 8 e a Bênção do Ciclope (+60% nas estruturas).
    for (const h of [bot, ally]) {
      for (let i = 1; i < 8; i++) levelUp(h);
      h.hp = h.maxHp;
      h.epicBuffUntil = world.state.time + 60_000;
    }
    expect(canTakeNexus(world, nexus, [bot, ally])).toBe(true);
    tick(world);
    expect(bot.targetId).toBe("nexus_red");
  });

  it("espera o aliado mais perto antes de ir, até cansar de esperar", () => {
    const { world, bot } = setup();
    deadEnemy(world, "r", 60);
    const ally = createHero("ally", "Aliado", "blue", "arqueiro", 300, 480);
    world.state.players.set("ally", ally); // humano parado na base
    run(world, 2000);
    expect(bot.targetId).not.toBe("nexus_red");
    run(world, BOT.closeOutWaitMs);
    expect(bot.targetId).toBe("nexus_red");
  });
});
