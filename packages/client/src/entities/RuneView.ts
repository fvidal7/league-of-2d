import Phaser from "phaser";
import { RUNE, captureProgress, isRuneKind } from "@moba/shared";
import type { Rune } from "@moba/shared/schema";
import { runeTexture } from "../gfx/assets";
import { PIXEL_SCALE } from "../gfx/terrain";
import { RUNE_COLOR, teamColor } from "../theme";

/**
 * Runa no chão da ilha: pergaminho flutuando sobre um brilho da cor do tipo, dentro do círculo de
 * captura. Um anel na cor do time que está capturando enche no sentido horário (meio apagado quando
 * os dois times estão dentro). Some quando não há runa.
 */
export class RuneView {
  private readonly container: Phaser.GameObjects.Container;
  private readonly glow: Phaser.GameObjects.Ellipse;
  private readonly sprite: Phaser.GameObjects.Image;
  private readonly circle: Phaser.GameObjects.Graphics;
  private kind = "";
  private lastKey = "";

  constructor(scene: Phaser.Scene, rune: Rune) {
    this.glow = scene.add.ellipse(0, 8, 40, 18, 0xffffff, 0.35).setStrokeStyle(2, 0xffffff, 0.8);
    this.sprite = scene.add.image(0, -6, runeTexture("velocidade")).setScale(PIXEL_SCALE);
    this.container = scene.add.container(rune.x, rune.y, [this.glow, this.sprite]).setVisible(false);
    this.container.setDepth(10 + (rune.y + 8) / 10000);
    // Círculo no chão, por baixo das unidades.
    this.circle = scene.add.graphics({ x: rune.x, y: rune.y }).setDepth(6).setVisible(false);
    // Flutua e pulsa o tempo todo; só aparece quando há runa.
    scene.tweens.add({ targets: this.sprite, y: -14, duration: 700, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    scene.tweens.add({ targets: this.glow, alpha: 0.15, duration: 700, yoyo: true, repeat: -1 });
  }

  sync(rune: Rune, time: number): void {
    if (rune.kind !== this.kind) {
      this.kind = rune.kind;
      this.lastKey = "";
      if (isRuneKind(rune.kind)) {
        const color = RUNE_COLOR[rune.kind];
        this.sprite.setTexture(runeTexture(rune.kind));
        this.glow.setFillStyle(color, 0.35).setStrokeStyle(2, color, 0.9);
      }
      this.container.setVisible(isRuneKind(rune.kind));
      this.circle.setVisible(isRuneKind(rune.kind));
    }
    if (!isRuneKind(rune.kind)) return;
    this.drawCircle(rune, time);
  }

  private drawCircle(rune: Rune, time: number): void {
    const progress = captureProgress(rune, time);
    const contested = !!rune.capTeam && rune.capRate === 0;
    // Redesenha só quando o anel muda de forma visível.
    const key = `${rune.capTeam}|${Math.round(progress * 120)}|${contested}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const r = RUNE.captureRadius;
    const g = this.circle;
    g.clear();
    g.fillStyle(0x000000, 0.12).fillCircle(0, 0, r);
    g.lineStyle(2, RUNE_COLOR[rune.kind as keyof typeof RUNE_COLOR], 0.55).strokeCircle(0, 0, r);
    if (!rune.capTeam || progress <= 0) return;
    const color = teamColor(rune.capTeam);
    g.fillStyle(color, contested ? 0.08 : 0.16).fillCircle(0, 0, r);
    const start = -Math.PI / 2;
    g.lineStyle(6, color, contested ? 0.45 : 0.95);
    g.beginPath();
    g.arc(0, 0, r - 3, start, start + progress * Math.PI * 2, false);
    g.strokePath();
  }

  destroy(): void {
    this.container.destroy();
    this.circle.destroy();
  }
}
