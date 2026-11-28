// Modos arena (mata-mata) e zona (dominação): fim da partida por abates, pontos da zona ou tempo, com
// morte súbita no empate. As outras diferenças desses modos ficam onde cada regra mora: renascer,
// ouro e XP em heroLifecycle, sem ondas em minionLifecycle, sem retorno em recall, sem loja em
// canUseShop (shared/src/shop.ts) e a ultimate carregada em ultCharge.ts.

import { ARENA, ZONE, arenaTimeLeftMs, zoneControl, zoneScore, type Team } from "@moba/shared";
import type { World } from "../world";
import { endMatch } from "./structures";

/**
 * Mata-mata: ganha quem chegar a ARENA.killsToWin abates. Zona: quem chegar a ZONE.pointsToWin pontos.
 * Acabando o tempo, quem tiver mais (abates ou pontos). Empatado no fim do tempo, avisa a morte súbita
 * e o próximo abate (ou o primeiro time a dominar a zona) decide.
 */
export function updateArena(world: World): void {
  const { state } = world;
  if (!world.map.arena || state.phase !== "playing") return;
  const zone = state.gameMode === "zona";
  if (zone) updateZone(world);
  const blue = zone ? zoneScore(state, "blue", state.time) : state.killsBlue;
  const red = zone ? zoneScore(state, "red", state.time) : state.killsRed;
  const leader: Team | undefined = blue > red ? "blue" : red > blue ? "red" : undefined;
  const goal = zone ? ZONE.pointsToWin : ARENA.killsToWin;
  if (leader && Math.max(blue, red) >= goal) {
    endMatch(world, leader, zone ? "zona" : "abates");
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

/**
 * Zona: quem domina agora (zoneControl). Quando muda, guarda os pontos de cada time até aqui e o
 * horário, e o placar segue somando para quem domina (zoneScore); assim o estado só muda na troca.
 */
export function updateZone(world: World): void {
  const { state } = world;
  const center = world.map.zones[0];
  if (!center) return;
  const control = zoneControl(state.players.values(), center);
  if (control === state.zoneTeam) return;
  state.zoneBlue = zoneScore(state, "blue", state.time);
  state.zoneRed = zoneScore(state, "red", state.time);
  state.zoneAt = state.time;
  state.zoneTeam = control;
}
