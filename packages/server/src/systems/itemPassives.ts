// Passivas das melhorias da loja (números em ITEM_PASSIVE, no balance.ts; textos em ITEMS).
// Cada sistema chama a função do momento em que a passiva age: o combate no auto-ataque, as
// habilidades ao lançar, o dano ao acertar, a morte no abate e o tick para auras e queimaduras.
// Grimório e Cajado (poder de habilidade) e Presa do sanguinário (vampirismo) ficam em
// shared/src/heroStats.ts, porque o cliente também mostra.

import { ITEM_PASSIVE, baseStats, distance, heroArmor, levelMultiplier, type ItemId } from "@moba/shared";
import type { Hero, Unit } from "@moba/shared/schema";
import { heroRuntime, isHero, isTower, type HitInfo, type World } from "../world";
import { applyDamage } from "./damage";
import { recordShieldStat } from "./matchStats";

const P = ITEM_PASSIVE;

export function hasItem(hero: Hero, id: ItemId): boolean {
  return hero.items.includes(id);
}

/** Queimadura do Pergaminho do feiticeiro (chave = id da unidade queimada). */
export interface Burn {
  sourceId: string;
  /** Dano de cada pulso. */
  damage: number;
  until: number;
  nextTickAt: number;
}

/**
 * Dano a mais de um auto-ataque do herói, além do golpe normal (que o crítico multiplica):
 * Retalhar, Pancada, Emboscada, Combo, Tiro triplo e Inspirar. Gasta as cargas usadas. `base` é o
 * dano normal do golpe (sem crítico).
 */
export function attackPassiveDamage(world: World, hero: Hero, target: Unit, base: number): number {
  const { state } = world;
  const rt = heroRuntime(world, hero.id);
  const now = state.time;
  let extra = 0;
  const onHero = isHero(state, target);
  if (onHero && hasItem(hero, "carrasco")) extra += target.hp * P.retalharHpFraction;
  if (now < rt.pancadaUntil) {
    rt.pancadaUntil = 0;
    extra += baseStats(hero.heroType).damage * levelMultiplier(hero.level) * P.pancadaBaseFraction;
  }
  if (now < rt.ambushUntil) {
    rt.ambushUntil = 0;
    extra += P.emboscadaDamage;
  }
  if (onHero && now < rt.comboUntil && rt.comboTargetId === target.id) {
    rt.comboUntil = 0;
    extra += P.comboDamage;
  }
  if (hasItem(hero, "tresPenas")) {
    rt.attackCount += 1;
    if (rt.attackCount % P.tiroTriploEvery === 0) extra += base * P.tiroTriploBonus;
  }
  if (now < rt.inspiredUntil) extra += P.inspirarDamage;
  return extra;
}

/**
 * Velocidade de ataque a mais (ou a menos) de passivas de item, na mesma fração dos itens:
 * Inspirar (+) e a Aura gélida de um herói inimigo com o Escudo do bastião por perto (-).
 */
export function attackSpeedPassive(world: World, hero: Hero): number {
  const { state } = world;
  let haste = state.time < heroRuntime(world, hero.id).inspiredUntil ? P.inspirarAttackSpeed : 0;
  for (const enemy of state.players.values()) {
    if (enemy.dead || enemy.team === hero.team || !hasItem(enemy, "bastiao")) continue;
    if (distance(enemy, hero) <= P.auraGelidaRadius) {
      haste -= P.auraGelidaAttackSpeed;
      break;
    }
  }
  return haste;
}

/** Usou habilidade: arma a Pancada do Martelo trovejante. */
export function onSkillCast(world: World, hero: Hero): void {
  if (hasItem(hero, "trovejante")) heroRuntime(world, hero.id).pancadaUntil = world.state.time + P.pancadaWindowMs;
}

/** Deu o último golpe num herói: Colheita da Ceifadora (Q pronta e velocidade). */
export function onHeroKill(world: World, killer: Hero): void {
  if (killer.dead || !hasItem(killer, "ceifadora")) return;
  const now = world.state.time;
  killer.qReadyAt = now;
  killer.rushUntil = Math.max(killer.rushUntil, now + P.colheitaHasteSeconds * 1000);
}

