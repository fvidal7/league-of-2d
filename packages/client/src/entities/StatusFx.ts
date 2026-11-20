import Phaser from "phaser";

export interface StatusFlags {
  stunned: boolean;
  slowed: boolean;
  shielded: boolean;
  rooted: boolean;
  poisoned: boolean;
  feared: boolean;
}

/** Cor do veneno (igual à dos efeitos do Envenenador). */
const POISON = 0x7bd64a;

/**
 * Marcas de efeito de status em volta de uma unidade: estrelas girando acima da cabeça
 * (atordoado), gelo no chão (lento), raízes nos pés (preso), bolha azul-clara (escudo),
 * bolhas verdes subindo (envenenado) e "!" roxo pulando (com medo).
 * Os objetos vão no container da view: `ground` embaixo do boneco e `overlay` por cima.
 */
export class StatusFx {
  readonly ground: Phaser.GameObjects.GameObject[];
  readonly overlay: Phaser.GameObjects.GameObject[];
  private readonly stars: Phaser.GameObjects.Container;
  private readonly ice: Phaser.GameObjects.Ellipse;
  private readonly roots: Phaser.GameObjects.Graphics;
  private readonly bubble: Phaser.GameObjects.Arc;
  private readonly poison: Phaser.GameObjects.Container;
  private readonly fear: Phaser.GameObjects.Text;
  private readonly spin: Phaser.Tweens.Tween;
  private readonly loops: Phaser.Tweens.Tween[] = [];
  private last = "";

  /** `headY`: altura das estrelas; `feetY`: chão; `radius`: tamanho do corpo. */
  constructor(scene: Phaser.Scene, headY: number, feetY: number, radius: number) {
    const g = scene.add.graphics();
    g.fillStyle(0xffe066, 1).lineStyle(1, 0x000000, 0.8);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const cx = Math.cos(a) * 10;
      const cy = Math.sin(a) * 4;
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k < 10; k++) {
        const r = k % 2 === 0 ? 4 : 1.8;
        const t = (k / 10) * Math.PI * 2 - Math.PI / 2;
        pts.push(new Phaser.Math.Vector2(cx + Math.cos(t) * r, cy + Math.sin(t) * r));
      }
      g.fillPoints(pts, true).strokePoints(pts, true);
    }
    this.stars = scene.add.container(0, headY, [g]).setVisible(false);
    // Gira devagar: as estrelas dão a volta na cabeça.
    this.spin = scene.tweens.add({ targets: g, angle: 360, duration: 900, repeat: -1 });

    this.ice = scene.add.ellipse(0, feetY, radius * 2.6, radius * 1.1, 0x9fdcff, 0.45).setStrokeStyle(2, 0xd8f3ff, 0.9).setVisible(false);
    this.bubble = scene.add.circle(0, 0, radius + 10, 0x8fe3ff, 0.15).setStrokeStyle(2, 0xbff0ff, 0.9).setVisible(false);

    // Raízes: anel de cipó no chão com galhos subindo em volta dos pés.
    const rw = radius * 1.4;
    const rh = radius * 0.6;
    this.roots = scene.add.graphics({ x: 0, y: feetY }).setVisible(false);
    this.roots.fillStyle(0x4f8a2b, 0.35).fillEllipse(0, 0, rw * 2, rh * 2);
    this.roots.lineStyle(3, 0x6b4a22, 1).strokeEllipse(0, 0, rw * 2, rh * 2);
    this.roots.lineStyle(3, 0x5fa83a, 1);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const bx = Math.cos(a) * rw;
      const by = Math.sin(a) * rh;
      this.roots.lineBetween(bx, by, bx * 0.8, by - 12);
      this.roots.lineBetween(bx * 0.8, by - 12, bx * 0.95, by - 18);
    }
    // Veneno: três bolhas verdes subindo do corpo, em ciclo.
    const bubbles: Phaser.GameObjects.Arc[] = [];
    for (let i = 0; i < 3; i++) {
      const b = scene.add.circle((i - 1) * radius * 0.6, 0, 2.5 + (i % 2), POISON, 0.9).setStrokeStyle(1, 0xe8ffd0, 0.9);
      bubbles.push(b);
      this.loops.push(
        scene.tweens.add({ targets: b, y: -radius * 1.6, alpha: 0, duration: 700, delay: i * 230, repeat: -1 }),
      );
    }
    this.poison = scene.add.container(0, feetY - 4, bubbles).setVisible(false);
    // Medo: "!" roxo pulando acima da cabeça.
    this.fear = scene.add
      .text(0, headY, "!", { fontFamily: "monospace", fontSize: "20px", fontStyle: "bold", color: "#c86bff" })
      .setOrigin(0.5, 0.5)
      .setStroke("#000000", 3)
      .setVisible(false);
    this.loops.push(scene.tweens.add({ targets: this.fear, y: headY - 5, duration: 160, yoyo: true, repeat: -1 }));
    this.ground = [this.ice, this.roots];
    this.overlay = [this.bubble, this.poison, this.stars, this.fear];
  }

  update(flags: StatusFlags): void {
    const key = `${flags.stunned}|${flags.slowed}|${flags.shielded}|${flags.rooted}|${flags.poisoned}|${flags.feared}`;
    if (key === this.last) return;
    this.last = key;
    this.stars.setVisible(flags.stunned);
    this.poison.setVisible(flags.poisoned);
    this.fear.setVisible(flags.feared);
    this.ice.setVisible(flags.slowed);
    this.bubble.setVisible(flags.shielded);
    this.roots.setVisible(flags.rooted);
  }

  /** Chamar antes de destruir o container (para a animação das estrelas). */
  destroy(): void {
    this.spin.stop();
    this.loops.forEach((t) => t.stop());
  }
}
