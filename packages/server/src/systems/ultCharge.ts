// Carga da ultimate na arena (ARENA no balance): o R não tem recarga e só sai com a carga cheia.
// Enche com o dano causado em heróis inimigos e a cura e o escudo dados a aliados, e um pouco sozinha.

import { ARENA } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";

/** Soma à carga de `hero` o equivalente a `amount` de dano, cura ou escudo. Só na arena. */
export function chargeUlt(world: World, hero: Hero | undefined, amount: number): void {
  if (!hero || amount <= 0) return;
  addUltCharge(world, hero, amount / ARENA.ultChargeAmount);
}

/** Soma uma fração (0 a 1) à carga. Só na arena; não passa de cheia. */
export function addUltCharge(world: World, hero: Hero, fraction: number): void {
  if (!world.map.arena || world.state.phase !== "playing" || hero.ultCharge >= 1 || fraction <= 0) return;
  hero.ultCharge = Math.min(1, hero.ultCharge + fraction);
}
