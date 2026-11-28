// Contas do modo zona, iguais no servidor (que decide) e no cliente (que desenha o placar e o círculo).

import { ZONE } from "./balance";
import { distance, type Vec2 } from "./math";
import type { Team } from "./protocol";

/** Quem domina a zona agora: um time sozinho, os dois ("contested") ou ninguém (""). */
export type ZoneControl = Team | "contested" | "";

/** Campos do placar da zona (ver MatchState no schema). */
export interface ZoneScoreLike {
  zoneBlue: number;
  zoneRed: number;
  zoneAt: number;
  zoneTeam: string;
}

/** Pontos do time no horário `time`: os guardados em `zoneAt` mais o que somou desde então. */
export function zoneScore(s: ZoneScoreLike, team: Team, time: number): number {
  const base = team === "blue" ? s.zoneBlue : s.zoneRed;
  const gained = s.zoneTeam === team ? (ZONE.pointsPerSecond * Math.max(0, time - s.zoneAt)) / 1000 : 0;
  return Math.min(ZONE.pointsToWin, base + gained);
}

/** Quem domina a zona: heróis vivos dentro do círculo (escondidos e camuflados contam). */
export function zoneControl(heroes: Iterable<{ team: string; x: number; y: number; dead: boolean }>, zone: Vec2): ZoneControl {
  let blue = false;
  let red = false;
  for (const h of heroes) {
    if (h.dead || distance(h, zone) > ZONE.radius) continue;
    if (h.team === "blue") blue = true;
    else if (h.team === "red") red = true;
  }
  return blue && red ? "contested" : blue ? "blue" : red ? "red" : "";
}
