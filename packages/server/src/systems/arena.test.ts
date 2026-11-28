import { describe, expect, it } from "vitest";
import { ARENA, ZONE, skillBlockedReason, zoneScore, type GameMode, type HeroType } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import { createWorld, type World } from "../world";
import { buyItem } from "./shop";
import { createHero, killHero } from "./heroLifecycle";
import { balancedTeam, fillWithBots, setGameMode, startMatch, type LobbyRules } from "./lobby";
import { startRecall } from "./recall";
import { applyDamage, healHero } from "./damage";
import { castSkill } from "./skills";
import { shield } from "./status";
import { revealHero } from "./vision";

const RULES: LobbyRules = { devSolo: true };

/** Sala no modo arena, com estes heróis humanos, já começada. */
function arenaMatch(humans: { id: string; heroType?: HeroType }[] = [{ id: "a" }, { id: "b" }], mode: GameMode = "arena"): World {
  const state = new MatchState();
  const world = createWorld(state);
  for (const h of humans) {
    state.players.set(h.id, createHero(h.id, h.id, balancedTeam(state, RULES), h.heroType ?? "cavaleiro", 0, 0));
    if (!state.hostId) state.hostId = h.id;
  }
  expect(setGameMode(state, state.players.get(state.hostId)!, mode, RULES)).toBe(true);
  startMatch(world);
  return world;
}

