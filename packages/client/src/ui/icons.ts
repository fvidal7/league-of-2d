// Ícones de interface do Ninja Adventure (pasta `public/assets/ninja/ui`, origem em CREDITOS.md).
import type { ItemId } from "@moba/shared";

const UI_DIR = "assets/ninja/ui";

/** Moeda de ouro (7×7, ampliada pelo CSS). */
export const COIN_ICON = `${UI_DIR}/coin.png`;

/** Ícone 24×24 do item (`ui/items/<id>.png`). */
export function itemIcon(id: ItemId): string {
  return `${UI_DIR}/items/${id}.png`;
}
