// Efeitos de status: atordoamento, raízes, lentidão e escudo. Ficam no estado como horário (stunUntil...),
// então não geram patch a cada tick; o cliente compara com MatchState.time para desenhar.

import {
  RUNE,
  SKILLS,
  STATUS,
  crowdControlMultiplier,
  heroMoveSpeed,
  isFeared,
  isKnocked,
  isRooted,
  isSlowed,
  isStunned,
  minionStats,
} from "@moba/shared";
import type { Hero, Minion } from "@moba/shared/schema";
import { isHero, type World } from "../world";
import { onSupport } from "./itemPassives";
import { recordShieldStat } from "./matchStats";
import { chargeUlt } from "./ultCharge";

type Affectable = Hero | Minion;

/** Duração de um controle nessa unidade: herói com tenacidade (Capa da firmeza) fica menos tempo. */
export function controlSeconds(world: World, unit: Affectable, seconds: number): number {
  return isHero(world.state, unit) ? seconds * crowdControlMultiplier(unit) : seconds;
}

export function stun(world: World, unit: Affectable, seconds: number): void {
  const until = world.state.time + controlSeconds(world, unit, seconds) * 1000;
  if (until > unit.stunUntil) unit.stunUntil = until;
}

/** Preso: não anda nem usa deslocamento, mas continua atacando e usando as outras habilidades. */
export function root(world: World, unit: Affectable, seconds: number): void {
  const until = world.state.time + controlSeconds(world, unit, seconds) * 1000;
  if (until > unit.rootUntil) unit.rootUntil = until;
}

export function slow(world: World, unit: Affectable, seconds: number): void {
  const until = world.state.time + controlSeconds(world, unit, seconds) * 1000;
  if (until > unit.slowUntil) unit.slowUntil = until;
}

/** Escudo novo substitui o anterior (não acumula). `sourceId`: quem deu (passivas de item). */
export function shield(world: World, hero: Hero, amount: number, seconds: number, sourceId?: string): void {
  hero.shieldHp = Math.round(amount);
  hero.shieldUntil = world.state.time + seconds * 1000;
  onSupport(world, sourceId, hero);
  recordShieldStat(world, hero, sourceId, hero.shieldHp);
  // Escudo em aliado carrega a ultimate na arena (em si mesmo não).
  if (sourceId && sourceId !== hero.id) chargeUlt(world, world.state.players.get(sourceId), hero.shieldHp);
}

/** Escudo ativo absorve o dano primeiro. Devolve o dano que sobra para o HP. */
export function absorbWithShield(world: World, hero: Hero, amount: number): number {
  if (hero.shieldHp <= 0 || world.state.time >= hero.shieldUntil) return amount;
  const absorbed = Math.min(hero.shieldHp, amount);
  hero.shieldHp -= absorbed;
  return amount - absorbed;
}

/**
 * Velocidade de movimento atual (px/s), com itens e lentidão. Atordoado ou preso não anda; com medo
 * não segue o caminho (quem move é o sistema do medo, com `fleeSpeed`).
 */
export function currentSpeed(time: number, unit: Affectable, isHero: boolean): number {
  // Com medo quem move é o sistema do medo; sendo empurrado ou puxado, o do deslocamento.
  if (isFeared(unit, time) || isKnocked(unit, time)) return 0;
  return fleeSpeed(time, unit, isHero);
}

/** Velocidade sem contar o medo: a de fugir. */
export function fleeSpeed(time: number, unit: Affectable, isHero: boolean): number {
  if (isStunned(unit, time) || isRooted(unit, time)) return 0;
  const base = isHero
    ? heroMoveSpeed(unit as Hero)
    : minionStats((unit as Minion).kind).speed;
  // Runa de velocidade, Grito e lentidão se multiplicam: +40% e -40% dá 1,4 × 0,6.
  let speed = base;
  if (isHero && time < (unit as Hero).speedUntil) speed *= 1 + RUNE.speedBonus;
  if (isHero && time < (unit as Hero).rushUntil) speed *= 1 + SKILLS.gritoHaste;
  if (isHero && time < (unit as Hero).flyingUntil) speed *= 1 + SKILLS.vooSpeedBonus;
  return isSlowed(unit, time) ? speed * (1 - STATUS.slowFraction) : speed;
}