describe("modo arena", () => {
  it("só o dono muda o modo, no lobby, e mudar desmarca o pronto", () => {
    const state = new MatchState();
    const a = createHero("a", "a", "blue", "cavaleiro", 0, 0);
    const b = createHero("b", "b", "red", "maga", 0, 0);
    state.players.set("a", a);
    state.players.set("b", b);
    state.hostId = "a";
    a.ready = b.ready = true;
    expect(setGameMode(state, b, "arena", RULES)).toBe(false);
    expect(state.gameMode).toBe("moba");
    expect(setGameMode(state, a, "arena", RULES)).toBe(true);
    expect(state.gameMode).toBe("arena");
    expect([a.ready, b.ready]).toEqual([false, false]);
  });

  it("começa no mapa da arena, sem torres, monstros nem runas, no nível fixo e sem ouro", () => {
    const world = arenaMatch();
    const { state } = world;
    expect(state.mapId).toBe("arena");
    expect(world.map.arena).toBe(true);
    expect([state.towers.size, state.monsters.size, state.runes.size]).toEqual([0, 0, 0]);
    state.players.forEach((h) => {
      expect(h.level).toBe(ARENA.startLevel);
      expect(h.gold).toBe(0);
      expect(h.hp).toBe(h.maxHp);
    });
    run(world, 40_000);
    expect(state.minions.size).toBe(0);
    state.players.forEach((h) => expect(h.gold).toBe(0));
  });

  it("não tem loja nem retorno", () => {
    const world = arenaMatch();
    const a = world.state.players.get("a")!;
    a.gold = 5000;
    expect(buyItem(world, a, "botas")).toBe(false);
    a.x += 400;
    expect(startRecall(world, a)).toBe(false);
  });

  it("abate vale ponto sem ouro nem XP, e renascer leva ARENA.respawnSeconds", () => {
    const world = arenaMatch();
    const { state } = world;
    const a = state.players.get("a")!;
    const b = state.players.get("b")!;
    killHero(world, b, "a");
    expect(state.killsBlue).toBe(1);
    expect([a.gold, a.xp, a.level]).toEqual([0, 0, ARENA.startLevel]);
    expect(b.respawnAt - state.time).toBe(ARENA.respawnSeconds * 1000);
    run(world, ARENA.respawnSeconds * 1000 + 100);
    expect(b.dead).toBe(false);
  });

  it("termina quando um time chega a ARENA.killsToWin abates", () => {
    const world = arenaMatch();
    const { state } = world;
    const b = state.players.get("b")!;
    for (let i = 0; i < ARENA.killsToWin; i++) {
      b.dead = false;
      killHero(world, b, "a");
      tick(world);
    }
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe("blue");
  });

  it("no fim do tempo ganha quem tem mais abates", () => {
    const world = arenaMatch();
    const { state } = world;
    killHero(world, state.players.get("a")!, "b");
    run(world, ARENA.durationSeconds * 1000 - 1000);
    expect(state.phase).toBe("playing");
    run(world, 2000);
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe("red");
  });

  it("empatado no fim do tempo, avisa a morte súbita e o próximo abate decide", () => {
    const world = arenaMatch();
    const { state } = world;
    const events: string[] = [];
    state.time = ARENA.durationSeconds * 1000 - 50;
    tick(world);
    events.push(...world.events.map((e) => e.type));
    world.events.length = 0;
    expect(state.phase).toBe("playing");
    expect(events).toContain("suddenDeath");
    run(world, 5000);
    expect(world.events.some((e) => e.type === "suddenDeath")).toBe(false);
    killHero(world, state.players.get("a")!, "b");
    tick(world);
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe("red");
  });

  it("a ultimate começa vazia e carrega com dano em herói inimigo, cura e escudo em aliado", () => {
    const world = arenaMatch([{ id: "a" }, { id: "b" }, { id: "c" }]);
    const { state } = world;
    const a = state.players.get("a")!; // azul
    const b = state.players.get("b")!; // vermelho
    const c = state.players.get("c")!; // azul
    expect(a.ultCharge).toBe(0);
    expect(skillBlockedReason(a, "R", state.time)).toBe("charge");
    expect(castSkill(world, a, "R", a)).toBe(false);

    applyDamage(world, b, 200, "a", { type: "verdadeiro" });
    const dealt = b.maxHp - b.hp;
    expect(a.ultCharge).toBeCloseTo(dealt / ARENA.ultChargeAmount);

    // Curar ou proteger a si mesmo não carrega; um aliado, sim.
    const before = a.ultCharge;
    a.hp -= 100;
    healHero(world, a, 100, "a");
    shield(world, a, 100, 3, "a");
    expect(a.ultCharge).toBe(before);
    c.hp -= 100;
    healHero(world, c, 100, "a");
    shield(world, c, 70, 3, "a");
    expect(a.ultCharge).toBeCloseTo(before + 170 / ARENA.ultChargeAmount);
  });

  it("com a carga cheia o R sai, zera a carga e não entra em recarga", () => {
    const world = arenaMatch();
    const a = world.state.players.get("a")!;
    a.ultCharge = 1;
    expect(castSkill(world, a, "R", a)).toBe(true);
    expect(a.ultCharge).toBe(0);
    expect(a.rReadyAt).toBe(0);
  });

  it("a ultimate carrega sozinha ARENA.ultChargePerSecond por segundo", () => {
    const world = arenaMatch();
    run(world, 10_000);
    world.state.players.forEach((h) => expect(h.ultCharge).toBeCloseTo(10 * ARENA.ultChargePerSecond, 5));
  });

  it("cura fora de combate em vez da base: espera ARENA.regenDelaySeconds sem dano nem ataque", () => {
    const world = arenaMatch();
    const { state } = world;
    const a = state.players.get("a")!;
    // Na própria base, mas acabou de levar dano: só a regeneração normal.
    applyDamage(world, a, a.maxHp / 2, "b", { type: "verdadeiro" });
    const hurt = a.hp;
    run(world, 2000);
    expect(a.hp - hurt).toBeLessThan(a.maxHp * 0.02);
    run(world, 2500);
    expect(a.hp - hurt).toBeGreaterThan(a.maxHp * ARENA.regenHpFractionPerSecond);
    // Atacar (ou usar habilidade) também adia, mesmo sem acertar ninguém.
    a.hp = a.maxHp / 2;
    revealHero(world, "a");
    run(world, 2000);
    expect(a.hp - a.maxHp / 2).toBeLessThan(a.maxHp * 0.02);
  });

  it("no MOBA a base continua curando e não há cura fora de combate", () => {
    const state = new MatchState();
    const world = createWorld(state);
    state.players.set("a", createHero("a", "a", "blue", "cavaleiro", 0, 0));
    state.players.set("b", createHero("b", "b", "red", "cavaleiro", 0, 0));
    startMatch(world);
    const a = state.players.get("a")!;
    a.hp = a.maxHp / 2;
    run(world, 5000);
    expect(a.hp - a.maxHp / 2).toBeGreaterThan(a.maxHp * 0.3); // 12%/s da base
    a.x = world.map.widthPx / 2;
    a.y = world.map.heightPx / 2;
    a.hp = a.maxHp / 2;
    run(world, 5000);
    expect(a.hp - a.maxHp / 2).toBeLessThan(a.maxHp * 0.05);
  });

  it("o MOBA continua igual: lane, ouro inicial e nível 1", () => {
    const world = newWorld();
    const state = world.state;
    state.phase = "lobby";
    state.players.set("a", createHero("a", "a", "blue", "cavaleiro", 0, 0));
    startMatch(world);
    expect(state.mapId).toBe("lane1");
    const a = state.players.get("a")!;
    expect(a.level).toBe(1);
    // A ultimate fica sempre cheia; quem segura é a recarga.
    a.level = 5;
    a.mana = a.maxMana;
    a.ultCharge = 1;
    expect(castSkill(world, a, "R", a)).toBe(true);
    expect(a.ultCharge).toBe(1);
    expect(a.rReadyAt).toBeGreaterThan(state.time);
  });

  it.each([1, 2, 3])("2v2 só de bots (sorteio %i): brigam e a partida acaba", (seed) => {
    let s = seed * 9973;
    const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const state = new MatchState();
    const world = createWorld(state);
    state.players.set("a", createHero("a", "a", "blue", "cavaleiro", 0, 0));
    state.hostId = "a";
    setGameMode(state, state.players.get("a")!, "arena", RULES);
    // Ninguém humano: os bots completam os dois times, como na sala.
    state.players.delete("a");
    fillWithBots(world, RULES, undefined, rng);
    startMatch(world);
    for (let t = 0; t < (ARENA.durationSeconds + 120) * 1000 && state.phase === "playing"; t += 50) tick(world);
    expect(state.killsBlue + state.killsRed).toBeGreaterThanOrEqual(5);
    expect(state.phase).toBe("ended");
    state.players.forEach((h) => {
      expect(h.x).toBeGreaterThan(0);
      expect(h.x).toBeLessThan(world.map.widthPx);
    });
  });
});

