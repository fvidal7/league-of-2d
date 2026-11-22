import Phaser from "phaser";
import type { Targetable } from "./hitArea";

const RED = 0xff3b3b;
/** Mira do alvo travado (toque): amarela, para não se confundir com o anel vermelho do alvo atual. */
const LOCK = 0xffd84a;
/** Ritmo da pulsação do anel e do balanço da seta (ms por ciclo). */
const PULSE_MS = 700;
/** Distância da seta acima do topo do corpo (passa por cima do nome e da barra de HP). */
const ARROW_GAP = 30;

/**
 * Marca a unidade que o próprio herói está atacando (anel vermelho pulsando nos pés e seta
 * acima da cabeça) e, mais fraco, o inimigo sob o cursor (o que um clique direito vai atacar).
 */
export class TargetMarker {
  /** Anéis no chão, abaixo das unidades. */
  private readonly ground: Phaser.GameObjects.Graphics;
  /** Seta acima de tudo. */
  private readonly arrow: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {
    this.ground = scene.add.graphics().setDepth(9.5);
    this.arrow = scene.add.graphics().setDepth(60);
  }

  /**
   * Redesenha a cada quadro. Quem chama não passa `hover` quando ele já é o alvo. `locked` é o
   * alvo travado do toque: ganha uma mira de quatro cantos em volta do corpo.
   */
  draw(target: Targetable | undefined, hover: Targetable | undefined, locked?: Targetable): void {
    const g = this.ground;
    const a = this.arrow;
    g.clear();
    a.clear();
    const t = (this.scene.time.now % PULSE_MS) / PULSE_MS;
    const wave = Math.sin(t * Math.PI * 2);

    if (locked) this.drawLock(locked, wave);

    if (hover) {
      const { cx, feet, w } = this.footprint(hover);
      g.lineStyle(2, RED, 0.55).strokeEllipse(cx, feet, w, w * 0.42);
    }
    if (!target) return;

    const { cx, feet, w } = this.footprint(target);
    const grow = 1 + 0.08 * wave;
    g.fillStyle(RED, 0.18).fillEllipse(cx, feet, w * grow, w * grow * 0.42);
    g.lineStyle(3, RED, 0.95).strokeEllipse(cx, feet, w * grow, w * grow * 0.42);

    // Seta apontando para baixo, balançando de leve.
    const tipY = target.y + target.body.top - ARROW_GAP + 4 * wave;
    a.fillStyle(0x000000, 0.6).fillTriangle(cx - 9, tipY - 13, cx + 9, tipY - 13, cx, tipY + 1);
    a.fillStyle(RED, 1).fillTriangle(cx - 7, tipY - 12, cx + 7, tipY - 12, cx, tipY - 1);
  }

  /** Mira de quatro cantos em volta do corpo do alvo travado, fechando e abrindo de leve. */
  private drawLock(u: Targetable, wave: number): void {
    const a = this.arrow;
    const { body } = u;
    const pad = 7 + 2 * wave;
    const left = u.x + body.left - pad;
    const right = u.x + body.right + pad;
    const top = u.y + body.top - pad;
    const bottom = u.y + body.bottom + pad;
    const arm = Math.max(7, Math.min(14, (right - left) / 4));
    const corners: [number, number, number, number][] = [
      [left, top, 1, 1],
      [right, top, -1, 1],
      [left, bottom, 1, -1],
      [right, bottom, -1, -1],
    ];
    for (const [width, color, alpha] of [
      [5, 0x000000, 0.55],
      [3, LOCK, 1],
    ] as const) {
      a.lineStyle(width, color, alpha);
      for (const [x, y, sx, sy] of corners) {
        a.beginPath();
        a.moveTo(x + sx * arm, y);
        a.lineTo(x, y);
        a.lineTo(x, y + sy * arm);
        a.strokePath();
      }
    }
  }

  /** Centro, linha dos pés e largura do anel de uma unidade. */
  private footprint(u: Targetable): { cx: number; feet: number; w: number } {
    const { body } = u;
    return {
      cx: u.x + (body.left + body.right) / 2,
      feet: u.y + body.bottom - 2,
      w: body.right - body.left + 14,
    };
  }

  destroy(): void {
    this.ground.destroy();
    this.arrow.destroy();
  }
}
