import { describe, expect, it } from "vitest";
import { GEMS, distance, gameMap, type HeroType } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { run, tick } from "../testing/world";
import { createWorld, type World } from "../world";
import { createHero, killHero } from "./heroLifecycle";
import { fits } from "./movement";
import { balancedTeam, fillWithBots, setGameMode, startMatch, type LobbyRules } from "./lobby";

const RULES: LobbyRules = { devSolo: true };

/** Sala no modo gemas com "a" (azul) e "b" (vermelho), já começada. */
function gemsMatch(heroTypes: HeroType[] = ["cavaleiro", "cavaleiro"]): { world: World; state: MatchState } {
  const state = new MatchState();
  const world = createWorld(state);
  heroTypes.forEach((heroType, i) => {
    const id = String.fromCharCode(97 + i);
    state.players.set(id, createHero(id, id, balancedTeam(state, RULES), heroType, 0, 0));
    if (!state.hostId) state.hostId = id;
  });
  expect(setGameMode(state, state.players.get(state.hostId)!, "gemas", RULES)).toBe(true);
  startMatch(world);
  return { world, state };
}

describe("modo gemas", () => {
  it("usa o mapa de gemas: arena sem o arbusto do meio, com a mina no centro", () => {
    const { world, state } = gemsMatch();
    expect(state.mapId).toBe("gemas");
    expect(world.map.arena).toBe(true);
    const mine = world.map.gemMine!;
    expect(mine).toEqual({ x: world.map.widthPx / 2, y: world.map.heightPx / 2 });
    expect(world.bushes.regionAt(mine.x, mine.y)).toBe(-1);
    // A arena dos outros modos continua com o arbusto e sem mina.
    expect(gameMap("arena").gemMine).toBeUndefined();
  });

  it("a mina solta a primeira gema em firstSpawnSeconds e depois uma a cada spawnSeconds, no chão perto dela", () => {
    const { world, state } = gemsMatch();
    const mine = world.map.gemMine!;
    run(world, GEMS.firstSpawnSeconds * 1000 - 100);
    expect(state.gems.size).toBe(0);
    run(world, 200);
    expect(state.gems.size).toBe(1);
    run(world, GEMS.spawnSeconds * 2 * 1000);
    expect(state.gems.size).toBe(3);
    state.gems.forEach((g) => {
      expect(distance(g, mine)).toBeLessThanOrEqual(GEMS.spawnScatter + 40);
      expect(fits(world.grid, g.x, g.y, 1)).toBe(true);
    });
  });

  it("quem passa por cima pega; a Nyx voando ou no ar, não", () => {
    const { world, state } = gemsMatch(["coruja", "cavaleiro"]);
    run(world, GEMS.firstSpawnSeconds * 1000 + 50);
    state.gemNextAt = Infinity;
    const gem = [...state.gems.values()][0]!;
    const a = state.players.get("a")!;
    a.x = gem.x;
    a.y = gem.y;
    a.flyingUntil = state.time + 1000;
    tick(world);
    expect(a.gems).toBe(0);
    a.flyingUntil = 0;
    a.airborneUntil = state.time + 1000;
    tick(world);
    expect(a.gems).toBe(0);
    a.airborneUntil = 0;
    tick(world);
    expect(a.gems).toBe(1);
    expect(state.gems.size).toBe(0);
  });

  it("10 gemas com vantagem começam a contagem; terminando, o time vence", () => {
    const { world, state } = gemsMatch();
    state.gemNextAt = Infinity;
    const a = state.players.get("a")!;
    a.gems = GEMS.toWin - 1;
    tick(world);
    expect(state.gemCountdownTeam).toBe("");
    a.gems = GEMS.toWin;
    tick(world);
    expect(state.gemCountdownTeam).toBe("blue");
    expect(state.gemCountdownEndsAt).toBe(state.time + GEMS.countdownSeconds * 1000);
    run(world, GEMS.countdownSeconds * 1000 - 200);
    expect(state.phase).toBe("playing");
    run(world, 300);
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe("blue");
    expect(state.endReason).toBe("gemas");
  });

  it("morrer espalha as gemas no chão e para a contagem; empatado, não começa", () => {
    const { world, state } = gemsMatch();
    state.gemNextAt = Infinity;
    const a = state.players.get("a")!;
    const b = state.players.get("b")!;
    a.gems = 12;
    tick(world);
    expect(state.gemCountdownTeam).toBe("blue");
    killHero(world, a, "b");
    expect(a.gems).toBe(0);
    expect(state.gems.size).toBe(12);
    expect(state.gemCountdownTeam).toBe("");
    state.gems.forEach((g) => {
      expect(distance(g, a)).toBeLessThanOrEqual(GEMS.dropScatter + 40);
      expect(fits(world.grid, g.x, g.y, 1)).toBe(true);
    });
    // Os dois com 10: ninguém na frente, sem contagem.
    state.gems.clear();
    a.dead = false;
    a.gems = 10;
    b.gems = 10;
    tick(world);
    expect(state.gemCountdownTeam).toBe("");
  });

  it("no fim do tempo ganha quem carrega mais; com a contagem correndo, ela decide", () => {
    const { world, state } = gemsMatch();
    state.gemNextAt = Infinity;
    const a = state.players.get("a")!;
    const b = state.players.get("b")!;
    a.gems = 3;
    b.gems = 3;
    run(world, GEMS.durationSeconds * 1000 + 100);
    expect(state.phase).toBe("playing"); // empate: morte súbita
    b.gems = 4;
    tick(world);
    expect([state.phase, state.winner, state.endReason]).toEqual(["ended", "red", "tempo"]);
  });

  it("com a contagem correndo quando o tempo acaba, espera ela", () => {
    const { world, state } = gemsMatch();
    state.gemNextAt = Infinity;
    state.time = GEMS.durationSeconds * 1000 - 1000;
    state.players.get("a")!.gems = GEMS.toWin;
    run(world, 2000);
    expect(state.phase).toBe("playing");
    run(world, GEMS.countdownSeconds * 1000);
    expect([state.phase, state.winner, state.endReason]).toEqual(["ended", "blue", "gemas"]);
  });

  it.each([1, 2, 3])("2v2 só de bots (sorteio %i): pegam gemas e a partida acaba", (seed) => {
    let s = seed * 7919;
    const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const state = new MatchState();
    const world = createWorld(state);
    state.players.set("a", createHero("a", "a", "blue", "cavaleiro", 0, 0));
    state.hostId = "a";
    setGameMode(state, state.players.get("a")!, "gemas", RULES);
    state.players.delete("a");
    fillWithBots(world, RULES, undefined, rng);
    startMatch(world);
    let maxCarried = 0;
    for (let t = 0; t < (GEMS.durationSeconds + 120) * 1000 && state.phase === "playing"; t += 50) {
      tick(world);
      state.players.forEach((h) => (maxCarried = Math.max(maxCarried, h.gems)));
    }
    expect(maxCarried).toBeGreaterThanOrEqual(3);
    expect(state.phase).toBe("ended");
  });
});
