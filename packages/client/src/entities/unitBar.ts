import Phaser from "phaser";
import { TrailState } from "./hpTrail";

/** Contorno da barra quando um auto-ataque do próprio herói já mata (aviso de último golpe). */
const LETHAL_COLOR = 0xffffff;
/** Rastro do dano: claro, mas diferente do branco do escudo. */
const TRAIL_COLOR = 0xffd27a;

/**
 * Barrinha de HP de minion e de monstro de acampamento: fundo escuro e a parte cheia na cor. Com
 * `lethal` (um golpe do próprio herói mata), ganha um contorno branco por fora, como no LoL.
 */
export function drawUnitBar(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  ratio: number,
  color: number,
  lethal: boolean,
): void {
  if (lethal) {
    g.fillStyle(0x000000, 0.9).fillRect(x - 3, y - 3, width + 6, height + 6);
    g.fillStyle(LETHAL_COLOR, 1).fillRect(x - 2, y - 2, width + 4, height + 4);
    g.fillStyle(0x000000, 0.9).fillRect(x - 1, y - 1, width + 2, height + 2);
  } else {
    g.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, width + 2, height + 2);
  }
  g.fillStyle(color).fillRect(x, y, width * ratio, height);
}

/**
 * Rastro do dano por cima de uma barra: o trecho entre a parte cheia e onde ela estava, que encolhe
 * em ~0,4 s (`TrailState`). Tem o próprio Graphics (pôr no container logo depois da barra) e se
 * redesenha a cada quadro só enquanto encolhe. O HP chega a 20 Hz; a animação, não.
 */
export class HpTrailBar {
  readonly gfx: Phaser.GameObjects.Graphics;
  private readonly state = new TrailState();
  private ratio = 0;
  private running = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly x: number,
    private readonly y: number,
    private readonly width: number,
    private readonly height: number,
  ) {
    this.gfx = scene.add.graphics();
    // Destruído junto com o container (ou com a cena): para de animar.
    this.gfx.once(Phaser.GameObjects.Events.DESTROY, () => this.stop());
  }

  /** Nova fração cheia da barra (0 a 1). */
  set(ratio: number): void {
    this.ratio = ratio;
    const now = performance.now();
    this.state.set(ratio, now);
    if (this.state.active(now) && !this.running) {
      this.running = true;
      this.scene.events.on(Phaser.Scenes.Events.UPDATE, this.draw, this);
    }
    this.draw();
  }

  private draw(): void {
    const now = performance.now();
    const end = this.state.value(now);
    this.gfx.clear();
    if (end > this.ratio) {
      this.gfx.fillStyle(TRAIL_COLOR, 0.9).fillRect(this.x + this.width * this.ratio, this.y, this.width * (end - this.ratio), this.height);
    }
    if (!this.state.active(now)) this.stop();
  }

  private stop(): void {
    if (!this.running) return;
    this.running = false;
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.draw, this);
  }
}
