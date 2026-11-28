// Modo gemas (regras em GEMS, no balance.ts): a mina do centro solta gemas, quem passa por cima pega,
// quem morre espalha as que carregava e o time com GEMS.toWin ou mais (e mais que o outro) começa a
// contagem. O fim da partida (contagem terminada, tempo, morte súbita) fica em updateArena.

import { GEMS, gemLeader, teamGems, type Vec2 } from "@moba/shared";
import { Gem, type Hero } from "@moba/shared/schema";
import type { World } from "../world";
import { nearestGround } from "./coruja";
import { heroStats } from "./matchStats";

/** Começo da partida (e "jogar de novo"): chão sem gemas, ninguém carregando, mina na hora certa. */
export function resetGems(world: World): void {
  const { state } = world;
  state.gems.clear();
  state.players.forEach((h) => (h.gems = 0));
  state.gemNextAt = GEMS.firstSpawnSeconds * 1000;
  state.gemCountdownTeam = "";
  state.gemCountdownEndsAt = 0;
}

export function updateGems(world: World): void {
  const { state } = world;
  if (state.gameMode !== "gemas" || state.phase !== "playing" || !world.map.gemMine) return;
  if (state.time >= state.gemNextAt) {
    state.gemNextAt = state.time + GEMS.spawnSeconds * 1000;
    placeGem(world, world.map.gemMine, GEMS.spawnScatter);
  }
  pickUpGems(world);
  updateCountdown(world);
}

/** Herói vivo, no chão (a Nyx no ar ou voando não pega), a até GEMS.pickupRadius de uma gema, pega. */
function pickUpGems(world: World): void {
  const { state } = world;
  if (state.gems.size === 0) return;
  for (const [id, gem] of state.gems) {
    let taker: Hero | undefined;
    let best: number = GEMS.pickupRadius;
    for (const hero of state.players.values()) {
      if (hero.dead || state.time < hero.airborneUntil || state.time < hero.flyingUntil) continue;
      const d = Math.hypot(hero.x - gem.x, hero.y - gem.y);
      if (d <= best) {
        best = d;
        taker = hero;
      }
    }
    if (!taker) continue;
    state.gems.delete(id);
    taker.gems += 1;
    heroStats(world, taker.id).gemsCollected += 1;
  }
}

/**
 * Contagem como horário: começa (ou recomeça, se a vantagem trocou de time) quando um time passa a
 * ter GEMS.toWin ou mais e mais que o outro; para quando a vantagem acaba.
 */
function updateCountdown(world: World): void {
  const { state } = world;
  const leader = gemLeader(teamGems(state.players.values(), "blue"), teamGems(state.players.values(), "red")) ?? "";
  if (leader === state.gemCountdownTeam) return;
  state.gemCountdownTeam = leader;
  state.gemCountdownEndsAt = leader ? state.time + GEMS.countdownSeconds * 1000 : 0;
}

/** Contagem terminada: o time dela vence. */
export function gemCountdownDone(world: World): boolean {
  const { state } = world;
  return !!state.gemCountdownTeam && state.time >= state.gemCountdownEndsAt;
}

/** Quem morre espalha no chão, em volta de onde caiu, todas as gemas que carregava. */
export function dropGems(world: World, hero: Hero): void {
  const { state } = world;
  const count = hero.gems;
  hero.gems = 0;
  if (count <= 0 || state.gameMode !== "gemas") return;
  const turn = world.random() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const angle = turn + (i / count) * Math.PI * 2;
    const r = GEMS.dropScatter * (0.4 + 0.6 * world.random());
    placeGem(world, { x: hero.x + Math.cos(angle) * r, y: hero.y + Math.sin(angle) * r }, 0);
  }
  // A contagem para já, sem esperar o próximo tick.
  updateCountdown(world);
}

/** Uma gema perto de `at` (sorteada a até `scatter` px), no chão livre mais perto se cair em parede ou água. */
function placeGem(world: World, at: Vec2, scatter: number): void {
  const angle = world.random() * Math.PI * 2;
  const r = scatter * Math.sqrt(world.random());
  const wanted = { x: at.x + Math.cos(angle) * r, y: at.y + Math.sin(angle) * r };
  const spot = nearestGround(world, wanted) ?? nearestGround(world, at) ?? at;
  const gem = new Gem();
  gem.id = `gema_${++world.gemSeq}`;
  gem.x = Math.round(spot.x);
  gem.y = Math.round(spot.y);
  world.state.gems.set(gem.id, gem);
}
