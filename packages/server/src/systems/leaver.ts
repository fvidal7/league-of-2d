// Quem cai, sai ou fica parado na partida: um bot assume o herói (heroBot.ts) até o jogador voltar,
// para o time não ficar com um a menos. Números em LEAVER (balance.ts).
//   - Caiu: o bot assume LEAVER.botAfterSeconds depois; reconectar devolve o controle.
//   - Saiu da sala: o bot assume na hora e fica até o fim.
//   - Parado: sem comando por LEAVER.afkWarnSeconds (só contando com o herói vivo e conectado), o
//     jogador recebe o aviso; em LEAVER.afkBotSeconds o bot assume. Qualquer comando devolve o controle.
// A room avisa (registerHuman, noteCommand, noteDrop, noteReconnect, noteLeave) e updateLeavers roda
// a cada tick. No lobby nada disso vale: sair continua apagando o herói.

import { LEAVER, type BotTakeoverReason } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { HumanRuntime, World } from "../world";
import { releaseHero, takeOverHero } from "./heroBot";

/** Jogador humano na partida que começou (o bot só assume quem foi registrado). */
export function registerHuman(world: World, heroId: string): void {
  world.humans.set(heroId, { idleMs: 0, warned: false, disconnects: 0, left: false, botMs: 0, everBot: false });
}

/** O jogador mandou um comando: zera o tempo parado e, se o bot estava com o herói, devolve. */
export function noteCommand(world: World, heroId: string): void {
  const human = world.humans.get(heroId);
  const hero = world.state.players.get(heroId);
  if (!human || !hero || human.left) return;
  human.idleMs = 0;
  human.warned = false;
  giveBack(world, hero, human);
}

/** A conexão caiu: o bot assume daqui a LEAVER.botAfterSeconds, se ele não voltar antes. */
export function noteDrop(world: World, heroId: string): void {
  const human = world.humans.get(heroId);
  if (!human || human.droppedAt !== undefined) return;
  human.droppedAt = world.state.time;
  human.disconnects++;
}

/** Voltou: retoma o herói onde ele estiver. */
export function noteReconnect(world: World, heroId: string): void {
  const human = world.humans.get(heroId);
  const hero = world.state.players.get(heroId);
  if (!human || !hero || human.left) return;
  human.droppedAt = undefined;
  human.idleMs = 0;
  human.warned = false;
  giveBack(world, hero, human);
}

/** Saiu da sala de vez (ou não voltou a tempo): o herói fica com o bot até o fim. */
export function noteLeave(world: World, heroId: string): void {
  const human = world.humans.get(heroId);
  const hero = world.state.players.get(heroId);
  if (!human || !hero) return;
  human.left = true;
  human.droppedAt = undefined;
  const rt = world.bots.get(heroId);
  if (!rt) {
    takeOver(world, hero, human, "saiu");
    return;
  }
  rt.takeover = "saiu";
  world.events.push({ type: "botTakeover", payload: { heroId, reason: "saiu", active: true } });
}

/** A cada tick: conta o tempo parado, avisa e põe o bot em quem caiu ou ficou parado. */
export function updateLeavers(world: World, dtMs: number): void {
  const { state } = world;
  for (const [id, human] of world.humans) {
    const hero = state.players.get(id);
    if (!hero || human.left || human.botSince !== undefined) continue;
    if (human.droppedAt !== undefined) {
      if (state.time - human.droppedAt >= LEAVER.botAfterSeconds * 1000) takeOver(world, hero, human, "caiu");
      continue;
    }
    if (hero.dead) continue;
    human.idleMs += dtMs;
    if (!human.warned && human.idleMs >= LEAVER.afkWarnSeconds * 1000) {
      human.warned = true;
      world.events.push({ type: "afkWarning", payload: { heroId: id, seconds: LEAVER.afkBotSeconds - LEAVER.afkWarnSeconds } });
    }
    if (human.idleMs >= LEAVER.afkBotSeconds * 1000) takeOver(world, hero, human, "parado");
  }
}

/** Para o registro da partida: quedas, se o bot assumiu e por quantos segundos. */
export function leaverSnapshot(world: World, heroId: string): { disconnects: number; botTakeover: boolean; botSeconds: number } {
  const human = world.humans.get(heroId);
  if (!human) return { disconnects: 0, botTakeover: false, botSeconds: 0 };
  const current = human.botSince !== undefined ? world.state.time - human.botSince : 0;
  return { disconnects: human.disconnects, botTakeover: human.everBot, botSeconds: Math.round((human.botMs + current) / 1000) };
}

function takeOver(world: World, hero: Hero, human: HumanRuntime, reason: BotTakeoverReason): void {
  takeOverHero(world, hero, reason);
  human.botSince = world.state.time;
  human.everBot = true;
  world.events.push({ type: "botTakeover", payload: { heroId: hero.id, reason, active: true } });
}

function giveBack(world: World, hero: Hero, human: HumanRuntime): void {
  if (human.botSince === undefined) return;
  const reason = world.bots.get(hero.id)?.takeover ?? "parado";
  releaseHero(world, hero);
  human.botMs += world.state.time - human.botSince;
  human.botSince = undefined;
  world.events.push({ type: "botTakeover", payload: { heroId: hero.id, reason, active: false } });
}
