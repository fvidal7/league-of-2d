// Registro de uma partida: uma linha JSON por partida em MATCHES_DIR (server/src/matchLog.ts).
// Fica no shared para o `pnpm stats` e os testes lerem o mesmo formato que o servidor grava.

import type { RoomMode, Team } from "./protocol";

/**
 * Por que a partida acabou: nexus destruído, um time se rendeu, todos os humanos saíram, (só no
 * `pnpm sim`) chegou ao limite de minutos sem acabar ou, na arena, um time chegou aos abates
 * (`abates`) ou aos pontos da zona (`zona`) ou o tempo acabou (`tempo`).
 */
export type MatchEndReason = "nexus" | "rendicao" | "abandonada" | "limite" | "abates" | "zona" | "gemas" | "tempo";

/** Modo da sala (RoomMode: "amigos" ou "bots") ou "sim" = partidas só de bots do `pnpm sim`. */
export type MatchMode = RoomMode | "sim";

/**
 * Números de um herói na partida (server/src/systems/matchStats.ts). Dano é o que entrou (HP e
 * escudo, já com as resistências); escudo é o que foi dado, gasto ou não.
 */
export interface HeroMatchStats {
  damageToHeroes: number;
  damageToStructures: number;
  /** Em minions e monstros. */
  damageToUnits: number;
  damageTaken: number;
  /** Cura em heróis aliados (sem ele) e nele mesmo (habilidades, roubo de vida, vampirismo). */
  healAllies: number;
  healSelf: number;
  shieldAllies: number;
  shieldSelf: number;
  /** Últimos golpes em minions inimigos e em monstros neutros. */
  minionKills: number;
  monsterKills: number;
  /** Tempo morto (ms de partida). */
  deadMs: number;
  /** Modo gemas: gemas que pegou do chão (os registros antigos não têm). */
  gemsCollected?: number;
}

export interface MatchLogPlayer extends HeroMatchStats {
  id: string;
  name: string;
  bot: boolean;
  heroType: string;
  team: Team;
  /** Escolha do lobby ("" = tanto faz). */
  lanePick: string;
  /** Papel do bot no mapa de 2 lanes ("" para humanos e no mapa de 1 lane). */
  role: string;
  level: number;
  kills: number;
  deaths: number;
  /** Assistências (registros de antes delas não têm). */
  assists?: number;
  /** Ouro na mão + preço dos itens (`netWorth`). */
  netWorth: number;
  items: string[];
  potions: number;
  /** Saiu da sala antes do fim (o herói ficou com o bot até o fim). */
  left: boolean;
  /** Quantas vezes a conexão caiu na partida. */
  disconnects: number;
  /** Um bot assumiu o herói em algum momento (caiu, saiu ou ficou parado). */
  botTakeover: boolean;
  /** Segundos de partida com o bot no controle. */
  botSeconds: number;
}

export interface MatchLogTimeline {
  /** Estruturas que caíram, em ordem (segundos de partida). */
  towers: { t: number; id: string; team: Team; tier: string; lane: string }[];
  /** Abates de herói. `killerId` pode ser torre, minion ou monstro. */
  kills: { t: number; killerId: string; victimId: string; assistIds?: string[] }[];
  /** Ciclope abatido e por qual time. */
  epic: { t: number; team: Team | "" }[];
  /** Runas capturadas. */
  runes: { t: number; kind: string; team: Team | "" }[];
  /** Segundo da virada (super minions para os dois times), ou null se não chegou. */
  lateWaves: number | null;
}

export interface MatchLog {
  /** Sala + horário de início, único entre as partidas gravadas. */
  id: string;
  version: string;
  roomId: string;
  mode: MatchMode;
  botDifficulty: string;
  teamSize: number;
  mapId: string;
  /** Horários reais (ISO). */
  startedAt: string;
  endedAt: string;
  /** Duração em ms de partida (`MatchState.time`). */
  durationMs: number;
  winner: Team | "";
  endReason: MatchEndReason;
  killsBlue: number;
  killsRed: number;
  timeline: MatchLogTimeline;
  players: MatchLogPlayer[];
}
