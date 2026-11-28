// Criação, morte, respawn e regeneração dos heróis.

import {
  ARENA,
  GOLD,
  KILL_STREAK,
  killBounty,
  REGEN,
  RESPAWN,
  RUNE,
  spawnPoint,
  heroRegen,
  inShopZone,
  type HeroType,
  type Team,
} from "@moba/shared";
import { Hero } from "@moba/shared/schema";
import { heroRuntime, type World } from "../world";
import { woundedHeal } from "./damage";
import { potionHealPerSecond } from "./consumables";
import { applyHeroStats } from "./heroStats";
import { giveGold, grantXp, heroKillXp } from "./rewards";
import { onHeroKill } from "./itemPassives";
import { onSentencedDeath } from "./carcereiro";
import { deathRecap } from "./deathRecap";
import { recordDeath, recordRespawn } from "./matchStats";
import { assistIds, assistShare, resolveKiller, rewardAssists } from "./assists";
import { addUltCharge } from "./ultCharge";
import { dropGems } from "./gems";

export { applyHeroStats } from "./heroStats";

export function createHero(id: string, name: string, team: Team, heroType: HeroType, x: number, y: number): Hero {
  const hero = new Hero();
  hero.id = id;
  hero.name = name;
  hero.team = team;
  hero.heroType = heroType;
  hero.x = x;
  hero.y = y;
  applyHeroStats(hero, true);
  return hero;
}

/** Tempo para renascer: cresce com o nível e, depois de RESPAWN.lateStartMinutes, com o relógio. */
export function respawnSeconds(level: number, matchTimeMs = 0): number {
  const lateMinutes = Math.max(0, matchTimeMs / 60_000 - RESPAWN.lateStartMinutes);
  const seconds = RESPAWN.baseSeconds + RESPAWN.perLevelSeconds * level + RESPAWN.perLateMinuteSeconds * lateMinutes;
  return Math.min(RESPAWN.maxSeconds, seconds);
}

/**
 * Herói morreu: conta o abate (e as assistências), agenda o respawn e cancela o que ele estava
 * fazendo. Morte para torre, minion ou monstro com um herói inimigo batendo nele há pouco vira abate
 * desse herói (`resolveKiller`).
 */
export function killHero(world: World, hero: Hero, sourceId: string): void {
  const { state } = world;
  const killerId = resolveKiller(world, hero, sourceId);
  hero.dead = true;
  hero.hp = 0;
  hero.targetId = "";
  hero.deaths += 1;
  // Modo gemas: as que ele carregava caem em volta.
  dropGems(world, hero);
  const respawn = world.map.arena ? ARENA.respawnSeconds : respawnSeconds(hero.level, state.time);
  hero.respawnAt = state.time + respawn * 1000;
  recordDeath(world, hero);
  hero.stunUntil = 0;
  hero.slowUntil = 0;
  hero.rootUntil = 0;
  hero.lifestealUntil = 0;
  hero.poisonUntil = 0;
  hero.woundUntil = 0;
  hero.fearUntil = 0;
  hero.undyingUntil = 0;
  hero.rushUntil = 0;
  hero.shieldHp = 0;
  hero.epicBuffUntil = 0;
  hero.recallUntil = 0;
  hero.potionUntil = 0;
  hero.airborneUntil = 0;
  hero.flyingUntil = 0;
  hero.knockUntil = 0;
  world.paths.delete(hero.id);
  world.dashes.delete(hero.id);
  world.castBuffer.delete(hero.id);
  world.attackMoves.delete(hero.id);
  world.poisons.delete(hero.id);
  world.burns.delete(hero.id);
  world.fears.delete(hero.id);
  world.displacements.delete(hero.id);
  world.shackles.delete(hero.id);
  onSentencedDeath(world, hero);
  const rt = world.heroes.get(hero.id);
  if (rt) {
    rt.camoUntil = 0;
    rt.piruetaUntil = 0;
    rt.lequeUntil = 0;
    rt.markUntil = 0;
    rt.flying = false;
  }

  // Morrer para o monstro neutro não dá ponto ao outro time.
  if (!state.monsters.has(killerId)) {
    if (hero.team === "blue") state.killsRed += 1;
    else state.killsBlue += 1;
  }
  // A sequência acaba com a morte, para quem for (torre e minion também encerram, sem recompensa).
  const victimStreak = hero.streak;
  hero.streak = 0;

  const killerHero = state.players.get(killerId);
  const enemyKiller = killerHero && killerHero.team !== hero.team ? killerHero : undefined;
  // Antes do resumo da morte, que limpa o registro de dano da vítima.
  const assisters = enemyKiller ? assistIds(world, hero, enemyKiller) : [];
  world.recentSupport.delete(hero.id);

  // Só o jogador que morreu recebe (ver MatchRoom).
  world.events.push({ type: "deathRecap", payload: deathRecap(world, hero, killerId) });

  if (!enemyKiller) {
    world.events.push({
      type: "kill",
      payload: { killerId, victimId: hero.id, multi: 0, streak: 0, bounty: 0, victimStreak, assistIds: [], assistGold: 0 },
    });
    return;
  }
  const killer = enemyKiller;
  killer.kills += 1;
  killer.streak = Math.min(255, killer.streak + 1);
  onHeroKill(world, killer);
  const krt = heroRuntime(world, killer.id);
  krt.multiKill = state.time - krt.lastKillAt <= KILL_STREAK.multiKillWindowMs ? krt.multiKill + 1 : 1;
  krt.lastKillAt = state.time;
  // Na arena o abate só vale ponto: sem ouro (não há loja) nem XP (o nível é fixo).
  const bounty = world.map.arena ? 0 : killBounty(victimStreak);
  world.events.push({
    type: "kill",
    payload: {
      killerId,
      victimId: hero.id,
      multi: krt.multiKill,
      streak: killer.streak,
      bounty,
      victimStreak,
      assistIds: assisters,
      assistGold: assistShare(assisters.length),
    },
  });
  if (world.map.arena) return;
  giveGold(world, killer, GOLD.heroKill + bounty, hero);
  grantXp(killer, heroKillXp(hero.level), world);
  rewardAssists(world, hero, assisters);
}

