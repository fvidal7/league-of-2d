import { describe, expect, it } from "vitest";
import type { MatchLog, MatchLogPlayer } from "./matchLog";
import { matchHighlights, matchSummary, type MatchSummary, type MatchSummaryPlayer } from "./matchSummary";

function logPlayer(id: string, over: Partial<MatchLogPlayer> = {}): MatchLogPlayer {
  return {
    id,
    name: id,
    bot: false,
    heroType: "cavaleiro",
    team: "blue",
    lanePick: "",
    role: "",
    level: 6,
    kills: 0,
    deaths: 0,
    assists: 0,
    netWorth: 3000,
    items: ["botas"],
    potions: 0,
    left: false,
    disconnects: 0,
    botTakeover: false,
    botSeconds: 0,
    damageToHeroes: 0,
    damageToStructures: 0,
    damageToUnits: 0,
    damageTaken: 0,
    healAllies: 0,
    healSelf: 0,
    shieldAllies: 0,
    shieldSelf: 0,
    minionKills: 0,
    monsterKills: 0,
    deadMs: 0,
    ...over,
  };
}

function summaryPlayer(id: string, over: Partial<MatchSummaryPlayer> = {}): MatchSummaryPlayer {
  return {
    id,
    name: id,
    heroType: "cavaleiro",
    team: "blue",
    bot: false,
    left: false,
    level: 5,
    kills: 0,
    deaths: 0,
    assists: 0,
    damageToHeroes: 0,
    damageTaken: 0,
    healShield: 0,
    cs: 0,
    netWorth: 0,
    gems: 0,
    items: [],
    ...over,
  };
}

function summary(players: MatchSummaryPlayer[]): MatchSummary {
  return { durationMs: 600_000, winner: "blue", endReason: "nexus", killsBlue: 0, killsRed: 0, players };
}

describe("matchSummary", () => {
  it("junta cura e escudo nos aliados e os últimos golpes, sem contar o que fez em si mesmo", () => {
    const log = {
      durationMs: 612_300,
      winner: "red",
      endReason: "rendicao",
      killsBlue: 4,
      killsRed: 9,
      players: [
        logPlayer("a", { healAllies: 300, shieldAllies: 120, healSelf: 999, shieldSelf: 50, minionKills: 40, monsterKills: 6 }),
        logPlayer("b", { assists: undefined, left: true }),
      ],
    } as unknown as MatchLog;
    const s = matchSummary(log);
    expect(s).toMatchObject({ durationMs: 612_300, winner: "red", endReason: "rendicao", killsBlue: 4, killsRed: 9 });
    expect(s.players[0]).toMatchObject({ healShield: 420, cs: 46, items: ["botas"] });
    expect(s.players[1]).toMatchObject({ assists: 0, left: true });
  });
});

describe("matchHighlights", () => {
  it("escolhe o melhor de cada destaque", () => {
    const h = matchHighlights(
      summary([
        summaryPlayer("a", { kills: 7, damageToHeroes: 9000, cs: 30, netWorth: 5000 }),
        summaryPlayer("b", { kills: 2, damageToHeroes: 4000, healShield: 1500, cs: 80, netWorth: 6000 }),
      ]),
    );
    expect(Object.fromEntries(h.map((x) => [x.kind, [x.playerId, x.value]]))).toEqual({
      kills: ["a", 7],
      damageToHeroes: ["a", 9000],
      healShield: ["b", 1500],
      netWorth: ["b", 6000],
      cs: ["b", 80],
    });
  });

  it("no empate fica quem morreu menos e deixa de fora o destaque em que ninguém pontuou", () => {
    const h = matchHighlights(
      summary([summaryPlayer("a", { kills: 3, deaths: 4 }), summaryPlayer("b", { kills: 3, deaths: 1 })]),
    );
    expect(h.map((x) => [x.kind, x.playerId])).toEqual([["kills", "b"]]);
  });
});
