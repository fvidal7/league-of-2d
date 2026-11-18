// Tudo o que a simulação precisa: o estado sincronizado e os dados que ficam só no servidor.
// Os sistemas recebem o World e o tick; a room só liga os sistemas na ordem certa.

import { WAVE, towerRadius, type CollisionGrid, type ServerEvents, type Vec2 } from "@moba/shared";
import type { Hero, MatchState, Minion, Tower, Unit } from "@moba/shared/schema";

/** Dados de combate de cada herói que o cliente não precisa ver. */
export interface HeroRuntime {
  nextAttackAt: number; // MatchState.time em que pode atacar de novo
  repathAt: number; // MatchState.time em que pode recalcular o caminho até o alvo
}

export interface MinionRuntime {
  nextAttackAt: number;
  repathAt: number;
  /** Deslocamento vertical em relação ao centro da lane, para a onda não andar em fila única. */
  laneOffset: number;
  /** O que estava fazendo no tick anterior; ao trocar, o caminho é recalculado na hora. */
  mode: "lane" | "chase";
}

export interface TowerRuntime {
  nextAttackAt: number;
}

/** Último ataque de um herói contra outro herói (usado pelas torres para defender aliados). */
export interface HeroAggression {
  victimId: string;
  at: number;
}

export interface ProjectileRuntime {
  damage: number;
  sourceId: string;
}

export type GameEvent = { [K in keyof ServerEvents]: { type: K; payload: ServerEvents[K] } }[keyof ServerEvents];

export interface World {
  state: MatchState;
  grid: CollisionGrid;
  /** Caminho atual de cada herói ou minion (chave = id da unidade). */
  paths: Map<string, Vec2[]>;
  heroes: Map<string, HeroRuntime>;
  minions: Map<string, MinionRuntime>;
  towers: Map<string, TowerRuntime>;
  /** Chave = id do herói agressor. */
  aggression: Map<string, HeroAggression>;
  projectiles: Map<string, ProjectileRuntime>;
  /** Eventos gerados neste tick, enviados aos clientes no fim dele. */
  events: GameEvent[];
  nextRegenAt: number;
  nextWaveAt: number;
  idCounter: number;
}

export function createWorld(state: MatchState, grid: CollisionGrid): World {
  return {
    state,
    grid,
    paths: new Map(),
    heroes: new Map(),
    minions: new Map(),
    towers: new Map(),
    aggression: new Map(),
    projectiles: new Map(),
    events: [],
    nextRegenAt: 0,
    nextWaveAt: WAVE.firstWaveSeconds * 1000,
    idCounter: 0,
  };
}

export function nextId(world: World, prefix: string): string {
  world.idCounter += 1;
  return `${prefix}${world.idCounter}`;
}

export function heroRuntime(world: World, id: string): HeroRuntime {
  let rt = world.heroes.get(id);
  if (!rt) {
    rt = { nextAttackAt: 0, repathAt: 0 };
    world.heroes.set(id, rt);
  }
  return rt;
}

/** Qualquer unidade pelo id: herói, minion ou torre. */
export function findUnit(state: MatchState, id: string): Unit | undefined {
  if (!id) return undefined;
  return state.players.get(id) ?? state.minions.get(id) ?? state.towers.get(id);
}

export function isHero(state: MatchState, unit: Unit): unit is Hero {
  return state.players.get(unit.id) === unit;
}

export function isTower(state: MatchState, unit: Unit): unit is Tower {
  return state.towers.get(unit.id) === unit;
}

export function isMinion(state: MatchState, unit: Unit): unit is Minion {
  return state.minions.get(unit.id) === unit;
}

/** Distância até a unidade, medida até a borda quando ela é uma estrutura (torre/nexus). */
export function attackDistance(state: MatchState, from: Vec2, target: Unit): number {
  const d = Math.hypot(target.x - from.x, target.y - from.y);
  const tower = state.towers.get(target.id);
  return tower === target ? d - towerRadius(tower.tier) : d;
}
