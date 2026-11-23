import type Phaser from "phaser";

// Marcas que acompanham unidades por um tempo: grilhões e sentença do Carcereiro, a corrente do Elo
// de ferro e a bolha da Guardiã. A cena chama `update` a cada quadro com as posições desenhadas.

type Pos = { x: number; y: number } | undefined;

export const IRON_COLOR = 0x9aa3ad;
export const SENTENCE_COLOR = 0xd23b3b;
export const WATER_COLOR = 0x4fc3f7;

export interface UnitMark {
  /** Uma marca por chave (a nova troca a anterior): "grilhao:<id>", "elo:<Carcereiro>"... */
  readonly key: string;
  expired(now: number): boolean;
  /** `pos(id)`: onde a unidade está sendo desenhada (undefined = não aparece para mim). */
  update(pos: (id: string) => Pos): void;
  destroy(): void;
}

/** Elos de corrente (anéis de ferro) acima da cabeça: quantos grilhões o herói tem. */
export class ShackleMark implements UnitMark {
  readonly key: string;
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, private readonly targetId: string, stacks: number, private readonly until: number) {
    this.key = `grilhao:${targetId}`;
    this.g = scene.add.graphics().setDepth(47).setVisible(false);
    const gap = 11;
    const start = -((stacks - 1) * gap) / 2;
    for (let i = 0; i < stacks; i++) {
      this.g.lineStyle(3, 0x2b2f36, 1).strokeEllipse(start + i * gap, 0, 10, 7);
      this.g.lineStyle(2, IRON_COLOR, 1).strokeEllipse(start + i * gap, 0, 10, 7);
    }
  }

  expired(now: number): boolean {
    return now >= this.until;
  }

  update(pos: (id: string) => Pos): void {
    const at = pos(this.targetId);
    this.g.setVisible(!!at);
    if (at) this.g.setPosition(at.x, at.y - 44);
  }

  destroy(): void {
    this.g.destroy();
  }
}

/** Sentença: sigilo vermelho pulsando acima da cabeça. */
export class SentenceMark implements UnitMark {
  readonly key: string;
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, private readonly targetId: string, private readonly until: number) {
    this.key = `sentenca:${targetId}`;
    this.g = scene.add.graphics().setDepth(47).setVisible(false);
    this.g.fillStyle(SENTENCE_COLOR, 0.85).fillCircle(0, 0, 9);
    this.g.lineStyle(2, 0xffd7d7, 1).strokeCircle(0, 0, 9);
    // Martelo de juiz estilizado: um X branco.
    this.g.lineStyle(2, 0xffffff, 1).lineBetween(-4, -4, 4, 4).lineBetween(4, -4, -4, 4);
    scene.tweens.add({ targets: this.g, scale: 1.25, duration: 300, yoyo: true, repeat: -1 });
  }

  expired(now: number): boolean {
    return now >= this.until;
  }

  update(pos: (id: string) => Pos): void {
    const at = pos(this.targetId);
    this.g.setVisible(!!at);
    if (at) this.g.setPosition(at.x, at.y - 58);
  }

  destroy(): void {
    this.g.scene?.tweens.killTweensOf(this.g);
    this.g.destroy();
  }
}

export const DEATH_MARK_COLOR = 0xb04dff;

/**
 * Marca da morte armada: X roxo pulsando acima do marcado, um anel que se fecha nele até a hora do
 * golpe e uma linha tracejada até o Ninja, para o alvo saber de onde vem.
 */
export class DeathMarkPending implements UnitMark {
  readonly key: string;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly start = performance.now();

  constructor(
    scene: Phaser.Scene,
    private readonly sourceId: string,
    private readonly targetId: string,
    private readonly until: number,
  ) {
    this.key = `marca:${sourceId}`;
    this.g = scene.add.graphics().setDepth(47);
  }

  expired(now: number): boolean {
    return now >= this.until;
  }

