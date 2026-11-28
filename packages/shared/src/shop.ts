// Regras da loja: onde dá para comprar e se a compra é válida. O servidor decide; o cliente só mostra.
import { CONSUMABLES, ITEMS, SHOP, isConsumableId, type ItemId } from "./balance";
import type { GameMap, MapRect } from "./map/gameMap";
import { isItemId } from "./heroStats";

/** Retângulo da base de cada time (onde fica a loja), no mapa da partida. */
export function shopZone(map: GameMap, team: string): MapRect {
  return map.shops[team === "red" ? "red" : "blue"];
}

export function inShopZone(map: GameMap, team: string, x: number, y: number): boolean {
  const z = shopZone(map, team);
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
export function canUseShop(map: GameMap, hero: ShopperLike): boolean {
  // A arena não tem loja: todos jogam com o mesmo nível e sem itens.
  if (map.arena) return false;
  return hero.dead || inShopZone(map, hero.team, hero.x, hero.y);
}

export type BuyBlock = "unknown" | "away" | "full" | "unique" | "group" | "gold";

/**
 * Espaço do item que a compra substitui: o de origem de uma melhoria (o primeiro, se tiver mais de
 * um). -1 = a compra ocupa um espaço novo.
 */
export function upgradeSlot(items: Iterable<string>, itemId: ItemId): number {
  const from = ITEMS[itemId].upgradeFrom;
  return from ? [...items].indexOf(from) : -1;
}

/**
 * O herói já tem outro item do mesmo grupo (outro par de botas). O item de origem de uma melhoria
 * não conta, porque a melhoria fica no lugar dele.
 */
export function hasOtherOfGroup(items: Iterable<string>, itemId: ItemId): boolean {
  const group = ITEMS[itemId].group;
  if (!group) return false;
  const owned = [...items];
  const replaced = upgradeSlot(owned, itemId);
  return owned.some((id, i) => i !== replaced && isItemId(id) && ITEMS[id].group === group);
}

/** Quanto a compra custa agora: o preço cheio, ou só a diferença se for melhoria de um item que já tem. */
export function buyCost(items: Iterable<string>, itemId: ItemId): number {
  const slot = upgradeSlot(items, itemId);
  const from = ITEMS[itemId].upgradeFrom;
  return slot >= 0 && from ? ITEMS[itemId].cost - ITEMS[from].cost : ITEMS[itemId].cost;
}

/** O item cabe no que o herói já tem: espaço livre (ou o de origem), único e grupo. Não olha o ouro. */
export function itemFitBlock(items: readonly string[], itemId: ItemId): "full" | "unique" | "group" | null {
  if (items.length >= SHOP.slots && upgradeSlot(items, itemId) < 0) return "full";
  if (ITEMS[itemId].unique && items.includes(itemId)) return "unique";
  if (hasOtherOfGroup(items, itemId)) return "group";
  return null;
}

export function buyBlockedReason(map: GameMap, hero: ShopperLike, itemId: string): BuyBlock | null {
  if (!isItemId(itemId)) return "unknown";
  if (!canUseShop(map, hero)) return "away";
  const fit = itemFitBlock([...hero.items], itemId);
  if (fit) return fit;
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
export function consumableBuyBlockedReason(
  map: GameMap,
  hero: ShopperLike & { potions: number },
  id: string,
): ConsumableBuyBlock | null {
  if (!isConsumableId(id)) return "unknown";
  if (!canUseShop(map, hero)) return "away";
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
  if (b.abilityPower) parts.push(`+${b.abilityPower} poder de habilidade`);
  if (b.critChance) parts.push(`+${Math.round(b.critChance * 100)}% chance de crítico`);
  if (b.critDamage) parts.push(`+${Math.round(b.critDamage * 100)}% dano crítico`);
  if (b.lifesteal) parts.push(`+${Math.round(b.lifesteal * 100)}% roubo de vida`);
  if (b.omnivamp) parts.push(`+${Math.round(b.omnivamp * 100)}% vampirismo`);
  if (b.healShieldPower) parts.push(`+${Math.round(b.healShieldPower * 100)}% cura e escudo`);
  if (b.armor) parts.push(`+${b.armor} armadura`);
  if (b.magicResist) parts.push(`+${b.magicResist} resistência mágica`);
  if (b.armorPen) parts.push(`+${b.armorPen} penetração de armadura`);
  if (b.magicPen) parts.push(`+${Math.round(b.magicPen * 100)}% penetração mágica`);
  return parts;
}
