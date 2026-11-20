// Arrumação da vitrine da loja (só visual, sem regra de jogo): categorias e linhas de melhoria.
import { ITEMS, type ItemId } from "@moba/shared";

/** Categorias da loja (só visual). Cada item básico abre uma coluna com as melhorias dele. */
export type Category = "ataque" | "defesa" | "magia";

export const CATEGORY_NAME: Record<Category, string> = {
  ataque: "Ataque",
  defesa: "Defesa",
  magia: "Utilidade",
};

/** Categoria de cada item (um item novo sem categoria não compila). */
export const ITEM_CATEGORY: Record<ItemId, Category> = {
  espada: "ataque",
  luvas: "ataque",
  lamina: "ataque",
  montante: "ataque",
  manoplas: "ataque",
  sabre: "ataque",
  cota: "defesa",
  armadura: "defesa",
  capa: "defesa",
  couraca: "defesa",
  egide: "defesa",
  cristal: "magia",
  amuleto: "magia",
  botas: "magia",
  orbe: "magia",
};

const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

/** Linhas da categoria: cada item básico seguido das melhorias dele ("Espada curta → Montante"). */
export function shopChains(category: Category): ItemId[][] {
  return ITEM_IDS.filter((id) => ITEM_CATEGORY[id] === category && !ITEMS[id].upgradeFrom).map((base) => [
    base,
    ...ITEM_IDS.filter((id) => ITEMS[id].upgradeFrom === base),
  ]);
}

