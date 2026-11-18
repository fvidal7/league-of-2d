import Phaser from "phaser";
import { isRuneKind } from "@moba/shared";
import type { Rune } from "@moba/shared/schema";
import { runeTexture } from "../gfx/assets";
import { PIXEL_SCALE } from "../gfx/terrain";
import { RUNE_COLOR } from "../theme";

/** Runa no chão da ilha: pergaminho flutuando sobre um brilho da cor do tipo. Some quando não há runa. */
export class RuneView {
  private readonly container: Phaser.GameObjects.Container;
  private readonly glow: Phaser.GameObjects.Ellipse;
  private readonly sprite: Phaser.GameObjects.Image;
  private kind = "";

  constructor(scene: Phaser.Scene, rune: Rune) {
    this.glow = scene.add.ellipse(0, 8, 40, 18, 0xffffff, 0.35).setStrokeStyle(2, 0xffffff, 0.8);
    this.sprite = scene.add.image(0, -6, runeTexture("velocidade")).setScale(PIXEL_SCALE);
    this.container = scene.add.container(rune.x, rune.y, [this.glow, this.sprite]).setVisible(false);
    this.container.setDepth(10 + (rune.y + 8) / 10000);
    // Flutua e pulsa o tempo todo; só aparece quando há runa.
    scene.tweens.add({ targets: this.sprite, y: -14, duration: 700, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    scene.tweens.add({ targets: this.glow, alpha: 0.15, duration: 700, yoyo: true, repeat: -1 });
  }

  sync(rune: Rune): void {
    if (rune.kind === this.kind) return;
    this.kind = rune.kind;
    if (!isRuneKind(rune.kind)) {
      this.container.setVisible(false);
      return;
    }
    const color = RUNE_COLOR[rune.kind];
    this.sprite.setTexture(runeTexture(rune.kind));
    this.glow.setFillStyle(color, 0.35).setStrokeStyle(2, color, 0.9);
    this.container.setVisible(true);
  }

  destroy(): void {
    this.container.destroy();
  }
}
