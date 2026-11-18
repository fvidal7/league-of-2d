// Loja: comprar e vender itens. Só na própria base ou morto (regras em shared/shop.ts).

import { ITEMS, buyBlockedReason, canUseShop, isItemId, sellValue } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";
import { refreshHeroStats } from "./heroStats";

/** Compra o item se puder. Devolve false (e nada muda) se não puder. */
export function buyItem(world: World, hero: Hero, itemId: string): boolean {
  if (world.state.phase !== "playing" || buyBlockedReason(hero, itemId) || !isItemId(itemId)) return false;
  hero.gold -= ITEMS[itemId].cost;
  hero.items.push(itemId);
  refreshHeroStats(hero);
  return true;
}

/** Vende o item do espaço `slot` pela metade do preço. */
export function sellItem(world: World, hero: Hero, slot: number): boolean {
  if (world.state.phase !== "playing" || !canUseShop(hero)) return false;
  const itemId = hero.items[slot];
  if (!isItemId(itemId)) return false;
  hero.items.splice(slot, 1);
  hero.gold += sellValue(itemId);
  refreshHeroStats(hero);
  return true;
}
