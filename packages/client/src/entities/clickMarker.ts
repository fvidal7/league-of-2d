import type Phaser from "phaser";

/** Indicador de clique no chão: um anel que encolhe e some. */
export function showClickMarker(scene: Phaser.Scene, x: number, y: number, color = 0x7dff7d): void {
  const ring = scene.add.circle(x, y, 14);
  ring.setStrokeStyle(2, color);
  ring.setDepth(5);
  scene.tweens.add({
    targets: ring,
    scale: 0.2,
    alpha: 0,
    duration: 400,
    ease: "Quad.easeIn",
    onComplete: () => ring.destroy(),
  });
}
