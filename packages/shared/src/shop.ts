// Regras da loja: onde dá para comprar e se a compra é válida. O servidor decide; o cliente só mostra.
import { CONSUMABLES, ITEMS, MAP_WIDTH_TILES, SHOP, TILE_SIZE, isConsumableId, type ItemId } from "./balance";
import { LAYOUT } from "./map/generateLaneMap";
import { isItemId } from "./heroStats";

/** Borda interna da base (inclui a abertura do muro), em px a partir do lado do time. */
const BASE_DEPTH = (LAYOUT.baseWallX + 1) * TILE_SIZE;
const BASE_TOP = LAYOUT.base.top * TILE_SIZE;
const BASE_BOTTOM = (LAYOUT.base.bottom + 1) * TILE_SIZE;

/** Retângulo da base de cada time (onde fica a loja). */
export function shopZone(team: string): { x: number; y: number; width: number; height: number } {
  const x = team === "red" ? MAP_WIDTH_TILES * TILE_SIZE - BASE_DEPTH : 0;
  return { x, y: BASE_TOP, width: BASE_DEPTH, height: BASE_BOTTOM - BASE_TOP };
}

export function inShopZone(team: string, x: number, y: number): boolean {
  const z = shopZone(team);
  return x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height;
}

interface ShopperLike {
  team: string;
  x: number;
  y: number;
  dead: boolean;
  gold: number;
  items: { length: number } & Iterable<string>;
}

/** Morto ou dentro da própria base. */
export function canUseShop(hero: ShopperLike): boolean {
  return hero.dead || inShopZone(hero.team, hero.x, hero.y);
}

export type BuyBlock = "unknown" | "away" | "full" | "unique" | "gold";

/**
 * Espaço do item que a compra substitui: o de origem de uma melhoria (o primeiro, se tiver mais de
 * um). -1 = a compra ocupa um espaço novo.
 */
export function upgradeSlot(items: Iterable<string>, itemId: ItemId): number {
  const from = ITEMS[itemId].upgradeFrom;
  return from ? [...items].indexOf(from) : -1;
}

/** Quanto a compra custa agora: o preço cheio, ou só a diferença se for melhoria de um item que já tem. */
export function buyCost(items: Iterable<string>, itemId: ItemId): number {
  const slot = upgradeSlot(items, itemId);
  const from = ITEMS[itemId].upgradeFrom;
  return slot >= 0 && from ? ITEMS[itemId].cost - ITEMS[from].cost : ITEMS[itemId].cost;
}

export function buyBlockedReason(hero: ShopperLike, itemId: string): BuyBlock | null {
  if (!isItemId(itemId)) return "unknown";
  if (!canUseShop(hero)) return "away";
  if (hero.items.length >= SHOP.slots && upgradeSlot(hero.items, itemId) < 0) return "full";
  if (ITEMS[itemId].unique && [...hero.items].includes(itemId)) return "unique";
  if (hero.gold < buyCost(hero.items, itemId)) return "gold";
  return null;
}

/** Patrimônio do herói: o ouro na mão mais o preço dos itens e das poções (o que o placar mostra como ouro total). */
export function netWorth(hero: { gold: number; items: Iterable<string>; potions?: number }): number {
  let total = hero.gold + (hero.potions ?? 0) * CONSUMABLES.pocao.cost;
  for (const id of hero.items) if (isItemId(id)) total += ITEMS[id].cost;
  return total;
}

export type ConsumableBuyBlock = "unknown" | "away" | "max" | "gold";

/** Comprar consumível: na base ou morto, até o máximo que dá para carregar. */
export function consumableBuyBlockedReason(hero: ShopperLike & { potions: number }, id: string): ConsumableBuyBlock | null {
  if (!isConsumableId(id)) return "unknown";
  if (!canUseShop(hero)) return "away";
  const def = CONSUMABLES[id];
  if (hero.potions >= def.maxCarried) return "max";
  if (hero.gold < def.cost) return "gold";
  return null;
}

export type ConsumableUseBlock = "unknown" | "dead" | "none" | "active";

/** Beber a poção: vivo, com uma na mão e sem outra ainda fazendo efeito. */
export function consumableUseBlockedReason(
  hero: { dead: boolean; potions: number; potionUntil: number },
  id: string,
  time: number,
): ConsumableUseBlock | null {
  if (!isConsumableId(id)) return "unknown";
  if (hero.dead) return "dead";
  if (hero.potions <= 0) return "none";
  if (time < hero.potionUntil) return "active";
  return null;
}

/** Ouro devolvido ao vender o item. */
export function sellValue(itemId: ItemId): number {
  return Math.floor(ITEMS[itemId].cost * SHOP.sellRefund);
}

/** Texto curto dos bônus do item ("+12 dano · +150 HP"). */
export function itemBonusText(itemId: ItemId): string {
  return itemBonusLines(itemId).join(" · ");
}

/** Um texto por bônus do item ("+12 dano", "+150 HP"...). */
export function itemBonusLines(itemId: ItemId): string[] {
  const b = ITEMS[itemId].bonus;
  const parts: string[] = [];
  if (b.damage) parts.push(`+${b.damage} dano`);
  if (b.hp) parts.push(`+${b.hp} HP`);
  if (b.mana) parts.push(`+${b.mana} mana`);
  if (b.attackSpeed) parts.push(`+${Math.round(b.attackSpeed * 100)}% vel. de ataque`);
  if (b.speed) parts.push(`+${b.speed} velocidade`);
  if (b.hpRegen) parts.push(`+${b.hpRegen} HP/s`);
  if (b.manaRegen) parts.push(`+${b.manaRegen} mana/s`);
  if (b.cooldown) parts.push(`-${Math.round(b.cooldown * 100)}% recarga`);
  if (b.damageReduction) parts.push(`-${Math.round(b.damageReduction * 100)}% dano recebido`);
  if (b.tenacity) parts.push(`-${Math.round(b.tenacity * 100)}% duração de controle`);
  return parts;
}
