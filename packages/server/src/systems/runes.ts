// Runas na ilha do rio de baixo, capturadas como uma área de dominação. Números em RUNE (balance.ts).
// Aparece aos RUNE.firstSpawnSeconds, sorteada entre os tipos (nunca igual à anterior). Um time precisa
// ficar RUNE.captureSeconds sozinho no círculo: com os dois times dentro o progresso pausa; vazio, ele
// cai; com só o outro time dentro, cai até zero e passa a ser dele. Quem captura ganha o efeito para
// o time inteiro por RUNE.buffSeconds; outra aparece RUNE.respawnSeconds depois.

import { RUNE, RUNE_KINDS, captureProgress, distance, getRuneSpawns, type GameMap, type RuneKind, type Team } from "@moba/shared";
import { Rune, type MatchState } from "@moba/shared/schema";
import type { World } from "../world";

/** Cria os pontos de runa do mapa, ainda vazios (a primeira aparece em RUNE.firstSpawnSeconds). */
export function createRunesFromMap(state: MatchState, map: GameMap): void {
  for (const spawn of getRuneSpawns(map.tiled)) {
    const r = new Rune();
    r.id = spawn.id;
    r.x = spawn.x;
    r.y = spawn.y;
    r.kind = "";
    r.respawnAt = RUNE.firstSpawnSeconds * 1000;
    state.runes.set(r.id, r);
  }
}

/** Sorteia o tipo da próxima runa, diferente da anterior. `rng` dá um número em [0, 1). */
export function nextRuneKind(previous: string, rng: () => number = Math.random): RuneKind {
  const options = RUNE_KINDS.filter((k) => k !== previous);
  return options[Math.floor(rng() * options.length)]!;
}

/** Último tipo que apareceu em cada ponto (para não repetir). */
const lastKind = new WeakMap<Rune, string>();
/** Times que já começaram a capturar a runa atual (o aviso sai uma vez por time). */
const announced = new WeakMap<Rune, Set<string>>();

export function updateRunes(world: World, rng: () => number = Math.random): void {
  const { state } = world;
  state.runes.forEach((rune) => {
    if (!rune.kind) {
      if (state.time < rune.respawnAt) return;
      rune.kind = nextRuneKind(lastKind.get(rune) ?? "", rng);
      lastKind.set(rune, rune.kind);
      announced.set(rune, new Set());
      setCapture(rune, "", 0, 0, state.time);
      world.events.push({ type: "rune", payload: { action: "spawn", kind: rune.kind, team: "", x: rune.x, y: rune.y } });
      return;
    }
    updateCapture(world, rune);
  });
}

/** Quais times têm herói vivo dentro do círculo de captura (escondido ou camuflado também conta). */
export function teamsInCircle(state: MatchState, rune: { x: number; y: number }): { blue: boolean; red: boolean } {
  const inside = { blue: false, red: false };
  state.players.forEach((h) => {
    if (h.dead || (h.team !== "blue" && h.team !== "red")) return;
    if (distance(h, rune) <= RUNE.captureRadius) inside[h.team] = true;
  });
  return inside;
}

function updateCapture(world: World, rune: Rune): void {
  const { state } = world;
  const time = state.time;
  const progress = captureProgress(rune, time);
  const owner = progress > 0 ? (rune.capTeam as Team) : "";
  // Chegou a 1 subindo: capturou (mesmo que alguém tenha entrado neste mesmo tick).
  if (owner && progress >= 1 && rune.capRate > 0) {
    capture(world, rune, owner);
    return;
  }
  const inside = teamsInCircle(state, rune);
  const solo: Team | "" = inside.blue === inside.red ? "" : inside.blue ? "blue" : "red";
  const speed = 1 / RUNE.captureSeconds;
  let team: Team | "" = owner;
  let rate = 0;
  if (solo) {
    if (!team) team = solo;
    rate = team === solo ? speed : -speed;
  } else if (!inside.blue && team) {
    rate = -speed; // vazio: cai
  } // os dois dentro: pausa
  if (!team) rate = 0;
  if (team !== rune.capTeam || rate !== rune.capRate) {
    setCapture(rune, team, team ? progress : 0, rate, time);
    const seen = announced.get(rune) ?? new Set<string>();
    announced.set(rune, seen);
    if (team && rate > 0 && !seen.has(team)) {
      seen.add(team);
      world.events.push({ type: "rune", payload: { action: "capturing", kind: rune.kind, team, x: rune.x, y: rune.y } });
    }
  }
}

function setCapture(rune: Rune, team: Team | "", progress: number, rate: number, time: number): void {
  rune.capTeam = team;
  rune.capProgress = progress;
  rune.capAt = time;
  rune.capRate = rate;
}

function capture(world: World, rune: Rune, team: Team): void {
  const kind = rune.kind as RuneKind;
  const time = world.state.time;
  rune.kind = "";
  rune.respawnAt = time + RUNE.respawnSeconds * 1000;
  setCapture(rune, "", 0, 0, time);
  world.events.push({ type: "rune", payload: { action: "taken", kind, team, x: rune.x, y: rune.y } });
  applyRune(world, team, kind);
}

/** Dá o efeito da runa ao time inteiro (os mortos também: vale quando renascerem, se ainda durar). */
export function applyRune(world: World, team: Team, kind: RuneKind): void {
  const until = world.state.time + RUNE.buffSeconds * 1000;
  world.state.players.forEach((hero) => {
    if (hero.team !== team) return;
    if (kind === "velocidade") hero.speedUntil = until;
    else if (kind === "cura") hero.runeRegenUntil = until;
    else hero.runeGuardUntil = until;
  });
}
