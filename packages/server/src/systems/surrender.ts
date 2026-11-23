// Render-se: votação do time (números em SURRENDER no balance.ts).
// Abre a partir de SURRENDER.minMinutes, com quem pediu já votando sim, e dura SURRENDER.voteSeconds.
// Votam os humanos conectados do time (registrados no começo da partida, leaver.ts); bots não votam,
// e um time sem humano conectado não se rende. Passa com todos a favor: a partida acaba com o motivo
// "rendicao". Um "não" ou o tempo acabando derrubam a votação, e o time espera
// SURRENDER.cooldownSeconds para abrir outra. Os eventos `surrender` vão só para o time que vota.

import { SURRENDER, type ServerEvents, type Team } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { SurrenderVote, World } from "../world";
import { endMatch, otherTeam } from "./structures";

/** Humanos conectados do time (quem vota). */
export function surrenderVoters(world: World, team: string): Hero[] {
  const out: Hero[] = [];
  for (const [id, human] of world.humans) {
    const hero = world.state.players.get(id);
    if (hero && hero.team === team && hero.connected && !human.left) out.push(hero);
  }
  return out;
}

/** Por que o time não pode abrir uma votação agora (undefined = pode). */
export function surrenderBlockedReason(world: World, team: Team): "cedo" | "intervalo" | "votando" | "sem humanos" | undefined {
  const { state } = world;
  if (world.surrenders.has(team)) return "votando";
  if (state.time < SURRENDER.minMinutes * 60_000) return "cedo";
  if (state.time < (world.surrenderCooldown.get(team) ?? 0)) return "intervalo";
  if (surrenderVoters(world, team).length === 0) return "sem humanos";
  return undefined;
}

/**
 * O jogador pediu para se render (abre a votação, com o voto dele) ou votou na que está aberta.
 * Devolve false se o pedido não valeu (partida parada, cedo, intervalo, quem não vota).
 */
export function requestSurrender(world: World, hero: Hero, yes: boolean): boolean {
  const { state } = world;
  if (state.phase !== "playing") return false;
  const team = hero.team as Team;
  if (!surrenderVoters(world, team).includes(hero)) return false;
  let vote = world.surrenders.get(team);
  if (!vote) {
    // "Não" sem votação aberta não abre nada.
    if (!yes || surrenderBlockedReason(world, team)) return false;
    vote = { endsAt: state.time + SURRENDER.voteSeconds * 1000, votes: new Map([[hero.id, true]]) };
    world.surrenders.set(team, vote);
    emit(world, "start", team, vote, hero.id);
  } else {
    if (vote.votes.has(hero.id)) return false;
    vote.votes.set(hero.id, yes);
    emit(world, "vote", team, vote, hero.id);
  }
  settle(world, team, vote);
  return true;
}

/** A cada tick: votação sem resposta a tempo falha; quem caiu deixa de contar (pode fechar a conta). */
export function updateSurrender(world: World): void {
  for (const [team, vote] of world.surrenders) {
    if (world.state.time >= vote.endsAt) fail(world, team, vote);
    else settle(world, team, vote);
  }
}

/** Fecha a votação se já dá: um "não" derruba; todos os que votam a favor, passa. */
function settle(world: World, team: Team, vote: SurrenderVote): void {
  if (world.state.phase !== "playing") return;
  if ([...vote.votes.values()].some((v) => !v)) {
    fail(world, team, vote);
    return;
  }
  const voters = surrenderVoters(world, team);
  if (voters.length === 0) {
    fail(world, team, vote);
    return;
  }
  if (!voters.every((h) => vote.votes.get(h.id) === true)) return;
  world.surrenders.delete(team);
  emit(world, "passed", team, vote, "");
  endMatch(world, otherTeam(team), "rendicao");
}

function fail(world: World, team: Team, vote: SurrenderVote): void {
  world.surrenders.delete(team);
  world.surrenderCooldown.set(team, world.state.time + SURRENDER.cooldownSeconds * 1000);
  emit(world, "failed", team, vote, "");
}

function emit(world: World, action: ServerEvents["surrender"]["action"], team: Team, vote: SurrenderVote, heroId: string): void {
  const voters = surrenderVoters(world, team);
  world.events.push({
    type: "surrender",
    payload: {
      action,
      team,
      heroId,
      yesIds: [...vote.votes].filter(([, yes]) => yes).map(([id]) => id),
      no: [...vote.votes.values()].filter((yes) => !yes).length,
      needed: voters.length,
      endsAt: vote.endsAt,
      cooldownUntil: world.surrenderCooldown.get(team) ?? 0,
    },
  });
}
