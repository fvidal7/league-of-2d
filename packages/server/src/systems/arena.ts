// Modos arena (mata-mata), zona (dominação) e gemas: fim da partida por abates, pontos da zona, contagem
// das gemas ou tempo, com morte súbita no empate (a mina e as gemas ficam em gems.ts). As outras diferenças desses modos ficam onde cada regra mora: renascer,
// ouro e XP em heroLifecycle, sem ondas em minionLifecycle, sem retorno em recall, sem loja em
// canUseShop (shared/src/shop.ts) e a ultimate carregada em ultCharge.ts.

import { ARENA, ZONE, arenaTimeLeftMs, teamGems, zoneControl, zoneScore, type Team } from "@moba/shared";
import type { World } from "../world";
import { gemCountdownDone } from "./gems";
import { endMatch } from "./structures";

/**
 * Mata-mata: ganha quem chegar a ARENA.killsToWin abates. Zona: quem chegar a ZONE.pointsToWin pontos.
 * Gemas: o time da contagem, quando ela termina. Acabando o tempo, quem tiver mais (abates, pontos ou
 * gemas carregadas). Empatado no fim do tempo, avisa a morte súbita e o próximo abate (ou o primeiro
 * time a dominar a zona, ou a ficar com mais gemas) decide.
 */
export function updateArena(world: World): void {
  const { state } = world;
  if (!world.map.arena || state.phase !== "playing") return;
  const mode = state.gameMode;
  if (mode === "zona") updateZone(world);
  if (mode === "gemas" && gemCountdownDone(world)) {
    endMatch(world, state.gemCountdownTeam as Team, "gemas");
    return;
  }
  const [blue, red] =
    mode === "zona"
      ? [zoneScore(state, "blue", state.time), zoneScore(state, "red", state.time)]
      : mode === "gemas"
        ? [teamGems(state.players.values(), "blue"), teamGems(state.players.values(), "red")]
        : [state.killsBlue, state.killsRed];
  const leader: Team | undefined = blue > red ? "blue" : red > blue ? "red" : undefined;
  // Gemas: só a contagem vence antes do tempo.
  const goal = mode === "zona" ? ZONE.pointsToWin : mode === "gemas" ? Infinity : ARENA.killsToWin;
  if (leader && Math.max(blue, red) >= goal) {
    endMatch(world, leader, mode === "zona" ? "zona" : "abates");
    return;
  }
  if (arenaTimeLeftMs(state.time, mode) > 0) return;
  // Gemas: com a contagem correndo no fim do tempo, ela decide.
  if (mode === "gemas" && state.gemCountdownTeam) return;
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
