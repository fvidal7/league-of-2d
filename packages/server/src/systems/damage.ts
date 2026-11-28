// Dano e alvos válidos, para qualquer unidade (herói, minion, torre).

import {
  RUNE,
  SKILLS,
  damageTakenMultiplier,
  isMinionEmpowered,
  isTowerInvulnerable,
  minionDamageTaken,
  resistDamageMultiplier,
  vampFraction,
} from "@moba/shared";
import type { Hero, MatchState, Unit } from "@moba/shared/schema";
import { isDecoy, isHero, isMinion, isMonster, isTower, type HitInfo, type World } from "../world";
import { jailerDamageMultiplier, onCarcereiroHit } from "./carcereiro";
import { onCorujaHit } from "./coruja";
import { popDecoy } from "./decoys";
import { recordDamageTaken } from "./deathRecap";
import { recordDamageStat, recordHealStat } from "./matchStats";
import { killHero } from "./heroLifecycle";
import { killMinion } from "./minionLifecycle";
import { killMonster, recordMonsterHit } from "./monsters";
import { auraResist, onDamageLanded, onOverheal, onSupport } from "./itemPassives";
import { cancelRecall } from "./recall";
import { absorbWithShield } from "./status";
import { destroyTower } from "./structures";
import { chargeUlt } from "./ultCharge";

/** Unidade que não pode levar dano agora (torre protegida pela anterior). */
export function isInvulnerable(state: MatchState, unit: Unit): boolean {
  return isTower(state, unit) && isTowerInvulnerable(state.towers.values(), unit);
}

/** Pode mirar nessa unidade? (existe, está viva, é inimiga, não está escondida num arbusto e pode levar dano) */
export function isValidTarget(state: MatchState, attacker: Unit, target: Unit | undefined): target is Unit {
  return (
    !!target &&
    !target.dead &&
    target.team !== attacker.team &&
    target.id !== attacker.id &&
    !(isHero(state, target) && target.hidden) &&
    !isInvulnerable(state, target)
  );
}

/** Aplica dano numa unidade e resolve a morte. Ignora alvos mortos ou invulneráveis. */
export function applyDamage(world: World, target: Unit, amount: number, sourceId: string, hit: HitInfo): void {
  const { state } = world;
  if (target.dead || amount <= 0 || state.phase !== "playing" || isInvulnerable(state, target)) return;
  // No ar (Mergulho da Coruja): nada pega, nem projétil que já vinha nem veneno.
  if (isHero(state, target) && state.time < target.airborneUntil) return;
  // Casca da Troca de pele: o primeiro golpe estoura.
  if (isDecoy(state, target)) {
    popDecoy(world, target);
    return;
  }
  // Herói leva menos pela armadura ou RM (menos a penetração de quem bateu), pelos itens de tanque e
  // pela runa de escudo do time; minion perto de um herói aliado com a Bênção do Ciclope também.
  const attacker = state.players.get(sourceId);
  const reduced = isHero(state, target)
    ? amount *
      resistDamageMultiplier(target, hit.type, attacker, auraResist(world, target)) *
      damageTakenMultiplier(target, state.time < target.runeGuardUntil ? RUNE.damageReduction : 0) *
      jailerDamageMultiplier(world, target, sourceId)
    : isMinion(state, target)
      ? minionDamageTaken(amount, isMinionEmpowered(target, state.players.values(), state.time))
      : amount;
  const total = Math.round(reduced);
  // O escudo absorve primeiro; o número mostrado é o golpe inteiro.
  const toHp = isHero(state, target) ? absorbWithShield(world, target, total) : total;
  // Fúria imortal (Berserker): o HP não cai abaixo de 1.
  const floor = isHero(state, target) && state.time < target.undyingUntil ? 1 : 0;
  const dealt = Math.max(0, Math.min(target.hp - floor, toHp));
  target.hp -= dealt;
  const landed = total - toHp + dealt;
  // Levar dano (mesmo no escudo) interrompe o retorno à base.
  if (isHero(state, target) && landed > 0) cancelRecall(target);
  if (isHero(state, target)) recordDamageTaken(world, target, sourceId, hit, landed);
  recordDamageStat(world, target, sourceId, landed);
  world.events.push({
    type: "hit",
    payload: { targetId: target.id, sourceId, amount: landed, ...(hit.crit ? { crit: true } : {}) },
  });

  const source = state.players.get(sourceId);
  // Cura pelo dano causado: Sede de batalha (Samurai), roubo de vida (auto-ataque) e vampirismo dos
  // itens. Bater em estrutura não conta.
  if (source && !isTower(state, target)) {
    const fraction = (state.time < source.lifestealUntil ? SKILLS.sedeLifesteal : 0) + vampFraction(source, !!hit.basicAttack);
    if (fraction > 0) {
      const heal = woundedHeal(source, landed * fraction, state.time);
      onOverheal(world, source, heal - healHero(world, source, landed * fraction, source.id));
    }
  }

  onDamageLanded(world, target, landed, sourceId, hit);

  // Herói batendo em herói: as torres do time da vítima ficam sabendo (e, na arena, a ultimate carrega).
  if (source && isHero(state, target)) {
    world.aggression.set(source.id, { victimId: target.id, at: state.time });
    if (source.team !== target.team) chargeUlt(world, source, landed);
  }

  if (isMonster(state, target)) recordMonsterHit(world, target, sourceId);

  if (target.hp > 0) {
    // Marca do Rasante: o golpe da Coruja na unidade marcada causa o dano a mais (resolve a própria morte).
    onCorujaHit(world, target, sourceId, hit);
    // Grilhões do Carcereiro (o terceiro prende).
    if (!target.dead) onCarcereiroHit(world, target, sourceId, hit);
    return;
  }
  if (isHero(state, target)) killHero(world, target, sourceId);
  else if (isMonster(state, target)) killMonster(world, target, sourceId);
  else if (isTower(state, target)) destroyTower(world, target);
  else if (isMinion(state, target)) killMinion(world, target, sourceId);
}

/** Cura um herói vivo até o HP máximo. Devolve quanto curou de fato (0 = nada, sem evento). */
/** Monstro sem briga: recupera `fractionPerSecond` do HP máximo por segundo, sem passar do máximo. */
export function recoverMonsterHp(unit: Unit, fractionPerSecond: number, dt: number): void {
  if (unit.hp >= unit.maxHp) return;
  unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp * fractionPerSecond * dt);
}

/** Cura depois do veneno: envenenado (ou ferido pela Erupção) recebe menos. */
export function woundedHeal(hero: Hero, amount: number, time: number): number {
  return time < hero.woundUntil ? amount * (1 - SKILLS.woundHealReduction) : amount;
}

export function healHero(world: World, hero: Hero, amount: number, sourceId: string): number {
  if (hero.dead || world.state.phase !== "playing") return 0;
  // Inspirar (Flauta da harmonia) vale mesmo se o aliado já estava com o HP cheio.
  onSupport(world, sourceId, hero);
  const healed = Math.min(hero.maxHp - hero.hp, Math.round(woundedHeal(hero, amount, world.state.time)));
  if (healed <= 0) return 0;
  hero.hp += healed;
  recordHealStat(world, hero, sourceId, healed);
  world.events.push({ type: "heal", payload: { targetId: hero.id, sourceId, amount: healed } });
  // Curar aliado carrega a ultimate na arena (curar a si mesmo não).
  if (sourceId !== hero.id) chargeUlt(world, world.state.players.get(sourceId), healed);
  return healed;
}