/**
 * Armadura e RM a mais pela aura do Estandarte da vanguarda: de qualquer herói aliado vivo (ele
 * incluso) a até `vanguardaRadius` px. Não soma entre estandartes.
 */
export function auraResist(world: World, hero: Hero): number {
  for (const ally of world.state.players.values()) {
    if (ally.dead || ally.team !== hero.team || !hasItem(ally, "vanguarda")) continue;
    if (distance(ally, hero) <= P.vanguardaRadius) return P.vanguardaResist;
  }
  return 0;
}

/**
 * Depois de um golpe que tirou `landed` (já contando escudo): marca o Combo, acende a Queimadura,
 * devolve os Espinhos, dispara o Sacrifício e marca quem está em combate (Andarilho).
 */
export function onDamageLanded(world: World, target: Unit, landed: number, sourceId: string, hit: HitInfo): void {
  const { state } = world;
  const now = state.time;
  if (landed <= 0) return;
  const source = state.players.get(sourceId);
  const targetHero = isHero(state, target) ? target : undefined;
  if (source) heroRuntime(world, source.id).lastCombatAt = now;
  if (targetHero) heroRuntime(world, targetHero.id).lastCombatAt = now;

  if (source && hit.skill) {
    if (targetHero && hasItem(source, "crepuscular")) {
      const rt = heroRuntime(world, source.id);
      rt.comboTargetId = targetHero.id;
      rt.comboUntil = now + P.comboWindowMs;
    }
    if (hasItem(source, "pergaminho") && !target.dead && target.hp > 0 && !isTower(state, target)) burn(world, target, source.id);
  }

  // Espinhos: só o auto-ataque de herói volta (o dano devolvido não é auto-ataque, então não ricocheteia).
  if (source && targetHero && hit.basicAttack && !hit.ricochet && !source.dead && hasItem(targetHero, "ourico")) {
    applyDamage(world, source, P.espinhosDamage + heroArmor(targetHero) * P.espinhosArmorFraction, targetHero.id, { type: "magico", tag: "espinhos" });
    if (!source.dead) source.woundUntil = Math.max(source.woundUntil, now + P.espinhosWoundSeconds * 1000);
  }

  if (targetHero && !targetHero.dead && targetHero.hp > 0 && targetHero.hp < targetHero.maxHp * P.sacrificioHp) sacrifice(world, targetHero);
}

/** Sacrifício do Relicário do guardião: o primeiro aliado com ele pronto, perto, dá o escudo. */
function sacrifice(world: World, hero: Hero): void {
  const { state } = world;
  const now = state.time;
  for (const guardian of state.players.values()) {
    if (guardian.dead || guardian.team !== hero.team || !hasItem(guardian, "relicario")) continue;
    if (distance(guardian, hero) > P.sacrificioRadius) continue;
    const rt = heroRuntime(world, guardian.id);
    if (now < rt.relicReadyAt) continue;
    rt.relicReadyAt = now + P.sacrificioCooldownSeconds * 1000;
    const amount = Math.round(P.sacrificioShield + guardian.maxHp * P.sacrificioShieldMaxHp);
    // Não troca um escudo maior que ele já tenha.
    if (hero.shieldHp < amount || now >= hero.shieldUntil) {
      hero.shieldHp = amount;
      hero.shieldUntil = now + P.sacrificioShieldSeconds * 1000;
      recordShieldStat(world, hero, guardian.id, amount);
    }
    world.events.push({ type: "skill", payload: { kind: "escudo", heroId: guardian.id, x: hero.x, y: hero.y, radius: 0 } });
    return;
  }
}

/**
 * Curou ou deu escudo com habilidade: com a Flauta da harmonia, o aliado (não ele mesmo) fica
 * Inspirado.
 */
export function onSupport(world: World, sourceId: string | undefined, target: Hero): void {
  if (!sourceId || sourceId === target.id) return;
  const source = world.state.players.get(sourceId);
  if (!source || !hasItem(source, "flauta")) return;
  heroRuntime(world, target.id).inspiredUntil = world.state.time + P.inspirarSeconds * 1000;
}

