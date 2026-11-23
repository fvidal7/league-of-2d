// Resumo do ritmo da partida, registrado no log do servidor no fim, para calibrar a duração.
// Lê o mesmo registro que vai para MATCHES_DIR (matchLog.ts).

import type { MatchLog } from "@moba/shared";
import { formatClock } from "../reports";

/** Uma linha: formato e mapa, duração, vencedor, abates, quando cada estrutura caiu, nível e ouro total médios. */
export function paceSummary(log: MatchLog): string {
  // Quem saiu no meio não entra nas médias (como antes, quando só os heróis no mapa contavam).
  const heroes = log.players.filter((p) => !p.left);
  const avg = (f: (h: (typeof heroes)[number]) => number) =>
    heroes.length ? heroes.reduce((sum, h) => sum + f(h), 0) / heroes.length : 0;
  const towers = log.timeline.towers.map((t) => `${t.id} ${formatClock(t.t * 1000)}`).join(", ") || "nenhuma";
  return [
    `${log.teamSize}v${log.teamSize} ${log.mapId}`,
    `duração ${formatClock(log.durationMs)}`,
    `vencedor ${log.winner || "-"}`,
    `abates ${log.killsBlue}x${log.killsRed}`,
    `torres: ${towers}`,
    `nível médio ${avg((h) => h.level).toFixed(1)}`,
    `ouro total médio ${Math.round(avg((h) => h.netWorth))}`,
  ].join(" | ");
}
