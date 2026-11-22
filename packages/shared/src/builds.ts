// Lista de compra de cada herói: os bots compram por ela e a Compra rápida do jogador recomenda por ela.
import { CONSUMABLES, ITEMS, SHOP, type ConsumableId, type HeroType, type ItemId } from "./balance";
import { buyCost, itemFitBlock } from "./shop";

/**
 * Itens finais de cada herói, na ordem de prioridade (um por espaço). Compra-se primeiro o item de
 * origem de cada um (os iniciais e as Botas, na ordem da lista) e depois as melhorias.
 */
export const HERO_BUILD: Record<HeroType, readonly ItemId[]> = {
  cavaleiro: ["ourico", "botasFirmeza", "bastiao", "colosso"],
  maga: ["grimorio", "botasSabio", "pergaminho", "cajado"],
  arqueiro: ["olhoFalcao", "botasCacador", "tresPenas", "sanguessuga"],
  monge: ["flauta", "botasAladas", "relicario", "vanguarda"],
  ninja: ["ceifadora", "botasSombrias", "crepuscular", "emboscada"],
  samurai: ["presaSanguinario", "botasGuerreiro", "carrasco", "ourico"],
  xama: ["pergaminho", "botasSabio", "grimorio", "cajado"],
  princesa: ["vanguarda", "botasFirmeza", "ourico", "flauta"],
  envenenador: ["pergaminho", "botasSabio", "cajado", "grimorio"],
  berserker: ["carrasco", "botasGuerreiro", "presaSanguinario", "colosso"],
  malabarista: ["tresPenas", "botasCacador", "olhoFalcao", "sanguessuga"],
  coruja: ["crepuscular", "botasSombrias", "emboscada", "ceifadora"],
  carcereiro: ["ourico", "botasFirmeza", "colosso", "bastiao"],
  guardia: ["flauta", "botasSabio", "relicario", "cajado"],
};

export function heroBuild(heroType: string): readonly ItemId[] {
  return HERO_BUILD[heroType as HeroType] ?? HERO_BUILD.cavaleiro;
}

/**
 * O que ainda falta da lista `build`, na ordem de compra: primeiro o item de origem de cada final que
 * ainda não tem (nem ele nem o final), na ordem da lista; depois os finais que faltam.
 */
export function buildSteps(build: readonly ItemId[], owned: readonly string[]): ItemId[] {
  const missing = build.filter((id) => !owned.includes(id));
  const steps: ItemId[] = [];
  for (const id of missing) {
    const from = ITEMS[id].upgradeFrom;
    if (!from || !owned.includes(from)) steps.push(from ?? id);
  }
  for (const id of missing) steps.push(id);
  return [...new Set(steps)];
}

/** Próximo item da lista (o que os bots compram). Undefined = já tem tudo. */
export function nextBuildItem(build: readonly ItemId[], owned: readonly string[]): ItemId | undefined {
  return buildSteps(build, owned)[0];
}

export type QuickBuy = { kind: "item"; id: ItemId; cost: number } | { kind: "consumable"; id: ConsumableId; cost: number };

interface QuickBuyer {
  heroType: string;
  gold: number;
  potions: number;
  items: { length: number } & Iterable<string>;
}

/**
 * Compra rápida: o próximo item da lista do herói que cabe nos espaços dele (pulando o que um item
 * fora da lista impede, como outro par de botas). Sem ouro para ele, uma poção, se tiver menos de
 * `SHOP.quickBuyPotions` e der para pagar; com a lista completa, poções até o máximo. Não olha se está
 * na base: o botão só aparece lá (ou morto) e o servidor valida a compra.
 */
export function quickBuyPick(hero: QuickBuyer): QuickBuy | undefined {
  const owned = [...hero.items];
  const itemId = buildSteps(heroBuild(hero.heroType), owned).find((id) => !itemFitBlock(owned, id));
  const item: QuickBuy | undefined = itemId && { kind: "item", id: itemId, cost: buyCost(owned, itemId) };
  const potion: QuickBuy = { kind: "consumable", id: "pocao", cost: CONSUMABLES.pocao.cost };
  if (item && hero.gold >= item.cost) return item;
  if (hero.potions < SHOP.quickBuyPotions && hero.gold >= potion.cost) return potion;
  if (item) return item;
  return hero.potions < CONSUMABLES.pocao.maxCarried ? potion : undefined;
}
