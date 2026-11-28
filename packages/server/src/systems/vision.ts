// Arbustos: herói dentro de um fica invisível para o time inimigo (regras em BUSH, no balance.ts).
// Como só há dois times, "visível para o inimigo" é um campo só no herói (`hidden`), calculado aqui
// a cada tick. Quem respeita o campo: alvos válidos (clique, combate, minions, bots) e o cliente,
// que deixa de desenhar o inimigo escondido. Torres revelam quem está no alcance delas.

import { BUSH, SKILLS, distance, towerStats } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";
import { isTethered } from "./carcereiro";

/**
 * Atacou ou usou habilidade: aparece por BUSH.revealMs, mesmo no arbusto. Também desfaz a
 * camuflagem da Troca de pele (a não ser no próprio tick em que ela começou) e adia a cura fora de
 * combate da arena (`lastActionAt`).
 */
export function revealHero(world: World, heroId: string): void {
  world.revealedUntil.set(heroId, world.state.time + BUSH.revealMs);
  const rt = world.heroes.get(heroId);
  if (rt) rt.lastActionAt = world.state.time;
  if (rt && rt.camoUntil > world.state.time && world.state.time > rt.camoFrom) rt.camoUntil = 0;
}

/** Camuflado pela Troca de pele: some para o inimigo mesmo de perto ou no alcance de torre. */
export function isCamouflaged(world: World, heroId: string): boolean {
  return (world.heroes.get(heroId)?.camoUntil ?? 0) > world.state.time;
}

/** O herói está escondido do time inimigo agora? */
export function isConcealed(world: World, hero: Hero): boolean {
  const { state } = world;
  if (hero.dead) return false;
  if (isCamouflaged(world, hero.id)) return true;
  // No ar (Mergulho da Coruja): ninguém mira nela; o time inimigo só vê a sombra onde ela vai cair.
  if (state.time < hero.airborneUntil) return true;
  // Preso no Elo de ferro: a corrente entrega onde ele está.
  if (isTethered(world, hero.id)) return false;
  const bush = world.bushes.regionAt(hero.x, hero.y);
  if (bush < 0) return false;
  if ((world.revealedUntil.get(hero.id) ?? 0) > state.time) return false;

  for (const enemy of state.players.values()) {
    if (enemy.dead || enemy.team === hero.team) continue;
    if (world.bushes.regionAt(enemy.x, enemy.y) === bush || distance(enemy, hero) <= BUSH.revealRadius) return false;
    // Olhos da noite (Coruja): vê quem está no arbusto de bem mais longe.
    if (enemy.heroType === "coruja" && distance(enemy, hero) <= SKILLS.olhosNoiteRadius) return false;
  }
  for (const minion of state.minions.values()) {
    if (!minion.dead && minion.team !== hero.team && distance(minion, hero) <= BUSH.revealRadius) return false;
  }
  for (const tower of state.towers.values()) {
    if (!tower.dead && tower.team !== hero.team && distance(tower, hero) <= towerStats(tower.tier).range) return false;
  }
  return true;
}

export function updateVision(world: World): void {
  world.state.players.forEach((hero) => {
    const hidden = isConcealed(world, hero);
    if (hero.hidden !== hidden) hero.hidden = hidden;
  });
}
