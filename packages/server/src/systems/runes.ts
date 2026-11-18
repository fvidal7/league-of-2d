// Runas na ilha do rio de baixo. Números em RUNE (balance.ts).
// Aparece aos RUNE.firstSpawnSeconds, sorteada entre os tipos (nunca igual à anterior). O primeiro
// herói vivo que encostar pega e ganha o efeito; outra aparece RUNE.respawnSeconds depois.

import { RUNE, RUNE_KINDS, distance, getRuneSpawns, laneMap, type RuneKind } from "@moba/shared";
import { Rune, type Hero, type MatchState } from "@moba/shared/schema";
import type { World } from "../world";
import { healHero } from "./damage";
import { shield } from "./status";

/** Cria os pontos de runa do mapa, ainda vazios (a primeira aparece em RUNE.firstSpawnSeconds). */
export function createRunesFromMap(state: MatchState): void {
  for (const spawn of getRuneSpawns(laneMap)) {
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

export function updateRunes(world: World, rng: () => number = Math.random): void {
  const { state } = world;
  state.runes.forEach((rune) => {
    if (!rune.kind) {
      if (state.time < rune.respawnAt) return;
      rune.kind = nextRuneKind(lastKind.get(rune) ?? "", rng);
      lastKind.set(rune, rune.kind);
      world.events.push({ type: "rune", payload: { action: "spawn", kind: rune.kind, heroId: "", x: rune.x, y: rune.y } });
      return;
    }
    const hero = picker(state, rune);
    if (!hero) return;
    const kind = rune.kind as RuneKind;
    rune.kind = "";
    rune.respawnAt = state.time + RUNE.respawnSeconds * 1000;
    world.events.push({ type: "rune", payload: { action: "taken", kind, heroId: hero.id, x: rune.x, y: rune.y } });
    applyRune(world, hero, kind);
  });
}

/** Herói vivo mais perto da runa, encostando nela. */
function picker(state: MatchState, rune: Rune): Hero | undefined {
  let best: Hero | undefined;
  let bestDist: number = RUNE.pickupRadius;
  state.players.forEach((h) => {
    if (h.dead) return;
    const d = distance(h, rune);
    if (d <= bestDist) {
      bestDist = d;
      best = h;
    }
  });
  return best;
}

export function applyRune(world: World, hero: Hero, kind: RuneKind): void {
  const time = world.state.time;
  switch (kind) {
    case "velocidade":
      hero.speedUntil = time + RUNE.speedSeconds * 1000;
      break;
    case "cura":
      healHero(world, hero, hero.maxHp * RUNE.healFraction, hero.id);
      hero.mana = Math.min(hero.maxMana, hero.mana + hero.maxMana * RUNE.healFraction);
      break;
    case "escudo":
      shield(world, hero, RUNE.shieldAmount, RUNE.shieldSeconds);
      world.events.push({ type: "skill", payload: { kind: "escudo", heroId: hero.id, x: hero.x, y: hero.y, radius: 0 } });
      break;
  }
}
