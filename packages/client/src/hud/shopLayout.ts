// Arrumação da vitrine da loja (só visual, sem regra de jogo): abas por classe e linhas de melhoria.
import { ITEMS, type HeroType, type ItemId } from "@moba/shared";

/** Abas da loja (só visual): uma por classe, e a de utilidade (botas e consumíveis). */
export type Category = "lutador" | "assassino" | "atirador" | "mago" | "tanque" | "suporte" | "utilidade";

export const CATEGORY_NAME: Record<Category, string> = {
  lutador: "Lutador",
  assassino: "Assassino",
  atirador: "Atirador",
  mago: "Mago",
  tanque: "Tanque",
  suporte: "Suporte",
  utilidade: "Utilidade",
};

/** Aba de cada item (um item novo sem aba não compila). */
export const ITEM_CATEGORY: Record<ItemId, Category> = {
  machado: "lutador",
  carrasco: "lutador",
  laminaSanguinaria: "lutador",
  presaSanguinario: "lutador",
  martelo: "lutador",
  trovejante: "lutador",
  adaga: "assassino",
  ceifadora: "assassino",
  capuz: "assassino",
  emboscada: "assassino",
  laminaCurva: "assassino",
  crepuscular: "assassino",
  arcoCurto: "atirador",
  tresPenas: "atirador",
  aljava: "atirador",
  olhoFalcao: "atirador",
  presaMorcego: "atirador",
  sanguessuga: "atirador",
  tomo: "mago",
  grimorio: "mago",
  cristal: "mago",
  cajado: "mago",
  varinha: "mago",
  pergaminho: "mago",
  colete: "tanque",
  ourico: "tanque",
  manto: "tanque",
  bastiao: "tanque",
  gema: "tanque",
  colosso: "tanque",
  pingente: "suporte",
  relicario: "suporte",
  calice: "suporte",
  flauta: "suporte",
  estandarte: "suporte",
  vanguarda: "suporte",
  botas: "utilidade",
  botasGuerreiro: "utilidade",
  botasFirmeza: "utilidade",
  botasSombrias: "utilidade",
  botasCacador: "utilidade",
  botasSabio: "utilidade",
  botasAladas: "utilidade",
};

/** Aba que a loja abre primeiro para cada herói (a da função dele). */
export const HERO_CATEGORY: Record<HeroType, Category> = {
  cavaleiro: "tanque",
  maga: "mago",
  arqueiro: "atirador",
  monge: "suporte",
  ninja: "assassino",
  samurai: "lutador",
  xama: "mago",
  princesa: "suporte",
  envenenador: "mago",
  berserker: "lutador",
  malabarista: "atirador",
  coruja: "assassino",
  carcereiro: "tanque",
  guardia: "suporte",
};

/** Uma linha da vitrine: o item de origem e as melhorias dele (as Botas têm várias). */
export interface ShopChain {
  base: ItemId;
  upgrades: ItemId[];
}

const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

/** Linhas da aba: cada item de origem seguido das melhorias dele ("Machado de guerra → Machado do carrasco"). */
export function shopChains(category: Category): ShopChain[] {
  return ITEM_IDS.filter((id) => ITEM_CATEGORY[id] === category && !ITEMS[id].upgradeFrom).map((base) => ({
    base,
    upgrades: ITEM_IDS.filter((id) => ITEMS[id].upgradeFrom === base),
  }));
}
