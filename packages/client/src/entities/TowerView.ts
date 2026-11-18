import Phaser from "phaser";
import type { Tower } from "@moba/shared/schema";
import { teamColor, UI_FONT } from "../theme";

/** Raio usado para clique e para desenhar (o nexus é maior). */
export function towerRadius(tier: string): number {
  return tier === "nexus" ? 30 : 22;
}

const BAR_W = 56;
const BAR_H = 6;

/** Visual provisório de torre/nexus: bloco na cor do time, barra de HP e escudo quando invulnerável. */
export class TowerView {
  readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Graphics;
  private readonly shield: Phaser.GameObjects.Arc;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly color: number;
  private readonly radius: number;
  private lastKey = "";
  private flashTimer?: Phaser.Time.TimerEvent;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tower: Tower,
  ) {
    this.color = teamColor(tower.team);
    this.radius = towerRadius(tower.tier);
    this.body = scene.add.graphics();
    this.shield = scene.add.circle(0, 0, this.radius + 8).setStrokeStyle(2, 0xbfe6ff, 0.9).setFillStyle(0xbfe6ff, 0.12);
    this.hpBar = scene.add.graphics();
    this.label = scene.add
      .text(0, 0, tower.tier === "nexus" ? "N" : tower.tier === "inner" ? "2" : "1", {
        fontFamily: UI_FONT,
        fontSize: "14px",
        color: "#ffffff",
      })
      .setOrigin(0.5)
      .setStroke("#000000", 3);
    this.container = scene.add.container(tower.x, tower.y, [this.shield, this.body, this.label, this.hpBar]);
    this.container.setDepth(10 + tower.y / 10000);
  }

  get x(): number {
    return this.tower.x;
  }

  get y(): number {
    return this.tower.y;
  }

  get hitRadius(): number {
    return this.radius;
  }

  sync(tower: Tower, invulnerable: boolean): void {
    const ratio = tower.maxHp > 0 ? Phaser.Math.Clamp(tower.hp / tower.maxHp, 0, 1) : 0;
    const key = `${tower.dead}|${invulnerable}|${ratio.toFixed(3)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.shield.setVisible(invulnerable && !tower.dead);
    this.label.setVisible(!tower.dead);
    this.drawBody(tower.dead, this.color);
    this.hpBar.clear();
    if (tower.dead) return;
    const x = -BAR_W / 2;
    const y = -this.radius - 16;
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, BAR_H + 2);
    this.hpBar.fillStyle(this.color).fillRect(x, y, BAR_W * ratio, BAR_H);
  }

  flash(): void {
    this.drawBody(false, 0xffffff);
    this.flashTimer?.remove();
    this.flashTimer = this.scene.time.delayedCall(80, () => this.drawBody(this.tower.dead, this.color));
  }

  private drawBody(dead: boolean, color: number): void {
    const r = this.radius;
    const g = this.body;
    g.clear();
    if (dead) {
      // Escombros.
      g.fillStyle(0x4a4a44).fillRect(-r, -r / 3, r * 2, r);
      g.fillStyle(0x6a6a62).fillRect(-r + 4, -r / 3 + 3, r - 6, r / 2);
      return;
    }
    g.fillStyle(0x222222).fillRect(-r - 2, -r - 2, r * 2 + 4, r * 2 + 4);
    g.fillStyle(0x8d8b80).fillRect(-r, -r, r * 2, r * 2);
    g.fillStyle(color).fillRect(-r + 5, -r + 5, r * 2 - 10, r * 2 - 10);
  }

  destroy(): void {
    this.flashTimer?.remove();
    this.container.destroy();
  }
}
