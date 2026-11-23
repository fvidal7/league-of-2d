import { describe, expect, it } from "vitest";
import type { MatchLog, MatchLogPlayer } from "@moba/shared";
import { filterLogs, heroRows, percentile, statsReport } from "./statsReport";

function player(id: string, heroType: string, team: "blue" | "red", extra: Partial<MatchLogPlayer> = {}): MatchLogPlayer {
  return {
    id,
    name: id,
    bot: false,
    heroType,
    team,
    lanePick: "",
    role: "",
    level: 6,
    kills: 2,
    deaths: 1,
    netWorth: 5000,
    items: [],
    potions: 0,
    left: false,
    disconnects: 0,
    botTakeover: false,
    botSeconds: 0,
    damageToHeroes: 1000,
    damageToStructures: 0,
    damageToUnits: 0,
    damageTaken: 0,
    healAllies: 0,
    healSelf: 0,
    shieldAllies: 0,
    shieldSelf: 0,
    minionKills: 40,
    monsterKills: 0,
    deadMs: 0,
    ...extra,
  };
}

function log(extra: Partial<MatchLog> = {}): MatchLog {
  return {
    id: "x",
    version: "dev",
    roomId: "ABCD",
    mode: "amigos",
    botDifficulty: "normal",
    teamSize: 1,
    mapId: "lane1",
    startedAt: "2026-11-20T15:00:00",
    endedAt: "2026-11-20T15:10:00",
    durationMs: 600_000,
    winner: "blue",
    endReason: "nexus",
    killsBlue: 2,
    killsRed: 1,
    timeline: { towers: [{ t: 300, id: "outer_red", team: "red", tier: "outer", lane: "mid" }], kills: [], epic: [], runes: [], lateWaves: null },
    players: [player("a", "maga", "blue"), player("b", "ninja", "red", { bot: true })],
    ...extra,
  };
}

describe("pnpm stats", () => {
  it("percentil numa lista em ordem", () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(percentile([], 0.5)).toBe(0);
  });

  it("filtra por período, formato, só humanos e só simulação", () => {
    const logs = [
      log({ id: "old", startedAt: "2026-11-10T12:00:00" }),
      log({ id: "2v2", teamSize: 2 }),
      log({ id: "sim", mode: "sim" }),
      log({ id: "bots", players: [player("x", "maga", "blue", { bot: true })] }),
      log({ id: "ok" }),
    ];
    const ids = (f: Parameters<typeof filterLogs>[1]) => filterLogs(logs, f).map((l) => l.id);
    expect(ids({ since: "2026-11-15" })).toEqual(["2v2", "sim", "bots", "ok"]);
    expect(ids({ until: "2026-11-15" })).toEqual(["old"]);
    expect(ids({ teamSize: 2 })).toEqual(["2v2"]);
    expect(ids({ only: "sim" })).toEqual(["sim"]);
    expect(ids({ only: "humanos" })).toEqual(["old", "2v2", "ok"]);
  });

  it("vitórias por herói contam só partidas com vencedor; só humanos tira os bots", () => {
    const logs = [
      log(),
      log({ winner: "red" }),
      log({ winner: "", endReason: "limite", players: [player("a", "maga", "blue", { kills: 8 })] }),
    ];
    const maga = heroRows(logs, false).find((r) => r.heroType === "maga")!;
    expect(maga).toMatchObject({ games: 3, decided: 2, wins: 1, kills: 4, damageToHeroes: 1000, lastHits: 40 });
    expect(heroRows(logs, true).map((r) => r.heroType)).toEqual(["maga"]);
  });

  it("resumo: duração por formato, motivo, primeira torre e a tabela de heróis", () => {
    const logs = [
      log({ durationMs: 8 * 60_000 }),
      log({ durationMs: 12 * 60_000, winner: "red" }),
      log({ teamSize: 2, durationMs: 15 * 60_000 }),
      log({ winner: "", endReason: "limite", durationMs: 30 * 60_000, timeline: { towers: [], kills: [], epic: [], runes: [], lateWaves: null } }),
    ];
    const text = statsReport(logs);
    expect(text).toContain("Partidas: 4");
    expect(text).toContain("1v1: mediana 8:00");
    expect(text).toContain("n=2");
    expect(text).toContain("2v2: mediana 15:00");
    expect(text).toContain("Motivo do fim: nexus 3 · limite 1");
    expect(text).toContain("Vitórias: azul 2 × 1 vermelho");
    // A torre vermelha caiu: quem derrubou foi o azul, que venceu 2 das 3.
    expect(text).toContain("quem derrubou venceu 2 de 3 (67%)");
    expect(text).toMatch(/Sonya\s+4\s+67% \(2\/3\)/);
    expect(statsReport([])).toBe("Nenhuma partida com esses filtros.");
  });
});
