import { describe, expect, it } from "vitest";
import { GOLD, HEROES, HERO_TYPES, LOBBY, WAVE, getSpawnPoint, laneMap, roleFit, type HeroType } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { createWorld } from "../world";
import { SOLANE_BOT_NAME } from "./botNames";
import { createHero } from "./heroLifecycle";
import {
  HUMAN_TEAM,
  balancedTeam,
  canStart,
  fillWithBots,
  freeHero,
  hasRoom,
  randomHero,
  reassignHost,
  setHeroType,
  setBotDifficulty,
  setLanePick,
  setTeam,
  setTeamSizeFormat,
  startMatch,
  type LobbyRules,
} from "./lobby";

const RULES: LobbyRules = { devSolo: false, ignoreIds: new Set(["boneco"]) };

function lobby(teamSize: number = LOBBY.defaultTeamSize) {
  const state = new MatchState(); // nasce em "lobby"
  state.teamSize = teamSize;
  const join = (id: string) => {
    const team = balancedTeam(state, RULES);
    const hero = createHero(id, id, team, freeHero(state, team, undefined, "cavaleiro"), 0, 0);
    state.players.set(id, hero);
    if (!state.hostId) state.hostId = id;
    return hero;
  };
  return { state, join };
}

describe("lobby", () => {
  it("distribui quem entra entre os times", () => {
    const { join } = lobby();
    expect([join("a").team, join("b").team, join("c").team, join("d").team]).toEqual(["blue", "red", "blue", "red"]);
  });

  it("a sala nasce 2v2 e só cabe o dobro do formato", () => {
    const { state, join } = lobby();
    expect(state.teamSize).toBe(2);
    for (const id of ["a", "b", "c"]) join(id);
    expect(hasRoom(state, RULES)).toBe(true);
    join("d");
    expect(hasRoom(state, RULES)).toBe(false);
  });

  it("trocar de time respeita o limite do formato e desmarca o pronto", () => {
    const { state, join } = lobby(LOBBY.maxPerTeam);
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

  it("time cheio no 2v2 não aceita mais ninguém", () => {
    const { state, join } = lobby(2);
    join("a");
    join("b");
    const c = join("c"); // azul: a, c
    join("d"); // vermelho: b, d
    state.players.delete("d");
    expect(setTeam(state, c, "red", RULES)).toBe(true); // vermelho tinha 1
    const a = state.players.get("a")!;
    expect(setTeam(state, a, "red", RULES)).toBe(false); // vermelho agora tem 2
  });

  it("só o dono muda o formato, sem deixar time acima do limite, e todos perdem o pronto", () => {
    const { state, join } = lobby(3);
    const a = join("a");
    const b = join("b");
    join("c");
    join("e"); // azul: a, c — vermelho: b, e
    b.ready = true;
    expect(setTeamSizeFormat(state, b, 4, RULES)).toBe(false); // b não é o dono
    expect(setTeamSizeFormat(state, a, 1, RULES)).toBe(false); // cada time já tem 2
    expect(setTeamSizeFormat(state, a, 6, RULES)).toBe(false); // acima de 4v4
    expect(setTeamSizeFormat(state, a, 2, RULES)).toBe(true);
    expect(state.teamSize).toBe(2);
    expect(b.ready).toBe(false);
  });

  it("a lane escolhida vale para o mapa do formato, não mexe no pronto e some se o formato mudar de mapa", () => {
    const { state, join } = lobby(2);
    const a = join("a");
    a.ready = true;
    expect(setLanePick(state, a, "top")).toBe(false); // o 2v2 é de 1 lane
    expect(setLanePick(state, a, "jungle")).toBe(true);
    expect(setLanePick(state, a, "mid")).toBe(true);
    expect(a.ready).toBe(true);
    expect(setTeamSizeFormat(state, a, 4, RULES)).toBe(true);
    expect(a.lanePick).toBe(""); // "mid" não existe no mapa de 2 lanes
    expect(setLanePick(state, a, "top")).toBe(true);
    const b = join("b");
    expect(setLanePick(state, b, "jungle")).toBe(true);
    expect(setTeamSizeFormat(state, a, 3, RULES)).toBe(true); // mesmo mapa: fica
    expect(a.lanePick).toBe("top");
    expect(setTeamSizeFormat(state, a, 2, RULES)).toBe(true);
    expect([a.lanePick, b.lanePick]).toEqual(["", "jungle"]);
  });

  it("se o dono sai, outro jogador vira dono", () => {
    const { state, join } = lobby();
    join("a");
    join("b");
    state.players.delete("a");
    reassignHost(state, RULES);
    expect(state.hostId).toBe("b");
    state.players.delete("b");
    reassignHost(state, RULES);
    expect(state.hostId).toBe("");
  });

  it("bots completam os times até o formato, com heróis diferentes dos aliados", () => {
    const { state, join } = lobby(2);
    const a = join("a"); // azul
    join("b"); // vermelho
    join("c"); // azul (maga, o primeiro livre)
    expect(setHeroType(state, a, "arqueiro")).toBe(true);
    const world = createWorld(state);
    const bots = fillWithBots(world, RULES);
    expect(bots).toHaveLength(1);
    expect(bots[0]!.team).toBe("red");
    expect(bots[0]!.heroType).not.toBe("cavaleiro"); // b já é cavaleiro
    expect(world.bots.has(bots[0]!.id)).toBe(true);
    expect([...state.players.values()].filter((h) => h.team === "red")).toHaveLength(2);
    expect(fillWithBots(world, RULES)).toHaveLength(0); // já está cheio

    const { state: s2, join: j2 } = lobby(3);
    j2("x");
    const w2 = createWorld(s2);
    const all = fillWithBots(w2, RULES, "ninja");
    expect(all).toHaveLength(5);
    expect(all.every((h) => h.heroType === "ninja")).toBe(true);
    expect(new Set(all.map((h) => h.id)).size).toBe(5);
  });

  it("no 4v4 os bots pegam os papéis que sobraram, com heróis do papel", () => {
    const { state, join } = lobby(4);
    const a = join("a"); // azul
    expect(setLanePick(state, a, "top")).toBe(true);
    const world = createWorld(state);
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const bots = fillWithBots(world, RULES, undefined, rng);
    const roleOf = (team: string) =>
      bots
        .filter((b) => b.team === team)
        .map((b) => world.bots.get(b.id)!.role!)
        .sort();
    expect(roleOf("blue")).toEqual(["carry", "jungle", "support"]);
    expect(roleOf("red")).toEqual(["carry", "jungle", "support", "top"]);
    for (const b of bots) expect(roleFit(b.heroType as HeroType, world.bots.get(b.id)!.role!), b.heroType).toBeLessThan(2);
    for (const team of ["blue", "red"]) {
      const heroes = [...state.players.values()].filter((h) => h.team === team).map((h) => h.heroType);
      expect(new Set(heroes).size, team).toBe(heroes.length);
    }
    // O top e a dupla já começam na lane do papel; a selva não tem lane.
    const lanes = bots.filter((b) => b.team === "red").map((b) => [world.bots.get(b.id)!.role, world.bots.get(b.id)!.lane]);
    expect(Object.fromEntries(lanes)).toEqual({ top: "top", carry: "bot", support: "bot", jungle: undefined });
  });

  it("a Solane dos bots é sempre o Balonelson, e nenhum outro bot usa esse nome", () => {
    const { state, join } = lobby(4);
    join("a");
    const world = createWorld(state);
    const bots = fillWithBots(world, RULES, "princesa");
    expect(bots.every((b) => b.name === SOLANE_BOT_NAME)).toBe(true);

    for (let seed = 1; seed <= 30; seed++) {
      const { state: s, join: j } = lobby(4);
      j("a");
      let x = seed;
      const rng = () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
      const w = createWorld(s);
      for (const b of fillWithBots(w, RULES, undefined, rng)) {
        expect(b.name === SOLANE_BOT_NAME, `${b.heroType} ${b.name}`).toBe(b.heroType === "princesa");
      }
    }
  });

  it("no 2v2 (1 lane) os bots não têm papel", () => {
    const { state, join } = lobby(2);
    join("a");
    const world = createWorld(state);
    for (const b of fillWithBots(world, RULES)) expect(world.bots.get(b.id)!.role).toBeUndefined();
  });

  it("trocar de herói atualiza HP e mana e desmarca o pronto", () => {
    const { state, join } = lobby();
    const a = join("a");
    a.ready = true;
    expect(setHeroType(state, a, "maga")).toBe(true);
    expect(a.heroType).toBe("maga");
    expect([a.maxHp, a.hp, a.maxMana]).toEqual([HEROES.maga.hp, HEROES.maga.hp, HEROES.maga.mana]);
    expect(a.ready).toBe(false);
  });

  it("cada herói só uma vez por time: recusa o de um aliado, o outro time pode repetir", () => {
    const { state, join } = lobby(3);
    const a = join("a"); // azul
    const b = join("b"); // vermelho
    const c = join("c"); // azul
    expect([a.heroType, b.heroType, c.heroType]).toEqual(["cavaleiro", "cavaleiro", "maga"]);
    c.ready = true;
    expect(setHeroType(state, c, "cavaleiro")).toBe(false); // a já tem
    expect([c.heroType, c.ready]).toEqual(["maga", true]);
    expect(setHeroType(state, b, "maga")).toBe(true); // c é do outro time
    expect(setHeroType(state, a, "monge")).toBe(true);
    expect(setHeroType(state, c, "cavaleiro")).toBe(true); // a largou
  });

  it("trocar de time com um herói que o time novo já tem fica com um livre", () => {
    const { state, join } = lobby(3);
    const a = join("a"); // azul, cavaleiro
    const b = join("b"); // vermelho, cavaleiro
    expect(setHeroType(state, a, "maga")).toBe(true);
    join("c"); // azul, cavaleiro
    expect(setTeam(state, b, "blue", RULES)).toBe(true);
    expect(b.heroType).toBe("arqueiro"); // cavaleiro e maga já são do azul
    expect(b.ready).toBe(false);
    expect(b.maxHp).toBe(HEROES.arqueiro.hp);
    // Sem repetição no time novo, fica com o que tinha.
    expect(setTeam(state, a, "red", RULES)).toBe(true);
    expect(a.heroType).toBe("maga");
  });

  it("aleatório sorteia só entre os livres do time, sem repetir o atual", () => {
    const { state, join } = lobby(4);
    const a = join("a");
    join("b");
    const c = join("c");
    join("d");
    const e = join("e");
    const allies = new Set([a.heroType, c.heroType]);
    for (let i = 0; i < 200; i++) {
      const before = e.heroType;
      const pick = randomHero(state, e);
      expect(pick).toBe(e.heroType);
      expect(pick).not.toBe(before);
      expect(allies.has(pick)).toBe(false);
    }
    // O sorteio cobre todos os livres.
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) seen.add(randomHero(state, e));
    expect(seen.size).toBe(HERO_TYPES.length - allies.size);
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
    const world = createWorld(state);
    startMatch(world);
    expect(state.phase).toBe("playing");
    expect(state.time).toBe(0);
    expect(world.nextWaveAt).toBe(WAVE.firstWaveSeconds * 1000);
    expect(a.hp).toBe(a.maxHp);
    for (const h of [a, b, c]) expect(h.gold).toBe(GOLD.start);
    for (const h of [a, b, c]) {
      const spawn = getSpawnPoint(laneMap, h.team as "blue" | "red");
      expect(Math.hypot(h.x - spawn.x, h.y - spawn.y)).toBeLessThanOrEqual(90);
    }
    expect(a.x === c.x && a.y === c.y).toBe(false); // mesmo time, posições diferentes
  });

  it("o formato escolhe o mapa: 2v2 na lane única, 3v3 e 4v4 nas 2 lanes", () => {
    for (const [size, mapId, towers] of [
      [2, "lane1", 6],
      [3, "lane2", 10],
      [4, "lane2", 10],
    ] as const) {
      const { state, join } = lobby(size);
      const a = join("a");
      join("b");
      const world = createWorld(state);
      startMatch(world);
      expect(state.mapId, `${size}v${size}`).toBe(mapId);
      expect(world.map.id).toBe(mapId);
      expect(state.towers.size).toBe(towers);
      const spawn = world.map.spawns[a.team as "blue" | "red"];
      expect(Math.hypot(a.x - spawn.x, a.y - spawn.y)).toBeLessThanOrEqual(90);
    }
  });
});

describe("sala contra bots", () => {
  const BOTS: LobbyRules = { mode: "bots" };

  function botsLobby(teamSize = 2) {
    const state = new MatchState();
    state.teamSize = teamSize;
    state.mode = "bots";
    const join = (id: string) => {
      const hero = createHero(id, id, HUMAN_TEAM, freeHero(state, HUMAN_TEAM, undefined, "cavaleiro"), 0, 0);
      state.players.set(id, hero);
      if (!state.hostId) state.hostId = id;
      return hero;
    };
    return { state, join };
  }

  it("os humanos ficam todos no azul e não dá para trocar para o vermelho", () => {
    const { state, join } = botsLobby();
    const a = join("a");
    const b = join("b");
    expect([a.team, b.team]).toEqual([HUMAN_TEAM, HUMAN_TEAM]);
    expect(setTeam(state, a, "red", BOTS)).toBe(false);
    expect(a.team).toBe("blue");
  });

  it("só cabem humanos até o tamanho do time azul", () => {
    const { state, join } = botsLobby(2);
    join("a");
    expect(hasRoom(state, BOTS)).toBe(true);
    join("b");
    expect(hasRoom(state, BOTS)).toBe(false);
  });

  it("começa com 1 jogador pronto; os bots completam o azul e o vermelho", () => {
    const { state, join } = botsLobby(3);
    const a = join("a");
    expect(canStart(state, BOTS)).toBe(false);
    a.ready = true;
    expect(canStart(state, BOTS)).toBe(true);
    const world = createWorld(state);
    const bots = fillWithBots(world, BOTS);
    expect(bots.filter((h) => h.team === "blue")).toHaveLength(2);
    expect(bots.filter((h) => h.team === "red")).toHaveLength(3);
  });

  it("na sala de amigos, 1 jogador sozinho não começa (sem DEV_SOLO)", () => {
    const { state, join } = lobby();
    join("a").ready = true;
    expect(canStart(state, { mode: "amigos" })).toBe(false);
  });

  it("só o dono muda a dificuldade dos bots, e só para uma que existe", () => {
    const { state, join } = botsLobby();
    const a = join("a");
    const b = join("b");
    expect(state.botDifficulty).toBe("normal");
    expect(setBotDifficulty(state, b, "dificil")).toBe(false);
    expect(setBotDifficulty(state, a, "impossivel")).toBe(false);
    expect(setBotDifficulty(state, a, "dificil")).toBe(true);
    expect(state.botDifficulty).toBe("dificil");
  });
});
