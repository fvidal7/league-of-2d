import type Phaser from "phaser";
import { OWL_COLOR } from "./skillEffects";

/** Marca do Rasante da Coruja: losango roxo pulsando acima da unidade marcada, até gastar ou acabar. */
export class OwlMark {
  private readonly g: Phaser.GameObjects.Graphics;

  /** `until`: horário (performance.now) em que a marca acaba sozinha. */
  constructor(
    scene: Phaser.Scene,
    readonly targetId: string,
    private readonly until: number,
  ) {
    this.g = scene.add.graphics().setDepth(47).setVisible(false);
    this.g.fillStyle(OWL_COLOR, 0.9).lineStyle(2, 0xe6dcff, 1);
    const pts = [
      { x: 0, y: -9 },
      { x: 7, y: 0 },
      { x: 0, y: 9 },
      { x: -7, y: 0 },
    ];
    this.g.beginPath();
    this.g.moveTo(pts[0]!.x, pts[0]!.y);
    for (const p of pts.slice(1)) this.g.lineTo(p.x, p.y);
    this.g.closePath();
    this.g.fillPath();
    this.g.strokePath();
    scene.tweens.add({ targets: this.g, scale: 1.25, duration: 350, yoyo: true, repeat: -1 });
  }

  expired(now: number): boolean {
    return now >= this.until;
  }

  /** `at`: posição desenhada da unidade (sem ela, a marca fica escondida). */
  update(at: { x: number; y: number } | undefined): void {
    this.g.setVisible(!!at);
    if (at) this.g.setPosition(at.x, at.y - 44);
  }

  destroy(): void {
    this.g.destroy();
  }
}
