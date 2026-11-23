import { monsterName } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";

const TIER_NAME: Record<string, string> = { outer: "Torre externa", inner: "Torre interna", nexus: "Nexus" };
// "Torre" é feminino e "Nexus" é masculino.
const TEAM_NAME: Record<string, { f: string; m: string }> = {
  blue: { f: "azul", m: "azul" },
  red: { f: "vermelha", m: "vermelho" },
};

/** Nome da lane no mapa de 2 lanes ("" na lane única). */
export const LANE_NAME: Record<string, string> = { top: "de cima", bot: "de baixo" };

/** Escolha de lane no lobby ("" = tanto faz; "mid" é a lane única do mapa de 1 lane). */
export const LANE_PICK_LABEL: Record<string, string> = { "": "Tanto faz", mid: "Lane", top: "Cima", bot: "Baixo", jungle: "Selva" };

/** "Torre externa azul", ou "Torre externa azul de cima" no mapa de 2 lanes. */
export function towerName(tier: string, team: string, lane = ""): string {
  const color = TEAM_NAME[team]?.[tier === "nexus" ? "m" : "f"] ?? "";
  return `${TIER_NAME[tier] ?? "Torre"} ${color} ${LANE_NAME[lane] ?? ""}`.trim();
}

/** "destruída" ou "destruído", conforme a estrutura. */
export function destroyedWord(tier: string): string {
  return tier === "nexus" ? "destruído" : "destruída";
}

/** Nome legível de qualquer unidade pelo id (para o feed de abates). */
export function unitName(state: MatchState, id: string): { name: string; team: string } {
  const hero = state.players.get(id);
  if (hero) return { name: hero.name, team: hero.team };
  const tower = state.towers.get(id);
  if (tower) return { name: towerName(tower.tier, tower.team, tower.lane), team: tower.team };
  const minion = state.minions.get(id);
  if (minion) return { name: "Minion", team: minion.team };
  const monster = state.monsters?.get(id);
  if (monster) return { name: monsterName(monster.kind), team: monster.team };
  // Casca da Troca de pele: para o inimigo, é o próprio Switch.
  const decoy = state.decoys?.get(id);
  const owner = decoy && state.players.get(decoy.ownerId);
  if (decoy && owner) return { name: owner.name, team: decoy.team };
  return { name: "Minion", team: "" };
}

export function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Abates seguidos do mesmo herói (KILL_STREAK.multiKillWindowMs entre um e outro); "" abaixo de 2. */
export function multiKillName(multi: number): string {
  if (multi < 2) return "";
  if (multi === 2) return "Abate duplo";
  if (multi === 3) return "Abate triplo";
  if (multi === 4) return "Abate quádruplo";
  return "Massacre";
}

/** Cor do atraso: verde até 80 ms, amarelo até 150, vermelho acima. */
export function pingColor(ms: number): string {
  return ms <= 80 ? "#7fe08a" : ms <= 150 ? "#ffd84a" : "#ff6b6b";
}

/** Torres derrubadas por `team` (as do outro time que caíram; o nexus encerra a partida). */
export function towersTaken(towers: Iterable<{ team: string; tier: string; dead: boolean }>, team: string): number {
  let n = 0;
  for (const t of towers) if (t.dead && t.tier !== "nexus" && t.team !== team) n++;
  return n;
}
