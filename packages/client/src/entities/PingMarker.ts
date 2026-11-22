import Phaser from "phaser";
import { PING, type PingKind } from "@moba/shared";
import { drawPingIcon, PING_COLOR } from "../gfx/pingStyle";
import { UI_FONT } from "../theme";

/** Altura do ícone acima do ponto marcado (px de mundo). */
const ICON_RISE = 38;
const ICON_SIZE = 22;
/** Os anéis do chão crescem até este raio e recomeçam (px de mundo). */
const RING_MAX = 46;
const RING_CYCLE_MS = 900;
/** Some aos poucos no fim. */
const FADE_MS = 400;

/**
 * Sinal de um aliado no mapa: anéis crescendo no chão, o ícone balançando acima do ponto e o nome
 * de quem sinalizou. Marcando uma unidade, acompanha ela (a cena passa a posição a cada quadro).
 */
export class PingMarker {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly icon: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly bornAt: number;
  private x: number;
  private y: number;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly kind: PingKind,
    readonly targetId: string,
    x: number,
    y: number,
    name: string,
  ) {
    this.x = x;
    this.y = y;
    this.bornAt = scene.time.now;
    this.ground = scene.add.graphics().setDepth(9.6);
    this.icon = scene.add.graphics().setDepth(58);
    this.label = scene.add
      .text(0, 0, name, { fontFamily: UI_FONT, fontSize: "10px", color: "#ffffff" })
      .setStroke("#000000", 3)
      .setOrigin(0.5, 0)
      .setDepth(58);
  }

  get expired(): boolean {
    return this.scene.time.now - this.bornAt >= PING.showMs;
  }

  /** Redesenha; `at` é a posição atual da unidade marcada (undefined = fica onde estava). */
  update(at?: { x: number; y: number }): void {
    if (at) {
      this.x = at.x;
      this.y = at.y;
    }
    const age = this.scene.time.now - this.bornAt;
    const alpha = Phaser.Math.Clamp((PING.showMs - age) / FADE_MS, 0, 1);
    const color = PING_COLOR[this.kind];
    const g = this.ground;
    g.clear();
    for (const offset of [0, RING_CYCLE_MS / 2]) {
      const t = ((age + offset) % RING_CYCLE_MS) / RING_CYCLE_MS;
      g.lineStyle(3, color, alpha * (1 - t)).strokeEllipse(this.x, this.y + 8, RING_MAX * 2 * t, RING_MAX * 0.9 * t);
    }
    g.fillStyle(color, 0.25 * alpha).fillEllipse(this.x, this.y + 8, 22, 10);

    // Entra pulando e depois balança de leve.
    const pop = Phaser.Math.Clamp(age / 160, 0, 1);
    const scale = 0.4 + 0.6 * Phaser.Math.Easing.Back.Out(pop);
    const bob = Math.sin(age / 160) * 2;
    const iy = this.y - ICON_RISE + bob;
    const ic = this.icon;
    ic.clear();
    ic.fillStyle(0x0b1020, 0.75 * alpha).fillCircle(this.x, iy, (ICON_SIZE / 2 + 6) * scale);
    ic.lineStyle(2, color, alpha).strokeCircle(this.x, iy, (ICON_SIZE / 2 + 6) * scale);
    drawPingIcon(ic, this.kind, this.x, iy, ICON_SIZE * scale, color, alpha);
    this.label.setPosition(this.x, iy + ICON_SIZE / 2 + 8).setAlpha(alpha);
  }

  destroy(): void {
    this.ground.destroy();
    this.icon.destroy();
    this.label.destroy();
  }
}
