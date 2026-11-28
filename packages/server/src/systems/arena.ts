// Modo arena (mata-mata): fim da partida por abates ou por tempo, com morte súbita no empate.
// As outras diferenças do modo ficam onde cada regra mora: renascer, ouro e XP em heroLifecycle,
// sem ondas em minionLifecycle, sem retorno em recall e sem loja em canUseShop (shared/src/shop.ts).

import { ARENA, arenaTimeLeftMs, type Team } from "@moba/shared";
import type { World } from "../world";
import { endMatch } from "./structures";

/**
 * Ganha quem chegar a ARENA.killsToWin abates; acabando o tempo, quem tiver mais. Empatado no fim do
 * tempo, avisa a morte súbita e o próximo abate (que desempata) decide.
 */
export function updateArena(world: World): void {
  const { state } = world;
  if (!world.map.arena || state.phase !== "playing") return;
  const blue = state.killsBlue;
  const red = state.killsRed;
  const leader: Team | undefined = blue > red ? "blue" : red > blue ? "red" : undefined;
  if (leader && Math.max(blue, red) >= ARENA.killsToWin) {
    endMatch(world, leader, "abates");
    return;
  }
  if (arenaTimeLeftMs(state.time) > 0) return;
  if (leader) {
    endMatch(world, leader, "tempo");
    return;
  }
  if (!world.suddenDeathAnnounced) {
    world.suddenDeathAnnounced = true;
    world.events.push({ type: "suddenDeath", payload: {} });
  }
}
