// Utilitários de teste: um World em partida e o mesmo tick da room.

import { MatchState } from "@moba/shared/schema";
import { simulate } from "../systems/simulate";
import { createMonstersFromMap } from "../systems/monsters";
import { createRunesFromMap } from "../systems/runes";
import { createTowersFromMap } from "../systems/structures";
import { gameGrid } from "../grid";
import { createWorld, type World } from "../world";

export const TICK = 50;
const grid = gameGrid;

/** Por padrão sem ondas de minion, para os testes de herói/torre não terem interferência. */
export function newWorld(options: { towers?: boolean; waves?: boolean; monsters?: boolean; runes?: boolean } = {}): World {
  const state = new MatchState();
  state.phase = "playing";
  if (options.towers) createTowersFromMap(state);
  if (options.monsters) createMonstersFromMap(state);
  if (options.runes) createRunesFromMap(state);
  const world = createWorld(state, grid);
  if (!options.waves) world.nextWaveAt = Infinity;
  return world;
}

export function tick(world: World, ms = TICK): void {
  simulate(world, ms);
}

export function run(world: World, ms: number): void {
  for (let t = 0; t < ms; t += TICK) tick(world);
}