/** Revive quem já cumpriu o tempo de respawn, na base do time. */
export function updateRespawn(world: World): void {
  const { state } = world;
  state.players.forEach((hero) => {
    if (!hero.dead || state.time < hero.respawnAt) return;
    const spawn = spawnPoint(world.map, hero.team as Team);
    hero.x = spawn.x;
    hero.y = spawn.y;
    hero.dead = false;
    hero.respawnAt = 0;
    hero.targetId = "";
    recordRespawn(world, hero);
    applyHeroStats(hero, true);
    world.paths.delete(hero.id);
  });
}

/**
 * Regeneração e ouro passivo uma vez por segundo (menos patches do que um pouquinho a cada tick).
 * O ouro passivo vale também para quem está morto.
 */
export function updateRegen(world: World): void {
  const { state } = world;
  if (state.time < world.nextRegenAt) return;
  world.nextRegenAt = state.time + 1000;
  // Ouro passivo fracionado (1,5/s): a sobra acumula e o herói só recebe moedas inteiras.
  world.passiveGoldCarry += world.map.arena ? 0 : GOLD.passivePerSecond;
  const passiveGold = Math.floor(world.passiveGoldCarry);
  world.passiveGoldCarry -= passiveGold;
  state.players.forEach((hero) => {
    hero.gold += passiveGold;
    // Arena: a ultimate carrega um pouco sozinha, também morto.
    addUltCharge(world, hero, ARENA.ultChargePerSecond);
    if (hero.dead) return;
    const regen = heroRegen(hero);
    // Na própria base HP e mana voltam bem mais rápido, aos poucos (um pulso por segundo). Na arena
    // não: lá a cura rápida vem de ficar fora de combate, em qualquer lugar.
    const inBase = !world.map.arena && inShopZone(world.map, hero.team, hero.x, hero.y);
    const baseHp = inBase ? hero.maxHp * REGEN.baseHpFractionPerSecond : 0;
    const baseMana = inBase ? hero.maxMana * REGEN.baseManaFractionPerSecond : 0;
    const resting = world.map.arena && isOutOfCombat(world, hero.id);
    const restHp = resting ? hero.maxHp * ARENA.regenHpFractionPerSecond : 0;
    const restMana = resting ? hero.maxMana * ARENA.regenManaFractionPerSecond : 0;
    const potion = potionHealPerSecond(hero, state.time);
    // Runa de cura do time: uma fração do HP e da mana máximos por segundo.
    const rune = state.time < hero.runeRegenUntil ? RUNE.regenFraction : 0;
    // Envenenado regenera menos, como qualquer cura (a poção e a runa também).
    const hp = regen.hp + baseHp + potion + hero.maxHp * rune;
    if (hero.hp < hero.maxHp) {
      const before = hero.hp;
      hero.hp = Math.min(hero.maxHp, hero.hp + woundedHeal(hero, hp + restHp, state.time));
      // A cura fora de combate aparece como "+N" (o cliente mostra sem som; sourceId "regen").
      const healed = Math.round(hero.hp - before);
      if (resting && healed > 0) world.events.push({ type: "heal", payload: { targetId: hero.id, sourceId: REST_HEAL_SOURCE, amount: healed } });
    }
    if (hero.mana < hero.maxMana) hero.mana = Math.min(hero.maxMana, hero.mana + regen.mana + baseMana + restMana + hero.maxMana * rune);
  });
}

/** Origem do evento `heal` da cura fora de combate da arena. */
export const REST_HEAL_SOURCE = "regen";

/**
 * Arena: ARENA.regenDelaySeconds sem causar nem levar dano (`lastCombatAt`) e sem atacar nem usar
 * habilidade (`lastActionAt`).
 */
export function isOutOfCombat(world: World, heroId: string): boolean {
  const rt = world.heroes.get(heroId);
  if (!rt) return true;
  const last = Math.max(rt.lastCombatAt, rt.lastActionAt);
  return world.state.time - last >= ARENA.regenDelaySeconds * 1000;
}
