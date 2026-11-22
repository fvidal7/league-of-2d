// Consumíveis (CONSUMABLES no balance.ts): comprados na loja, fora dos espaços de item, e usados pelas
// teclas numéricas. Por enquanto só a poção de vida, que cura aos poucos em `updateRegen`.

import { CONSUMABLES, consumableBuyBlockedReason, consumableUseBlockedReason } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";

export function buyConsumable(world: World, hero: Hero, id: string): boolean {
  if (world.state.phase !== "playing" || consumableBuyBlockedReason(world.map, hero, id)) return false;
  const def = CONSUMABLES.pocao;
  hero.gold -= def.cost;
  hero.potions += 1;
  return true;
}

/** Bebe a poção: a cura vem em pulsos de 1 s até `potionUntil` (ver updateRegen). */
export function useConsumable(world: World, hero: Hero, id: string): boolean {
  const { state } = world;
  if (state.phase !== "playing" || consumableUseBlockedReason(hero, id, state.time)) return false;
  hero.potions -= 1;
  hero.potionUntil = state.time + CONSUMABLES.pocao.seconds * 1000;
  return true;
}

/** Cura da poção neste pulso de 1 s (0 sem poção fazendo efeito). */
export function potionHealPerSecond(hero: Hero, time: number): number {
  return time < hero.potionUntil ? CONSUMABLES.pocao.healPerSecond : 0;
}
