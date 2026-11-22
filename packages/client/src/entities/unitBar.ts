import type Phaser from "phaser";

/** Contorno da barra quando um auto-ataque do próprio herói já mata (aviso de último golpe). */
const LETHAL_COLOR = 0xffffff;

/**
 * Barrinha de HP de minion e de monstro de acampamento: fundo escuro e a parte cheia na cor. Com
 * `lethal` (um golpe do próprio herói mata), ganha um contorno branco por fora, como no LoL.
 */
export function drawUnitBar(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  ratio: number,
  color: number,
  lethal: boolean,
): void {
  if (lethal) {
    g.fillStyle(0x000000, 0.9).fillRect(x - 3, y - 3, width + 6, height + 6);
    g.fillStyle(LETHAL_COLOR, 1).fillRect(x - 2, y - 2, width + 4, height + 4);
    g.fillStyle(0x000000, 0.9).fillRect(x - 1, y - 1, width + 2, height + 2);
  } else {
    g.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, width + 2, height + 2);
  }
  g.fillStyle(color).fillRect(x, y, width * ratio, height);
}
