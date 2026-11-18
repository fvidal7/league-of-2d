import { describe, expect, it } from "vitest";
import { HEROES, LOBBY, WAVE, getSpawnPoint, laneMap } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { createWorld } from "../world";
import { CollisionGrid } from "@moba/shared";
import { createHero } from "./heroLifecycle";
import { balancedTeam, canStart, setHeroType, setTeam, startMatch, type LobbyRules } from "./lobby";

const RULES: LobbyRules = { devSolo: false, ignoreIds: new Set(["boneco"]) };
const grid = CollisionGrid.fromMap(laneMap);

function lobby() {
  const state = new MatchState(); // nasce em "lobby"
  const join = (id: string) => {
    const hero = createHero(id, id, balancedTeam(state, RULES), "cavaleiro", 0, 0);
    state.players.set(id, hero);
    return hero;
  };
  return { state, join };
}

describe("lobby", () => {
  it("distribui quem entra entre os times", () => {
    const { join } = lobby();
    expect([join("a").team, join("b").team, join("c").team, join("d").team]).toEqual(["blue", "red", "blue", "red"]);
  });

  it("trocar de time respeita o limite e desmarca o pronto", () => {
    const { state, join } = lobby();
    const players = Array.from({ length: LOBBY.maxPerTeam * 2 }, (_, i) => join(`p${i}`));
    const blue = players.find((p) => p.team === "blue")!;
    blue.ready = true;
    expect(setTeam(state, blue, "red", RULES)).toBe(false); // vermelho cheio
    expect(blue.team).toBe("blue");
    expect(blue.ready).toBe(true);

    const { state: s2, join: join2 } = lobby();
    const x = join2("x");
    x.ready = true;
    expect(setTeam(s2, x, "red", RULES)).toBe(true);
    expect(x.ready).toBe(false);
  });

  it("trocar de herói atualiza HP e mana e desmarca o pronto", () => {
    const { join } = lobby();
    const a = join("a");
    a.ready = true;
    setHeroType(a, "maga");
    expect(a.heroType).toBe("maga");
    expect([a.maxHp, a.hp, a.maxMana]).toEqual([HEROES.maga.hp, HEROES.maga.hp, HEROES.maga.mana]);
    expect(a.ready).toBe(false);
  });

  it("só começa com todos prontos, mínimo de jogadores e alguém em cada time", () => {
    const { state, join } = lobby();
    const a = join("a");
    a.ready = true;
    expect(canStart(state, RULES)).toBe(false); // sozinho
    expect(canStart(state, { ...RULES, devSolo: true })).toBe(true); // modo solo

    const b = join("b");
    expect(canStart(state, RULES)).toBe(false); // b não está pronto
    b.ready = true;
    expect(canStart(state, RULES)).toBe(true);

    setTeam(state, b, "blue", RULES);
    b.ready = true;
    expect(canStart(state, RULES)).toBe(false); // ninguém no vermelho

    setTeam(state, b, "red", RULES);
    b.ready = true;
    b.connected = false;
    expect(canStart(state, RULES)).toBe(false); // caído não conta como pronto
  });

  it("início: todos na base do próprio time, vida cheia, relógio zerado e onda agendada", () => {
    const { state, join } = lobby();
    const a = join("a");
    const b = join("b");
    const c = join("c");
    a.hp = 1;
    state.time = 999;
    const world = createWorld(state, grid);
    startMatch(world);
    expect(state.phase).toBe("playing");
    expect(state.time).toBe(0);
    expect(world.nextWaveAt).toBe(WAVE.firstWaveSeconds * 1000);
    expect(a.hp).toBe(a.maxHp);
    for (const h of [a, b, c]) {
      const spawn = getSpawnPoint(laneMap, h.team as "blue" | "red");
      expect(Math.hypot(h.x - spawn.x, h.y - spawn.y)).toBeLessThanOrEqual(90);
    }
    expect(a.x === c.x && a.y === c.y).toBe(false); // mesmo time, posições diferentes
  });
});