  update(pos: (id: string) => Pos): void {
    const target = pos(this.targetId);
    const source = pos(this.sourceId);
    this.g.clear();
    if (!target) return;
    const now = performance.now();
    const t = Math.min(1, (now - this.start) / Math.max(1, this.until - this.start));
    // Linha tracejada do Ninja até o alvo.
    if (source) {
      const len = Math.hypot(target.x - source.x, target.y - source.y);
      const dash = 10;
      const steps = Math.floor(len / (dash * 2));
      this.g.lineStyle(2, DEATH_MARK_COLOR, 0.75);
      for (let i = 0; i < steps; i++) {
        const a = (i * dash * 2) / len;
        const b = (i * dash * 2 + dash) / len;
        this.g.lineBetween(
          source.x + (target.x - source.x) * a,
          source.y + (target.y - source.y) * a,
          source.x + (target.x - source.x) * b,
          source.y + (target.y - source.y) * b,
        );
      }
    }
    // Anel que se fecha no alvo até o golpe.
    this.g.lineStyle(3, DEATH_MARK_COLOR, 0.9).strokeCircle(target.x, target.y, 52 - 30 * t);
    // X acima da cabeça, pulsando.
    const s = 1 + 0.2 * Math.sin(now / 60);
    const x = target.x;
    const y = target.y - 62;
    this.g.lineStyle(6, 0x1a0b26, 1);
    this.g.lineBetween(x - 9 * s, y - 9 * s, x + 9 * s, y + 9 * s).lineBetween(x + 9 * s, y - 9 * s, x - 9 * s, y + 9 * s);
    this.g.lineStyle(3, DEATH_MARK_COLOR, 1);
    this.g.lineBetween(x - 9 * s, y - 9 * s, x + 9 * s, y + 9 * s).lineBetween(x + 9 * s, y - 9 * s, x - 9 * s, y + 9 * s);
  }

  destroy(): void {
    this.g.destroy();
  }
}

/** Bolha da Guardiã: esfera d'água translúcida em volta do aliado. */
export class BubbleMark implements UnitMark {
  readonly key: string;
  private readonly c: Phaser.GameObjects.Arc;

  constructor(scene: Phaser.Scene, private readonly targetId: string, private readonly until: number) {
    this.key = `bolha:${targetId}`;
    this.c = scene.add.circle(0, 0, 26, WATER_COLOR, 0.22).setStrokeStyle(2, 0xd6f3ff, 0.9).setDepth(46).setVisible(false);
    scene.tweens.add({ targets: this.c, scale: 1.08, duration: 420, yoyo: true, repeat: -1 });
  }

  expired(now: number): boolean {
    return now >= this.until;
  }

  update(pos: (id: string) => Pos): void {
    const at = pos(this.targetId);
    this.c.setVisible(!!at);
    if (at) this.c.setPosition(at.x, at.y - 6);
  }

  destroy(): void {
    this.c.scene?.tweens.killTweensOf(this.c);
    this.c.destroy();
  }
}

/** Elo de ferro: corrente entre o Carcereiro e o herói preso (fica tensa, mais clara, perto de esticar). */
export class ChainMark implements UnitMark {
  readonly key: string;
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    private readonly sourceId: string,
    private readonly targetId: string,
    private readonly until: number,
    private readonly breakRange: number,
  ) {
    this.key = `elo:${sourceId}`;
    this.g = scene.add.graphics().setDepth(44);
  }

  expired(now: number): boolean {
    return now >= this.until;
  }

  update(pos: (id: string) => Pos): void {
    const a = pos(this.sourceId);
    const b = pos(this.targetId);
    this.g.clear();
    if (!a || !b) return;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const tension = Math.min(1, len / this.breakRange);
    const color = tension > 0.8 ? 0xffd166 : IRON_COLOR;
    // Folgada, a corrente cai um pouco no meio; esticada, fica reta.
    const sag = (1 - tension) * 24;
    const links = Math.max(2, Math.round(len / 12));
    for (let i = 0; i <= links; i++) {
      const t = i / links;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * sag - 8;
      this.g.fillStyle(0x2b2f36, 1).fillCircle(x, y, 3.5);
      this.g.fillStyle(color, 1).fillCircle(x, y, 2.2);
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}
