// Bot assume o herói de quem caiu, saiu ou ficou parado, e devolve quando o jogador volta.

import { describe, expect, it } from "vitest";
import { LEAVER, TICK_MS } from "@moba/shared";
import { MatchRecorder } from "../matchLog";
import { newWorld, run, tick, LANE } from "../testing/world";
import type { World } from "../world";
import { addBot } from "./heroBot";
import { createHero } from "./heroLifecycle";
import { leaverSnapshot, noteCommand, noteDrop, noteLeave, noteReconnect, registerHuman } from "./leaver";

/** Jogador azul no meio da lane, registrado como humano da partida. */
function setup(world: World = newWorld()) {
  const hero = createHero("p", "Ana", "blue", "arqueiro", 1600, LANE.blue.y);
  world.state.players.set("p", hero);
  registerHuman(world, "p");
  return { world, hero };
}

const events = (world: World, type: string) => world.events.filter((e) => e.type === type);

describe("caiu", () => {
  it("o bot assume LEAVER.botAfterSeconds depois, não antes", () => {
    const { world, hero } = setup();
    noteDrop(world, "p");
    run(world, LEAVER.botAfterSeconds * 1000 - 2 * TICK_MS);
    expect(hero.botControlled).toBe(false);
    run(world, 3 * TICK_MS);
    expect(hero.botControlled).toBe(true);
    expect(world.bots.get("p")?.takeover).toBe("caiu");
    expect(events(world, "botTakeover").at(-1)?.payload).toEqual({ heroId: "p", reason: "caiu", active: true });
  });

  it("com o bot, o herói se mexe", () => {
    const { world, hero } = setup();
    noteDrop(world, "p");
    run(world, LEAVER.botAfterSeconds * 1000 + 2000);
    expect(hero.x).not.toBe(1600);
  });

  it("reconectar devolve o controle onde o herói estiver", () => {
    const { world, hero } = setup();
    noteDrop(world, "p");
    run(world, LEAVER.botAfterSeconds * 1000 + 2000);
    const at = { x: hero.x, y: hero.y };
    noteReconnect(world, "p");
    expect(hero.botControlled).toBe(false);
    expect(world.bots.has("p")).toBe(false);
    expect({ x: hero.x, y: hero.y }).toEqual(at);
    expect(events(world, "botTakeover").at(-1)?.payload).toEqual({ heroId: "p", reason: "caiu", active: false });
    expect(leaverSnapshot(world, "p")).toEqual({ disconnects: 1, botTakeover: true, botSeconds: 2 });
  });

  it("voltar antes do prazo nem chama o bot", () => {
    const { world, hero } = setup();
    noteDrop(world, "p");
    run(world, 2000);
    noteReconnect(world, "p");
    run(world, LEAVER.botAfterSeconds * 1000);
    expect(hero.botControlled).toBe(false);
    expect(leaverSnapshot(world, "p")).toEqual({ disconnects: 1, botTakeover: false, botSeconds: 0 });
  });
});

describe("saiu", () => {
  it("o herói fica com o bot até o fim, e comando nenhum devolve", () => {
    const { world, hero } = setup();
    noteLeave(world, "p");
    expect(hero.botControlled).toBe(true);
    expect(world.bots.get("p")?.takeover).toBe("saiu");
    noteCommand(world, "p");
    noteReconnect(world, "p");
    expect(hero.botControlled).toBe(true);
  });

  it("quem caiu e não voltou a tempo passa a 'saiu'", () => {
    const { world, hero } = setup();
    noteDrop(world, "p");
    run(world, LEAVER.botAfterSeconds * 1000 + TICK_MS);
    noteLeave(world, "p");
    expect(hero.botControlled).toBe(true);
    expect(world.bots.get("p")?.takeover).toBe("saiu");
    expect(events(world, "botTakeover").at(-1)?.payload).toEqual({ heroId: "p", reason: "saiu", active: true });
  });

  it("no registro continua sendo jogador (não bot), marcado como quem saiu", () => {
    const { world, hero } = setup();
    const recorder = new MatchRecorder("SALA");
    recorder.start(new Date());
    recorder.playerLeft(world, hero);
    noteLeave(world, "p");
    run(world, 3000);
    const entry = recorder.finish(world, new Date(), "nexus").players.find((p) => p.id === "p")!;
    expect(entry).toMatchObject({ bot: false, left: true, role: "", botTakeover: true, botSeconds: 3 });
  });
});

