// Estatísticas por herói na partida (dano, cura, escudo, últimos golpes, tempo morto), para o
// registro da partida e a tela de fim. Ficam só no servidor (World.stats), fora do patch de cada
// tick; só os últimos golpes vão para o estado (Hero.cs), porque o placar mostra durante a partida.

import type { HeroMatchStats } from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { isHero, isTower, type World } from "../world";
import { recordSupport } from "./assists";

export interface HeroStatsRuntime extends HeroMatchStats {
  gemsCollected: number;
  /** Morto desde este MatchState.time (null = vivo). */
  deadSince: number | null;
}

function emptyStats(): HeroStatsRuntime {
  return {
    damageToHeroes: 0,
    damageToStructures: 0,
    damageToUnits: 0,
    damageTaken: 0,
    healAllies: 0,
    healSelf: 0,
    shieldAllies: 0,
    shieldSelf: 0,
    minionKills: 0,
    monsterKills: 0,
    deadMs: 0,
    gemsCollected: 0,
    deadSince: null,
  };
}

export function heroStats(world: World, heroId: string): HeroStatsRuntime {
  let s = world.stats.get(heroId);
  if (!s) {
    s = emptyStats();
    world.stats.set(heroId, s);
  }
  return s;
}

/** Dano que entrou (`landed`): soma no de quem bateu (se for herói) e no recebido de quem levou. */
export function recordDamageStat(world: World, target: Unit, sourceId: string, landed: number): void {
  if (landed <= 0) return;
  const { state } = world;
  if (isHero(state, target)) heroStats(world, target.id).damageTaken += landed;
  if (!state.players.has(sourceId)) return;
  const s = heroStats(world, sourceId);
  if (isHero(state, target)) s.damageToHeroes += landed;
  else if (isTower(state, target)) s.damageToStructures += landed;
  else s.damageToUnits += landed;
}

/** Cura que entrou de fato, separada entre aliados e ele mesmo (a de aliado conta para assistência). */
export function recordHealStat(world: World, target: Hero, sourceId: string, healed: number): void {
  if (healed <= 0 || !world.state.players.has(sourceId)) return;
  const s = heroStats(world, sourceId);
  if (sourceId === target.id) s.healSelf += healed;
  else s.healAllies += healed;
  recordSupport(world, target, sourceId);
}

/** Escudo dado (habilidades e passivas de item; o de aliado conta para assistência). */
export function recordShieldStat(world: World, target: Hero, sourceId: string | undefined, amount: number): void {
  if (!sourceId || amount <= 0 || !world.state.players.has(sourceId)) return;
  const s = heroStats(world, sourceId);
  if (sourceId === target.id) s.shieldSelf += amount;
  else s.shieldAllies += amount;
  recordSupport(world, target, sourceId);
}

/** Último golpe num minion inimigo ou num monstro neutro: conta também no estado (Hero.cs). */
export function recordLastHit(world: World, hero: Hero, kind: "minion" | "monster"): void {
  const s = heroStats(world, hero.id);
  if (kind === "minion") s.minionKills += 1;
  else s.monsterKills += 1;
  hero.cs = Math.min(65535, hero.cs + 1);
}

export function recordDeath(world: World, hero: Hero): void {
  heroStats(world, hero.id).deadSince = world.state.time;
}

export function recordRespawn(world: World, hero: Hero): void {
  const s = heroStats(world, hero.id);
  if (s.deadSince === null) return;
  s.deadMs += world.state.time - s.deadSince;
  s.deadSince = null;
}

/** Os números do herói agora (quem está morto conta o tempo até este momento). */
export function statsSnapshot(world: World, heroId: string): HeroMatchStats {
  const { deadSince, ...s } = world.stats.get(heroId) ?? emptyStats();
  const deadMs = s.deadMs + (deadSince === null ? 0 : Math.max(0, world.state.time - deadSince));
  return {
    ...s,
    damageToHeroes: Math.round(s.damageToHeroes),
    damageToStructures: Math.round(s.damageToStructures),
    damageToUnits: Math.round(s.damageToUnits),
    damageTaken: Math.round(s.damageTaken),
    healAllies: Math.round(s.healAllies),
    healSelf: Math.round(s.healSelf),
    shieldAllies: Math.round(s.shieldAllies),
    shieldSelf: Math.round(s.shieldSelf),
    deadMs: Math.round(deadMs),
  };
}
