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

/** Rastro de deslocamento (Investida, Passo ágil): nuvens de poeira do ponto de partida até o fim. */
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

/** Anel que cresce do centro até o raio e some (escudo, golpe sísmico). */
function ring(scene: Phaser.Scene, x: number, y: number, radius: number, color: number, fill: number, ms: number): void {
  const c = scene.add.circle(x, y, radius, color, fill).setStrokeStyle(3, color, 0.9).setDepth(39).setScale(0.2);
  scene.tweens.add({ targets: c, scale: 1, alpha: 0, duration: ms, ease: "Cubic.Out", onComplete: () => c.destroy() });
}

/** Escudo do Cavaleiro ligando. */
export function showShield(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 34, 0x8fe3ff, 0.2, 400);
}

/** Golpe sísmico: onda de choque marrom e poeira em volta. */
export function showShockwave(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, radius, 0xd9a35b, 0.3, 450);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const puff = scene.add.sprite(x + Math.cos(a) * radius * 0.7, y + Math.sin(a) * radius * 0.7, FX.smoke).setScale(1.4).setDepth(38);
    puff.play(FX.smoke);
    puff.once("animationcomplete", () => puff.destroy());
  }
}

/** Geada: círculo de gelo que fica um instante no chão. */
export function showFrost(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const area = scene.add.circle(x, y, radius, 0x9fdcff, 0.4).setStrokeStyle(3, 0xe6f8ff, 0.95).setDepth(7);
  scene.tweens.add({ targets: area, alpha: 0, delay: 250, duration: 600, onComplete: () => area.destroy() });
  ring(scene, x, y, radius, 0xe6f8ff, 0, 300);
}

/** Aviso do meteoro: círculo vermelho pulsando no chão até a queda. */
export function showMeteorWarning(scene: Phaser.Scene, x: number, y: number, radius: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, 0xff3b1f, 0.18).setStrokeStyle(3, 0xff6a3b, 0.9).setDepth(7);
  const core = scene.add.circle(x, y, radius, 0xff3b1f, 0.25).setDepth(7).setScale(0);
  // O miolo cresce até a borda no tempo exato da queda.
  scene.tweens.add({ targets: core, scale: 1, duration: ms, ease: "Linear" });
  scene.tweens.add({ targets: area, alpha: 0.5, duration: 160, yoyo: true, repeat: -1 });
  scene.time.delayedCall(ms, () => {
    area.destroy();
    core.destroy();
  });
}

/** Impacto da Flecha do caçador no herói. */
export function showHunterHit(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 30, 0xffe066, 0.3, 350);
}
