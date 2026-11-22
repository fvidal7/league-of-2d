// Resumo do ritmo da partida, registrado no log do servidor no fim, para calibrar a duração.

import { netWorth } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { formatClock } from "../reports";

export interface TowerFall {
  towerId: string;
  time: number;
}

/** Uma linha: formato e mapa, duração, vencedor, abates, quando cada estrutura caiu, nível e ouro total médios. */
export function paceSummary(state: MatchState, towerFalls: readonly TowerFall[]): string {
  const heroes = [...state.players.values()];
  const avg = (f: (h: (typeof heroes)[number]) => number) =>
    heroes.length ? heroes.reduce((sum, h) => sum + f(h), 0) / heroes.length : 0;
  const towers = towerFalls.map((t) => `${t.towerId} ${formatClock(t.time)}`).join(", ") || "nenhuma";
  return [
    `${state.teamSize}v${state.teamSize} ${state.mapId}`,
    `duração ${formatClock(state.time)}`,
    `vencedor ${state.winner || "-"}`,
    `abates ${state.killsBlue}x${state.killsRed}`,
    `torres: ${towers}`,
    `nível médio ${avg((h) => h.level).toFixed(1)}`,
    `ouro total médio ${Math.round(avg((h) => netWorth(h)))}`,
  ].join(" | ");
}
