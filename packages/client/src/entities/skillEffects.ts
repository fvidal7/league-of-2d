import type Phaser from "phaser";
import { FX } from "../gfx/assets";

/** Tamanho de um quadro da explosão no pacote (px). */
const EXPLOSION_FRAME = 40;

/** Explosão da bola de fogo: animação do pacote do tamanho da área, com o raio marcado no chão. */
export function showExplosion(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const area = scene.add.circle(x, y, radius, 0xff6a00, 0.25).setStrokeStyle(2, 0xffd36b, 0.8).setDepth(39);
  scene.tweens.add({ targets: area, alpha: 0, duration: 450, onComplete: () => area.destroy() });
  const blast = scene.add
    .sprite(x, y, FX.explosion)
    .setScale((radius * 2) / EXPLOSION_FRAME)
    .setDepth(40);
  blast.play(FX.explosion);
  blast.once("animationcomplete", () => blast.destroy());
}

/** Rastro da investida: nuvens de poeira do ponto de partida até o fim. */
export function showDashTrail(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  const puffs = 4;
  for (let i = 0; i < puffs; i++) {
    const t = i / (puffs - 1);
    const puff = scene.add
      .sprite(fromX + (toX - fromX) * t, fromY + (toY - fromY) * t + 8, FX.smoke)
      .setScale(1.2)
      .setDepth(8)
      .setVisible(false);
    // As nuvens aparecem em sequência, acompanhando o herói.
    scene.time.delayedCall(i * 40, () => {
      puff.setVisible(true).play(FX.smoke);
      puff.once("animationcomplete", () => puff.destroy());
    });
  }
}
