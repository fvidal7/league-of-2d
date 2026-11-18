import Phaser from "phaser";
import { minionRadius } from "@moba/shared";
import type { Minion } from "@moba/shared/schema";
import { teamColor } from "../theme";

const BAR_W = 22;
const BAR_H = 3;

/** Visual provisório de minion: corpo a corpo é um círculo, à distância é um losango. */
export class MinionView {
  readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Graphics;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly color: number;
  readonly radius: number;
  private lastRatio = -1;
  private flashTimer?: Phaser.Time.TimerEvent;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kind: string,
    minion: Minion,
  ) {
    this.color = teamColor(minion.team);
    this.radius = minionRadius(kind);
    this.body = scene.add.graphics();
    this.hpBar = scene.add.graphics();
    this.container = scene.add.container(minion.x, minion.y, [this.body, this.hpBar]);
    this.drawBody(this.color);
    this.sync(minion);
  }

  get x(): number {
    return this.container.x;
  }

  get y(): number {
    return this.container.y;
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
    this.container.setDepth(10 + y / 10000);
  }

  sync(minion: Minion): void {
    const ratio = minion.maxHp > 0 ? Phaser.Math.Clamp(minion.hp / minion.maxHp, 0, 1) : 0;
    if (ratio === this.lastRatio) return;
    this.lastRatio = ratio;
    const x = -BAR_W / 2;
    const y = -this.radius - 7;
    this.hpBar.clear();
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, BAR_H + 2);
    this.hpBar.fillStyle(this.color).fillRect(x, y, BAR_W * ratio, BAR_H);
  }

  flash(): void {
    this.drawBody(0xffffff);
    this.flashTimer?.remove();
    this.flashTimer = this.scene.time.delayedCall(80, () => this.drawBody(this.color));
  }

  /** Some aos poucos depois de morrer. */
  fadeOut(): void {
    this.scene.tweens.add({ targets: this.container, alpha: 0, scale: 0.6, duration: 250, onComplete: () => this.destroy() });
  }

  private drawBody(color: number): void {
    const r = this.radius;
    const g = this.body;
    g.clear();
    g.fillStyle(color).lineStyle(2, 0x111111);
    if (this.kind === "ranged") {
      const points = [new Phaser.Math.Vector2(0, -r), new Phaser.Math.Vector2(r, 0), new Phaser.Math.Vector2(0, r), new Phaser.Math.Vector2(-r, 0)];
      g.fillPoints(points, true).strokePoints(points, true);
    } else {
      g.fillCircle(0, 0, r).strokeCircle(0, 0, r);
    }
  }

  destroy(): void {
    this.flashTimer?.remove();
    this.container.destroy();
  }
}
