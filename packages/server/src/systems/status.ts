// Efeitos de status: atordoamento, lentidão e escudo. Ficam no estado como horário (stunUntil...),
// então não geram patch a cada tick; o cliente compara com MatchState.time para desenhar.

import { MINION, RUNE, STATUS, heroMoveSpeed, isSlowed, isStunned } from "@moba/shared";
import type { Hero, Minion } from "@moba/shared/schema";
import type { World } from "../world";

type Affectable = Hero | Minion;

export function stun(world: World, unit: Affectable, seconds: number): void {
  const until = world.state.time + seconds * 1000;
  if (until > unit.stunUntil) unit.stunUntil = until;
}

export function slow(world: World, unit: Affectable, seconds: number): void {
  const until = world.state.time + seconds * 1000;
  if (until > unit.slowUntil) unit.slowUntil = until;
}

/** Escudo novo substitui o anterior (não acumula). */
export function shield(world: World, hero: Hero, amount: number, seconds: number): void {
  hero.shieldHp = Math.round(amount);
  hero.shieldUntil = world.state.time + seconds * 1000;
}

/** Escudo ativo absorve o dano primeiro. Devolve o dano que sobra para o HP. */
export function absorbWithShield(world: World, hero: Hero, amount: number): number {
  if (hero.shieldHp <= 0 || world.state.time >= hero.shieldUntil) return amount;
  const absorbed = Math.min(hero.shieldHp, amount);
  hero.shieldHp -= absorbed;
  return amount - absorbed;
}

/** Velocidade de movimento atual (px/s), com itens e lentidão. Atordoado não anda. */
export function currentSpeed(time: number, unit: Affectable, isHero: boolean): number {
  if (isStunned(unit, time)) return 0;
  const base = isHero
    ? heroMoveSpeed(unit as Hero)
    : (unit as Minion).kind === "ranged"
      ? MINION.ranged.speed
      : MINION.melee.speed;
  // Runa de velocidade e lentidão se somam: +40% e -40% dá 1,4 × 0,6.
  const hasted = isHero && time < (unit as Hero).speedUntil ? base * (1 + RUNE.speedBonus) : base;
  return isSlowed(unit, time) ? hasted * (1 - STATUS.slowFraction) : hasted;
}
