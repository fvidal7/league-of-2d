// Torres e nexus: criação a partir do mapa, destruição e fim de partida.

import {
  GOLD,
  getObjectLayer,
  getProperty,
  isBaseExposed,
  isTeam,
  isTowerTier,
  towerStats,
  type GameMap,
  type MatchEndReason,
  type Team,
} from "@moba/shared";
import { Tower, type MatchState } from "@moba/shared/schema";
import { mapGrid } from "../grid";
import type { World } from "../world";
import { giveGold } from "./rewards";

/** Cria as estruturas dos dois times a partir da camada de objetos do mapa. */
export function createTowersFromMap(state: MatchState, map: GameMap): void {
  for (const obj of getObjectLayer(map.tiled, "objects").objects) {
    if (obj.type !== "tower") continue;
    const team = getProperty(obj, "team");
    const tier = getProperty(obj, "tier");
    if (!isTeam(team) || !isTowerTier(tier)) continue;
    const tower = new Tower();
    tower.id = obj.name;
    tower.team = team;
    tower.tier = tier;
    tower.lane = String(getProperty(obj, "lane") ?? "");
    tower.x = obj.x;
    tower.y = obj.y;
    tower.hp = tower.maxHp = towerStats(tier).hp;
    state.towers.set(tower.id, tower);
  }
}

export function otherTeam(team: string): Team {
  return team === "blue" ? "red" : "blue";
}

/** Estrutura destruída: ouro para o time que derrubou e, se for o nexus, fim de jogo. */
export function destroyTower(world: World, tower: Tower): void {
  const { state } = world;
  tower.dead = true;
  tower.hp = 0;
  tower.targetId = "";
  // Os escombros não bloqueiam: o caminho passa por onde a torre estava.
  const fallen: string[] = [];
  state.towers.forEach((t) => {
    if (t.dead) fallen.push(t.id);
  });
  world.grid = mapGrid(world.map, fallen);
  world.events.push({
    type: "towerDown",
    payload: { towerId: tower.id, team: tower.team as Team, tier: tower.tier, lane: tower.lane },
  });
  // Caiu a última torre do time: a base fica exposta (só acontece uma vez por time).
  if (tower.tier !== "nexus" && isBaseExposed(state.towers.values(), tower.team)) {
    world.events.push({ type: "baseExposed", payload: { team: tower.team as Team } });
  }
  const winners = otherTeam(tower.team);
  state.players.forEach((hero) => {
    if (hero.team === winners) giveGold(world, hero, GOLD.towerPerTeamMember, tower);
  });
  if (tower.tier === "nexus") endMatch(world, winners, "nexus");
}

/** Encerra a partida; `reason` vai para o registro da partida (matchLog.ts). */
export function endMatch(world: World, winner: Team, reason: MatchEndReason): void {
  const { state } = world;
  if (state.phase === "ended") return;
  state.phase = "ended";
  state.winner = winner;
  state.endReason = reason;
  world.endReason = reason;
  world.paths.clear();
  state.players.forEach((hero) => (hero.targetId = ""));
  state.towers.forEach((tower) => (tower.targetId = ""));
}
