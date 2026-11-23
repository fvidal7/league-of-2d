import type Phaser from "phaser";
import { FX } from "../gfx/assets";

// Estruturas caindo (só visual; o servidor já decidiu tudo): explosão pequena na torre e, no nexus,
// explosões em sequência antes da tela de fim.

/** Evento do jogo (`game.events`) quando o nexus cai: o HUD segura a tela de fim por `NEXUS_FALL_MS`. */
export const NEXUS_FALL_EVENT = "match:nexusFall";
/** Da queda do nexus até a tela de fim. */
export const NEXUS_FALL_MS = 2500;
/** Tempo da câmera deslizando até o nexus, antes das explosões. */
export const NEXUS_PAN_MS = 600;

const EXPLOSION_FRAME = 40;

function blast(scene: Phaser.Scene, x: number, y: number, size: number, depth: number): void {
  const b = scene.add.sprite(x, y, FX.explosion).setScale(size / EXPLOSION_FRAME).setDepth(depth);
  b.play(FX.explosion);
  b.once("animationcomplete", () => b.destroy());
}

function smoke(scene: Phaser.Scene, x: number, y: number, scale: number, depth: number): void {
  const puff = scene.add.sprite(x, y, FX.smoke).setScale(scale).setDepth(depth);
  puff.play(FX.smoke);
  puff.once("animationcomplete", () => puff.destroy());
}

/** Torre caindo: três explosões pequenas no corpo dela e poeira na base. `(x, y)` = meio do corpo. */
export function showTowerCollapse(scene: Phaser.Scene, x: number, y: number, depth: number): void {
  const spots = [
    [0, -10],
    [-14, 8],
    [12, 18],
  ] as const;
  spots.forEach(([dx, dy], i) => scene.time.delayedCall(i * 120, () => blast(scene, x + dx, y + dy, 56, depth)));
  for (let i = 0; i < 4; i++) scene.time.delayedCall(200 + i * 60, () => smoke(scene, x + (i - 1.5) * 16, y + 28, 1.6, depth - 0.001));
}

/**
 * Nexus caindo: explosões em volta dele, uma atrás da outra, e uma grande no fim. `onBlast(i, final)`
 * é chamado a cada explosão (som e tremor ficam com a cena). Começa depois de `NEXUS_PAN_MS`.
 */
export function showNexusFall(
  scene: Phaser.Scene,
  x: number,
  y: number,
  depth: number,
  onBlast: (final: boolean) => void,
): void {
  const count = 6;
  const span = NEXUS_FALL_MS - NEXUS_PAN_MS - 700;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.6;
    const r = 18 + (i % 3) * 10;
    scene.time.delayedCall(NEXUS_PAN_MS + (i * span) / count, () => {
      blast(scene, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, 70, depth);
      onBlast(false);
    });
  }
  scene.time.delayedCall(NEXUS_PAN_MS + span, () => {
    blast(scene, x, y, 150, depth);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      smoke(scene, x + Math.cos(a) * 50, y + 20 + Math.sin(a) * 26, 2, depth - 0.001);
    }
    onBlast(true);
  });
}