/** Roubo de vida que passou do HP cheio: com a Presa da sanguessuga, vira escudo (Saciar). */
export function onOverheal(world: World, hero: Hero, overflow: number): void {
  if (overflow <= 0 || !hasItem(hero, "sanguessuga")) return;
  const now = world.state.time;
  const current = now < hero.shieldUntil ? hero.shieldHp : 0;
  if (current >= P.saciarShieldMax) return;
  hero.shieldHp = Math.round(Math.min(P.saciarShieldMax, current + overflow));
  recordShieldStat(world, hero, hero.id, hero.shieldHp - current);
  hero.shieldUntil = Math.max(hero.shieldUntil, now + P.saciarShieldSeconds * 1000);
}

/** Andarilho das Botas aladas: multiplicador da velocidade do herói agora. */
export function moveSpeedScale(world: World, heroId: string): number {
  const hero = world.state.players.get(heroId);
  if (!hero || !hasItem(hero, "botasAladas")) return 1;
  const idle = world.state.time - (world.heroes.get(heroId)?.lastCombatAt ?? -Infinity);
  return idle >= P.andarilhoIdleSeconds * 1000 ? 1 + P.andarilhoSpeed : 1;
}

/** Acende (ou renova) a queimadura do Pergaminho do feiticeiro. Não acumula. */
function burn(world: World, target: Unit, sourceId: string): void {
  const now = world.state.time;
  const pulses = (P.queimarSeconds * 1000) / P.queimarTickMs;
  const damage = (target.maxHp * P.queimarMaxHpFraction) / pulses;
  const current = world.burns.get(target.id);
  if (current && now < current.until) {
    current.until = now + P.queimarSeconds * 1000;
    current.damage = Math.max(current.damage, damage);
    current.sourceId = sourceId;
    return;
  }
  world.burns.set(target.id, { sourceId, damage, until: now + P.queimarSeconds * 1000, nextTickAt: now + P.queimarTickMs });
}

/**
 * A cada tick: Emboscada (quem tem o Manto e está num arbusto fica com o golpe armado), pulsos das
 * queimaduras e da Imolação do Coração do colosso.
 */
export function updateItemPassives(world: World): void {
  const { state } = world;
  const now = state.time;

  state.players.forEach((hero) => {
    if (!hero.dead && hasItem(hero, "emboscada") && world.bushes.regionAt(hero.x, hero.y) >= 0) {
      heroRuntime(world, hero.id).ambushUntil = now + P.emboscadaWindowMs;
    }
  });

  for (const [id, b] of world.burns) {
    const unit = state.players.get(id) ?? state.minions.get(id) ?? state.monsters.get(id);
    if (!unit || unit.dead) {
      world.burns.delete(id);
      continue;
    }
    while (b.nextTickAt <= now && b.nextTickAt <= b.until && !unit.dead) {
      b.nextTickAt += P.queimarTickMs;
      applyDamage(world, unit, b.damage, b.sourceId, { type: "magico", tag: "queimar" });
    }
    if (now >= b.until) world.burns.delete(id);
  }

  if (now < world.nextImolacaoAt) return;
  world.nextImolacaoAt = now + P.imolacaoPulseMs;
  for (const hero of state.players.values()) {
    if (hero.dead || !hasItem(hero, "colosso")) continue;
    const damage = P.imolacaoDamage + hero.maxHp * P.imolacaoMaxHpFraction;
    const targets: Unit[] = [];
    for (const enemy of state.players.values()) {
      if (!enemy.dead && enemy.team !== hero.team && distance(enemy, hero) <= P.imolacaoRadius) targets.push(enemy);
    }
    for (const minion of state.minions.values()) {
      if (!minion.dead && minion.team !== hero.team && distance(minion, hero) <= P.imolacaoRadius) targets.push(minion);
    }
    for (const unit of targets) applyDamage(world, unit, damage, hero.id, { type: "magico", tag: "imolacao" });
  }
}
