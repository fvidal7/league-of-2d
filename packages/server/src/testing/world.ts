// Utilitários de teste: um World em partida e o tick com os sistemas na mesma ordem da room.
import { CollisionGrid, laneMap } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { updateHeroCombat } from "../systems/combat";
import { updateRegen, updateRespawn } from "../systems/heroLifecycle";
import { updateMovement } from "../systems/movement";
import { updateProjectiles } from "../systems/projectiles";
import { createTowersFromMap } from "../systems/structures";
import { updateTowers } from "../systems/towerAI";
import { createWorld, type World } from "../world";

export const TICK = 50;
const grid = CollisionGrid.fromMap(laneMap);

export function newWorld(options: { towers?: boolean } = {}): World {
  const state = new MatchState();
  state.phase = "playing";
  if (options.towers) createTowersFromMap(state);
  return createWorld(state, grid);
}

export function tick(world: World, ms = TICK): void {
  if (world.state.phase !== "playing") return;
  world.state.time += ms;
  updateRespawn(world);
  updateHeroCombat(world);
  updateTowers(world);
  updateMovement(world.state, world.paths, ms / 1000);
  updateProjectiles(world, ms / 1000);
  updateRegen(world);
}

export function run(world: World, ms: number): void {
  for (let t = 0; t < ms; t += TICK) tick(world);
}
