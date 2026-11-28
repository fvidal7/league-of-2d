// Contas do modo gemas usadas pelo servidor e pelo cliente (regras em GEMS, no balance.ts).

import { GEMS } from "./balance";
import type { Team } from "./protocol";

/** Gemas que o time carrega agora (morto não carrega: as dele caíram no chão). */
export function teamGems(heroes: Iterable<{ team: string; gems: number }>, team: Team): number {
  let total = 0;
  for (const h of heroes) if (h.team === team) total += h.gems;
  return total;
}

/** Time que começa (ou mantém) a contagem: GEMS.toWin ou mais e mais que o outro. */
export function gemLeader(blue: number, red: number): Team | undefined {
  if (blue >= GEMS.toWin && blue > red) return "blue";
  if (red >= GEMS.toWin && red > blue) return "red";
  return undefined;
}

/** Segundos inteiros que faltam na contagem (arredondado para cima; 0 sem contagem). */
export function gemCountdownSeconds(state: { gemCountdownTeam: string; gemCountdownEndsAt: number }, time: number): number {
  if (!state.gemCountdownTeam) return 0;
  return Math.max(0, Math.ceil((state.gemCountdownEndsAt - time) / 1000));
}
