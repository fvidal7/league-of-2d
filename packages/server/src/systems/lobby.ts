// Lobby: times, escolha de herói, pronto e início da partida.

import { LOBBY, WAVE, getSpawnPoint, laneMap, type HeroType, type Team } from "@moba/shared";
import type { Hero, MatchState } from "@moba/shared/schema";
import type { World } from "../world";
import { applyHeroStats } from "./heroStats";

/** Deslocamento de cada herói do time em relação ao ponto de spawn (até 5 por time). */
const SPAWN_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [40, -40],
  [40, 40],
  [0, -80],
  [0, 80],
];

export interface LobbyRules {
  /** Modo de desenvolvimento: começa com 1 jogador, sem exigir os dois times. */
  devSolo: boolean;
  /** Ids que não contam como jogador (o boneco do DEV_SOLO). */
  ignoreIds?: ReadonlySet<string>;
}

function players(state: MatchState, rules: LobbyRules): Hero[] {
  return [...state.players.values()].filter((h) => !rules.ignoreIds?.has(h.id));
}

export function teamSize(state: MatchState, team: Team, rules: LobbyRules): number {
  return players(state, rules).filter((h) => h.team === team).length;
}

/** Time com menos jogadores; empate vai para o azul. */
export function balancedTeam(state: MatchState, rules: LobbyRules): Team {
  return teamSize(state, "blue", rules) <= teamSize(state, "red", rules) ? "blue" : "red";
}

/** Troca de time se houver vaga. Trocar desmarca o "pronto". */
export function setTeam(state: MatchState, hero: Hero, team: Team, rules: LobbyRules): boolean {
  if (hero.team === team) return true;
  if (teamSize(state, team, rules) >= LOBBY.maxPerTeam) return false;
  hero.team = team;
  hero.ready = false;
  return true;
}

/** Troca de herói. Trocar desmarca o "pronto". */
export function setHeroType(hero: Hero, heroType: HeroType): void {
  if (hero.heroType === heroType) return;
  hero.heroType = heroType;
  hero.ready = false;
  applyHeroStats(hero, true);
}

/** Todos prontos, gente suficiente e (fora do modo solo) pelo menos um em cada time. */
export function canStart(state: MatchState, rules: LobbyRules): boolean {
  if (state.phase !== "lobby") return false;
  const list = players(state, rules);
  if (list.length === 0 || !list.every((h) => h.ready && h.connected)) return false;
  if (rules.devSolo) return true;
  if (list.length < LOBBY.minPlayers) return false;
  return list.some((h) => h.team === "blue") && list.some((h) => h.team === "red");
}

/** Começa a partida: posiciona todo mundo na base, enche HP/mana e zera o relógio. */
export function startMatch(world: World): void {
  const { state } = world;
  state.phase = "playing";
  state.time = 0;
  world.nextWaveAt = WAVE.firstWaveSeconds * 1000;
  world.nextRegenAt = 0;
  const count: Record<Team, number> = { blue: 0, red: 0 };
  state.players.forEach((hero) => {
    const team = hero.team as Team;
    const spawn = getSpawnPoint(laneMap, team);
    const offset = SPAWN_OFFSETS[count[team]++ % SPAWN_OFFSETS.length]!;
    hero.x = spawn.x + offset[0];
    hero.y = spawn.y + offset[1];
    hero.dead = false;
    hero.targetId = "";
    applyHeroStats(hero, true);
  });
}
