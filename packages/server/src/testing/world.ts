// Utilitários de teste: um World em partida e o mesmo tick da room.

import { MatchState } from "@moba/shared/schema";
import { simulate } from "../systems/simulate";
import { createMonstersFromMap } from "../systems/monsters";
import { createRunesFromMap } from "../systems/runes";
import { createTowersFromMap } from "../systems/structures";
import { gameMap, type MapId } from "@moba/shared";
import { createWorld, type World } from "../world";

export const TICK = 50;

/** Por padrão sem ondas de minion, para os testes de herói/torre não terem interferência. */
export function newWorld(
  options: { towers?: boolean; waves?: boolean; monsters?: boolean; runes?: boolean; map?: MapId } = {},
): World {
  const state = new MatchState();
  state.phase = "playing";
  const map = gameMap(options.map ?? "lane1");
  if (options.towers) createTowersFromMap(state, map);
  if (options.monsters) createMonstersFromMap(state, map);
  if (options.runes) createRunesFromMap(state, map);
  const world = createWorld(state, { map });
  if (!options.waves) world.nextWaveAt = Infinity;
  return world;
}

export function tick(world: World, ms = TICK): void {
  simulate(world, ms);
}

export function run(world: World, ms: number): void {
  for (let t = 0; t < ms; t += TICK) tick(world);
}

/** Pontas da lane do mapa padrão (de 1 lane), para posicionar unidades nos testes. */
const LANE_POINTS = gameMap("lane1").lanes[0]!.points;
export const LANE = { blue: LANE_POINTS[0]!, red: LANE_POINTS[LANE_POINTS.length - 1]! };
