import type Phaser from "phaser";
import { UI_FONT } from "../theme";

/** Número de dano que sobe e some. */
export function showFloatingText(scene: Phaser.Scene, x: number, y: number, text: string, color: string, size = 14): void {
  const label = scene.add
    .text(x + (Math.random() - 0.5) * 16, y - 20, text, { fontFamily: UI_FONT, fontSize: `${size}px`, color })
    .setOrigin(0.5)
    .setStroke("#000000", 3)
    .setDepth(100);
  scene.tweens.add({
    targets: label,
    y: label.y - 28,
    alpha: 0,
    duration: 700,
    ease: "Quad.easeOut",
    onComplete: () => label.destroy(),
  });
}