describe("parado", () => {
  it("avisa em LEAVER.afkWarnSeconds e o bot assume em LEAVER.afkBotSeconds", () => {
    const { world, hero } = setup();
    run(world, LEAVER.afkWarnSeconds * 1000 - TICK_MS);
    expect(events(world, "afkWarning")).toHaveLength(0);
    run(world, 2 * TICK_MS);
    expect(events(world, "afkWarning").map((e) => e.payload)).toEqual([
      { heroId: "p", seconds: LEAVER.afkBotSeconds - LEAVER.afkWarnSeconds },
    ]);
    run(world, (LEAVER.afkBotSeconds - LEAVER.afkWarnSeconds) * 1000);
    expect(hero.botControlled).toBe(true);
    expect(world.bots.get("p")?.takeover).toBe("parado");
  });

  it("qualquer comando zera o tempo e devolve o controle", () => {
    const { world, hero } = setup();
    run(world, LEAVER.afkWarnSeconds * 1000 - 1000);
    noteCommand(world, "p");
    run(world, LEAVER.afkWarnSeconds * 1000 - 1000);
    expect(events(world, "afkWarning")).toHaveLength(0);

    run(world, LEAVER.afkBotSeconds * 1000);
    expect(hero.botControlled).toBe(true);
    noteCommand(world, "p");
    expect(hero.botControlled).toBe(false);
    expect(world.bots.has("p")).toBe(false);
  });

  it("morto não conta como parado", () => {
    const { world, hero } = setup();
    hero.dead = true;
    hero.respawnAt = Infinity;
    run(world, LEAVER.afkBotSeconds * 1000 + 1000);
    expect(events(world, "afkWarning")).toHaveLength(0);
    expect(hero.botControlled).toBe(false);
  });

  it("os bots normais e quem não foi registrado não entram na conta", () => {
    const world = newWorld();
    const bot = addBot(world, "b", "Bot", "red", "maga");
    const dummy = createHero("boneco", "Boneco", "red", "cavaleiro", 1600, LANE.blue.y);
    world.state.players.set("boneco", dummy);
    run(world, LEAVER.afkBotSeconds * 1000 + 1000);
    expect(bot.botControlled).toBe(false);
    expect(dummy.botControlled).toBe(false);
    expect(world.bots.has("boneco")).toBe(false);
  });
});

describe("papel no mapa de 2 lanes", () => {
  function twoLanes() {
    const world = newWorld({ map: "lane2" });
    world.state.teamSize = 4;
    return world;
  }

  it("joga na lane da escolha do lobby", () => {
    const world = twoLanes();
    const { hero } = setup(world);
    hero.lanePick = "top";
    noteLeave(world, "p");
    expect(world.bots.get("p")).toMatchObject({ role: "top", lane: "top" });
  });

  it("com a escolha ocupada por outro, pega o papel livre que mais combina com o herói", () => {
    const world = twoLanes();
    addBot(world, "b1", "B1", "blue", "cavaleiro", "top");
    addBot(world, "b2", "B2", "blue", "ninja", "jungle");
    addBot(world, "b3", "B3", "blue", "monge", "support");
    const { hero } = setup(world);
    hero.lanePick = "top";
    noteLeave(world, "p");
    expect(world.bots.get("p")?.role).toBe("carry");
  });
});

describe("sem o registro da partida", () => {
  it("antes de começar (lobby) nada acontece", () => {
    const world = newWorld();
    const hero = createHero("p", "Ana", "blue", "arqueiro", 1600, LANE.blue.y);
    world.state.players.set("p", hero);
    noteDrop(world, "p");
    noteLeave(world, "p");
    tick(world);
    expect(hero.botControlled).toBe(false);
  });
});
