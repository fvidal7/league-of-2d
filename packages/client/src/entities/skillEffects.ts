import type Phaser from "phaser";

/** Explosão da bola de fogo: anel laranja que cresce até o raio e some. */
export function showExplosion(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const blast = scene.add.circle(x, y, radius, 0xff6a00, 0.45).setStrokeStyle(3, 0xffd36b).setDepth(40);
  blast.setScale(0.3);
  scene.tweens.add({
    targets: blast,
    scale: 1,
    alpha: 0,
    duration: 350,
    ease: "Quad.easeOut",
    onComplete: () => blast.destroy(),
  });
}

/** Rastro da investida: faixa clara do ponto de partida até o fim, que some rápido. */
export function showDashTrail(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  const g = scene.add.graphics().setDepth(8);
  g.lineStyle(14, 0xe8e0c8, 0.5).lineBetween(fromX, fromY, toX, toY);
  scene.tweens.add({ targets: g, alpha: 0, duration: 400, onComplete: () => g.destroy() });
}
