import type Phaser from "phaser";
import { FX } from "../gfx/assets";

// Efeitos de vida do herói (só visual, vistos por todos): morrer, renascer e subir de nível.

/** Quanto tempo o boneco pisca e apaga ao morrer. */
const DEATH_FADE_MS = 600;
/** Quantas piscadas cabem nesse tempo. */
const DEATH_BLINKS = 4;
const RESPAWN_MS = 750;
const LEVEL_UP_MS = 750;
const GOLD = 0xffd84a;
const LIGHT = 0xfff2b0;

/** Morte: a cópia do boneco (`ghost`) pisca e apaga em ~0,6 s, com fumaça no lugar. */
export function showDeathFade(scene: Phaser.Scene, ghost: Phaser.GameObjects.Sprite, feetX: number, feetY: number): void {
  ghost.setTint(0xb0b0b0);
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: DEATH_FADE_MS,
    onUpdate: (tween) => {
      const t = tween.getValue() ?? 1;
      ghost.setAlpha(1 - t * 0.8).setVisible(Math.floor(t * DEATH_BLINKS * 2) % 2 === 0);
    },
    onComplete: () => ghost.destroy(),
  });
  for (let i = 0; i < 3; i++) {
    const puff = scene.add
      .sprite(feetX + (i - 1) * 12, feetY - 6 - (i % 2) * 10, FX.smoke)
      .setScale(1.6)
      .setDepth(ghost.depth + 0.001)
      .setVisible(false);
    scene.time.delayedCall(i * 90, () => {
      puff.setVisible(true).play(FX.smoke);
      puff.once("animationcomplete", () => puff.destroy());
    });
  }
}

/** Renascer: um facho de luz que se fecha e um anel no chão do ponto de nascimento. */
export function showRespawnGlow(scene: Phaser.Scene, feetX: number, feetY: number, depth: number): void {
  const beam = scene.add.rectangle(feetX, feetY, 40, 110, LIGHT, 0.55).setOrigin(0.5, 1).setDepth(depth + 0.001);
  scene.tweens.add({ targets: beam, scaleX: 0, alpha: 0, duration: RESPAWN_MS, ease: "Cubic.In", onComplete: () => beam.destroy() });
  const ring = scene.add.ellipse(feetX, feetY, 56, 24, LIGHT, 0.35).setStrokeStyle(2, GOLD, 0.95).setDepth(depth - 0.001).setScale(0.3);
  scene.tweens.add({ targets: ring, scale: 1.4, alpha: 0, duration: RESPAWN_MS, ease: "Cubic.Out", onComplete: () => ring.destroy() });
}

/**
 * Subir de nível: dois anéis dourados sobem dos pés até a cabeça e somem. Ficam dentro do container do
 * herói, para acompanhar quem está andando.
 */
export function showLevelUp(scene: Phaser.Scene, container: Phaser.GameObjects.Container, feetY: number, topY: number, width: number): void {
  for (let i = 0; i < 2; i++) {
    const ring = scene.add.ellipse(0, feetY, width, width * 0.4).setStrokeStyle(3, GOLD, 1).setAlpha(0);
    // No fim do container: por cima do boneco.
    container.add(ring);
    scene.tweens.add({
      targets: ring,
      y: topY,
      alpha: { from: 1, to: 0 },
      scale: { from: 1, to: 0.7 },
      delay: i * 180,
      duration: LEVEL_UP_MS,
      ease: "Sine.Out",
      onComplete: () => ring.destroy(),
    });
  }
}
