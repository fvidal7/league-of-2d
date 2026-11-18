// Torres e nexus: criação a partir do mapa, destruição e fim de partida.

import { GOLD, NEXUS, TOWER, getObjectLayer, getProperty, isTeam, isTowerTier, laneMap, type Team } from "@moba/shared";
import { Tower, type MatchState } from "@moba/shared/schema";
import type { World } from "../world";
import { giveGold } from "./rewards";

/** Cria as estruturas dos dois times a partir da camada de objetos do mapa. */
export function createTowersFromMap(state: MatchState): void {
  for (const obj of getObjectLayer(laneMap, "objects").objects) {
    if (obj.type !== "tower") continue;
    const team = getProperty(obj, "team");
    const tier = getProperty(obj, "tier");
    if (!isTeam(team) || !isTowerTier(tier)) continue;
    const tower = new Tower();
    tower.id = obj.name;
    tower.team = team;
    tower.tier = tier;
    tower.x = obj.x;
    tower.y = obj.y;
    tower.hp = tower.maxHp = tier === "nexus" ? NEXUS.hp : TOWER.hp;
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
  world.events.push({
    type: "towerDown",
    payload: { towerId: tower.id, team: tower.team as Team, tier: tower.tier },
  });
  const winners = otherTeam(tower.team);
  state.players.forEach((hero) => {
    if (hero.team === winners) giveGold(world, hero, GOLD.towerPerTeamMember, tower);
  });
  if (tower.tier === "nexus") endMatch(world, winners);
}

export function endMatch(world: World, winner: Team): void {
  const { state } = world;
  if (state.phase === "ended") return;
  state.phase = "ended";
  state.winner = winner;
  world.paths.clear();
  state.players.forEach((hero) => (hero.targetId = ""));
  state.towers.forEach((tower) => (tower.targetId = ""));
}
