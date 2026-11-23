import { describe, expect, it } from "vitest";
import { GOLD, LOBBY } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { createWorld } from "../world";
import { run } from "../testing/world";
import { createHero } from "./heroLifecycle";
import { canStart, fillWithBots, resetToLobby, setTeam, startMatch, type LobbyRules } from "./lobby";
import { endMatch } from "./structures";

const RULES: LobbyRules = { devSolo: false };

/** Uma partida 2v2 com 3 humanos (a, b, c) e 1 bot, jogada um pouco e encerrada. */
function endedMatch() {
  const state = new MatchState();
  state.teamSize = LOBBY.defaultTeamSize;
  state.botDifficulty = "dificil";
  const a = createHero("a", "Ana", "blue", "maga", 0, 0);
  const b = createHero("b", "Beto", "red", "ninja", 0, 0);
  const c = createHero("c", "Caio", "red", "monge", 0, 0);
  a.lanePick = "jungle";
  for (const h of [a, b, c]) state.players.set(h.id, h);
  state.hostId = "a";
  const world = createWorld(state);
  const bots = fillWithBots(world, RULES);
  startMatch(world);
  run(world, 20_000);

  // O que uma partida deixa para trás, no estado e no que só o servidor guarda.
  a.level = 6;
  a.xp = 40;
  a.gold = 2500;
  a.items.push("botas");
  a.potions = 2;
  a.kills = 4;
  a.deaths = 2;
  a.assists = 3;
  a.streak = 2;
  a.cs = 30;
  a.poisonUntil = state.time + 5000;
  a.stunUntil = state.time + 5000;
  a.dead = true;
  a.ready = true;
  world.poisons.set("a", { sourceId: "b", dps: 20, until: state.time + 5000, nextTickAt: 0 } as never);
  world.stats.set("a", { damageToHeroes: 999 } as never);
  world.damageTaken.set("a", []);
  state.killsBlue = 4;
  endMatch(world, "blue", "nexus");
  return { state, world, bots };
}

describe("jogar de novo", () => {
  it("volta para o lobby com os humanos que ficaram, sem bots nem quem saiu", () => {
    const { state, world, bots } = endedMatch();
    expect(bots.length).toBeGreaterThan(0);
    const fresh = resetToLobby(world, new Set(["a", "b"]), RULES);
    expect(state.phase).toBe("lobby");
    expect([...state.players.keys()].sort()).toEqual(["a", "b"]);
    expect(fresh).not.toBe(world);
    expect(fresh.bots.size).toBe(0);
    expect(fresh.humans.size).toBe(0);
  });

  it("zera os heróis mas mantém nome, time, herói e lane; ninguém fica pronto", () => {
    const { state, world } = endedMatch();
    resetToLobby(world, new Set(["a", "b"]), RULES);
    const a = state.players.get("a")!;
    expect(a).toMatchObject({ name: "Ana", team: "blue", heroType: "maga", lanePick: "jungle" });
    expect(a).toMatchObject({
      level: 1,
      xp: 0,
      gold: 0,
      potions: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      streak: 0,
      cs: 0,
      poisonUntil: 0,
      stunUntil: 0,
      dead: false,
      ready: false,
    });
    expect([...a.items].filter((i) => i !== "")).toEqual([]);
    expect(a.hp).toBe(a.maxHp);
  });

  it("limpa a partida e esquece o que o servidor guardava dela", () => {
    const { state, world } = endedMatch();
    const fresh = resetToLobby(world, new Set(["a", "b"]), RULES);
    expect(state.winner).toBe("");
    expect(state.endReason).toBe("");
    expect(state.time).toBe(0);
    expect(state.killsBlue + state.killsRed).toBe(0);
    for (const units of [state.minions, state.towers, state.projectiles, state.monsters, state.runes, state.decoys]) {
      expect(units.size).toBe(0);
    }
    expect(state.mapId).toBe("lane1");
    expect(state.teamSize).toBe(LOBBY.defaultTeamSize);
    expect(state.botDifficulty).toBe("dificil");
    for (const store of [fresh.poisons, fresh.stats, fresh.damageTaken, fresh.sentences, fresh.tethers, fresh.heroes]) {
      expect(store.size).toBe(0);
    }
  });

  it("o dono que saiu passa o comando; a próxima partida começa do zero", () => {
    const { state, world } = endedMatch();
    const fresh = resetToLobby(world, new Set(["b", "c"]), RULES);
    expect(state.hostId).toBe("b");
    // Os dois que ficaram são do vermelho: um passa para o azul para a sala de amigos poder começar.
    expect(setTeam(state, state.players.get("c")!, "blue", RULES)).toBe(true);
    for (const h of state.players.values()) h.ready = true;
    expect(canStart(state, RULES)).toBe(true);
    fillWithBots(fresh, RULES);
    startMatch(fresh);
    expect(state.phase).toBe("playing");
    expect(state.players.size).toBe(LOBBY.defaultTeamSize * 2);
    for (const h of state.players.values()) expect(h.gold).toBe(GOLD.start);
    expect(state.towers.size).toBeGreaterThan(0);
  });
});