describe("modo zona", () => {
  /** Zona com "a" (azul) e "b" (vermelho); `at` põe um herói no centro da zona ou longe dela. */
  function zoneMatch() {
    const world = arenaMatch([{ id: "a" }, { id: "b" }], "zona");
    const center = world.map.zones[0]!;
    const a = world.state.players.get("a")!;
    const b = world.state.players.get("b")!;
    const place = (h: typeof a, inside: boolean) => {
      h.x = inside ? center.x : center.x - ZONE.radius - 200;
      h.y = center.y;
      world.paths.delete(h.id);
    };
    return { world, state: world.state, a, b, place };
  }

  it("usa o mapa da arena e começa zerada", () => {
    const { world, state } = zoneMatch();
    expect(state.mapId).toBe("arena");
    expect(world.map.zones.length).toBe(1);
    expect([state.zoneBlue, state.zoneRed, state.zoneTeam]).toEqual([0, 0, ""]);
  });

  it("soma para quem está sozinho, para quando os dois estão dentro e guarda os pontos na troca", () => {
    const { world, state, a, b, place } = zoneMatch();
    place(a, true);
    place(b, false);
    run(world, 10_000);
    expect(state.zoneTeam).toBe("blue");
    expect(zoneScore(state, "blue", state.time)).toBeCloseTo(10 * ZONE.pointsPerSecond, 0);
    place(b, true);
    tick(world);
    expect(state.zoneTeam).toBe("contested");
    const banked = zoneScore(state, "blue", state.time);
    run(world, 5000);
    place(a, true);
    place(b, true);
    expect(zoneScore(state, "blue", state.time)).toBe(banked);
    expect(zoneScore(state, "red", state.time)).toBe(0);
  });

  it("termina quando um time chega a ZONE.pointsToWin (abates não decidem)", () => {
    const { world, state, a, b, place } = zoneMatch();
    for (let i = 0; i < ARENA.killsToWin + 2; i++) {
      b.dead = false;
      killHero(world, b, "a");
    }
    tick(world);
    expect(state.phase).toBe("playing");
    b.dead = false;
    place(a, false);
    place(b, true);
    for (let t = 0; t < (ZONE.pointsToWin / ZONE.pointsPerSecond + 5) * 1000 && state.phase === "playing"; t += 50) {
      place(a, false);
      place(b, true);
      tick(world);
    }
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe("red");
    expect(state.endReason).toBe("zona");
  });

  it("no fim do tempo ganha quem tem mais pontos; 0 a 0, morte súbita até alguém dominar", () => {
    const { world, state, a, b, place } = zoneMatch();
    const keepOut = () => {
      place(a, false);
      place(b, false);
    };
    keepOut();
    for (let t = 0; t < ARENA.durationSeconds * 1000 + 100; t += 50) {
      keepOut();
      tick(world);
      if (world.events.some((e) => e.type === "suddenDeath")) break;
    }
    expect(state.phase).toBe("playing");
    expect(world.events.some((e) => e.type === "suddenDeath")).toBe(true);
    place(a, true);
    place(b, false);
    run(world, 200);
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe("blue");
    expect(state.endReason).toBe("tempo");
  });

  it.each([1, 2, 3])("2v2 só de bots (sorteio %i): ocupam a zona e a partida acaba", (seed) => {
    let s = seed * 9973;
    const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const state = new MatchState();
    const world = createWorld(state);
    state.players.set("a", createHero("a", "a", "blue", "cavaleiro", 0, 0));
    state.hostId = "a";
    setGameMode(state, state.players.get("a")!, "zona", RULES);
    state.players.delete("a");
    fillWithBots(world, RULES, undefined, rng);
    startMatch(world);
    let empty = 0;
    for (let t = 0; t < (ARENA.durationSeconds + 120) * 1000 && state.phase === "playing"; t += 50) {
      tick(world);
      if (!state.zoneTeam) empty += 50;
    }
    expect(state.phase).toBe("ended");
    expect(Math.max(zoneScore(state, "blue", state.time), zoneScore(state, "red", state.time))).toBeGreaterThan(30);
    // Os bots ficam na zona: vazia só no começo e de vez em quando.
    expect(empty).toBeLessThan(40_000);
  });
});
