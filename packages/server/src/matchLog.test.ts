import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MatchState } from "@moba/shared/schema";
import type { MatchLog } from "@moba/shared";
import { MatchRecorder, appendMatchLog, dayStamp } from "./matchLog";
import { createHero, killHero } from "./systems/heroLifecycle";
import { fillWithBots, startMatch } from "./systems/lobby";
import { destroyTower } from "./systems/structures";
import { paceSummary } from "./systems/pace";
import { run } from "./testing/world";
import { createWorld, type World } from "./world";

/** Sala 2v2 com 2 humanos (um em cada time) e bots completando, já em partida. */
function match(): { world: World; recorder: MatchRecorder; observe: () => void } {
  const state = new MatchState();
  state.teamSize = 2;
  const world = createWorld(state);
  state.players.set("ana", createHero("ana", "Ana", "blue", "maga", 0, 0));
  state.players.set("bia", createHero("bia", "Bia", "red", "ninja", 0, 0));
  state.players.get("ana")!.lanePick = "mid";
  fillWithBots(world, { devSolo: false });
  startMatch(world);
  world.nextWaveAt = Infinity;
  const recorder = new MatchRecorder("K7QF");
  recorder.start(new Date("2026-11-22T20:00:00Z"));
  // O que a room faz a cada tick: anota os eventos e limpa a fila.
  const observe = () => {
    for (const e of world.events) recorder.observe(e, world.state.time);
    world.events.length = 0;
  };
  return { world, recorder, observe };
}

describe("registro da partida", () => {
  it("guarda a partida, a linha do tempo e os jogadores (bots marcados)", () => {
    const { world, recorder, observe } = match();
    const { state } = world;
    run(world, 2000);
    observe();

    state.time = 4 * 60_000;
    const ana = state.players.get("ana")!;
    const bia = state.players.get("bia")!;
    killHero(world, bia, ana.id);
    destroyTower(world, state.towers.get("outer_red")!);
    observe();

    state.time = 10 * 60_000 + 5_000;
    for (const id of ["inner_red", "nexus_red"]) destroyTower(world, state.towers.get(id)!);
    observe();
    expect(state.phase).toBe("ended");
    expect(world.endReason).toBe("nexus");

    const log = recorder.finish(world, new Date("2026-11-22T20:10:30Z"), world.endReason || "nexus");
    expect(recorder.pending).toBe(false);
    expect(log).toMatchObject({
      id: "K7QF-2026-11-22T20:00:00.000Z",
      roomId: "K7QF",
      mode: "amigos",
      teamSize: 2,
      mapId: "lane1",
      startedAt: "2026-11-22T20:00:00.000Z",
      endedAt: "2026-11-22T20:10:30.000Z",
      durationMs: 605_000,
      winner: "blue",
      endReason: "nexus",
      killsBlue: 1,
      killsRed: 0,
    });
    expect(log.timeline.kills).toEqual([{ t: 240, killerId: "ana", victimId: "bia" }]);
    expect(log.timeline.towers.map((t) => [t.id, t.t])).toEqual([
      ["outer_red", 240],
      ["inner_red", 605],
      ["nexus_red", 605],
    ]);

    expect(log.players).toHaveLength(4);
    const byId = new Map(log.players.map((p) => [p.id, p]));
    expect(byId.get("ana")).toMatchObject({ name: "Ana", bot: false, heroType: "maga", team: "blue", lanePick: "mid", kills: 1, left: false });
    expect(byId.get("bia")).toMatchObject({ bot: false, deaths: 1 });
    // Estatísticas da partida (matchStats.ts): Bia morreu aos 4:00 e não renasceu até o fim.
    expect(byId.get("bia")).toMatchObject({ deadMs: 605_000 - 240_000, damageToHeroes: 0, minionKills: 0 });
    const bots = log.players.filter((p) => p.bot);
    expect(bots).toHaveLength(2);
    expect(bots.map((b) => b.team).sort()).toEqual(["blue", "red"]);
    // Ouro do começo + 150 por torre para o time azul.
    expect(byId.get("ana")!.netWorth).toBeGreaterThan(byId.get("bia")!.netWorth);

    // Uma linha de JSON que volta igual.
    expect(JSON.parse(JSON.stringify(log))).toEqual(log);

    const line = paceSummary(log);
    expect(line).toContain("2v2 lane1");
    expect(line).toContain("duração 10:05");
    expect(line).toContain("vencedor blue");
    expect(line).toContain("outer_red 4:00");
  });

  it("partida abandonada: sem vencedor, com quem saiu no meio", () => {
    const { world, recorder } = match();
    world.state.time = 3 * 60_000;
    const ana = world.state.players.get("ana")!;
    recorder.playerLeft(world, ana);
    world.state.players.delete("ana");

    const log = recorder.finish(world, new Date("2026-11-22T20:03:00Z"), "abandonada");
    expect(log.endReason).toBe("abandonada");
    expect(log.winner).toBe("");
    expect(log.durationMs).toBe(180_000);
    expect(log.players).toHaveLength(4);
    expect(log.players.find((p) => p.id === "ana")).toMatchObject({ left: true, bot: false, heroType: "maga" });
    // Quem saiu não entra nas médias do ritmo.
    expect(paceSummary(log)).toContain("vencedor -");
  });

  it("anota Ciclope, runas e a virada", () => {
    const recorder = new MatchRecorder("ABCD");
    recorder.start(new Date());
    recorder.observe({ type: "monster", payload: { kind: "spawn", monsterId: "ciclope", team: "", killerId: "" } }, 180_000);
    recorder.observe({ type: "monster", payload: { kind: "slain", monsterId: "ciclope", team: "red", killerId: "x" } }, 300_000);
    recorder.observe({ type: "rune", payload: { action: "capturing", kind: "cura", team: "blue", x: 0, y: 0 } }, 61_000);
    recorder.observe({ type: "rune", payload: { action: "taken", kind: "cura", team: "blue", x: 0, y: 0 } }, 66_000);
    recorder.observe({ type: "lateWaves", payload: {} }, 480_000);
    const log = recorder.finish(createWorld(new MatchState()), new Date(), "nexus");
    expect(log.timeline.epic).toEqual([{ t: 300, team: "red" }]);
    expect(log.timeline.runes).toEqual([{ t: 66, kind: "cura", team: "blue" }]);
    expect(log.timeline.lateWaves).toBe(480);
  });

  it("grava uma linha por partida no arquivo do dia", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "matches-"));
    try {
      const make = (roomId: string): MatchLog =>
        new MatchRecorder(roomId).finish(createWorld(new MatchState()), new Date("2026-11-22T15:00:00"), "nexus");
      const file = await appendMatchLog(dir, make("AAAA"));
      await appendMatchLog(dir, make("BBBB"));
      expect(path.basename(file)).toBe(`${dayStamp(new Date("2026-11-22T15:00:00"))}.jsonl`);
      const lines = (await readFile(file, "utf8")).trim().split("\n");
      expect(lines.map((l) => (JSON.parse(l) as MatchLog).roomId)).toEqual(["AAAA", "BBBB"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
