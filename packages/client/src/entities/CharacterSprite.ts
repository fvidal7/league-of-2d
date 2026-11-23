import Phaser from "phaser";
import {
  ATTACK_ANIM_MS,
  attackAnimKey,
  attackFrame,
  characterSheet,
  FX,
  idleFrame,
  walkAnimKey,
  type Direction,
} from "../gfx/assets";
import type { BodyRect } from "./hitArea";

/** Depois de quanto tempo sem se mexer o personagem volta para o quadro parado. */
const IDLE_AFTER_MS = 120;
/** Quanto tempo a pose de ataque fica na tela. */
const ATTACK_POSE_MS = 220;
/** Movimento mínimo (px) entre quadros para trocar a direção (evita tremer). */
const TURN_THRESHOLD = 0.5;

export interface CharacterOptions {
  texture: string;
  /** Ampliação de um quadro de 16 px (folhas de quadro maior são reduzidas para caber no mesmo tamanho). */
  scale: number;
  /** Onde ficam os pés em relação ao centro da unidade. */
  feetY: number;
  /** Cor do anel no chão (time). */
  ringColor: number;
  /** Cor do contorno do anel (destaque do próprio herói). */
  ringStroke?: number;
  ringWidth: number;
  /** Folha sem a linha de pose de ataque (monstros): o ataque vira um bote para a frente. */
  lunge?: boolean;
}

function directionTo(dx: number, dy: number): Direction {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "down" : "up";
}

/**
 * Visual animado de personagem (herói ou minion): anel do time e sombra no chão,
 * sprite andando nas 4 direções, pose de ataque e piscada branca ao levar dano.
 * Os objetos ficam dentro do container da view; a posição vem de `track`.
 */
export class CharacterSprite {
  readonly objects: Phaser.GameObjects.GameObject[];
  private readonly sprite: Phaser.GameObjects.Sprite;
  private facing: Direction = "down";
  private lastX?: number;
  private lastY?: number;
  private lastMovedAt = -Infinity;
  private attackUntil = -Infinity;
  private flashTimer?: Phaser.Time.TimerEvent;
  /** Ampliação do quadro da folha (a de 16 px usa `scale`; uma de 32 px, metade, e o boneco fica do mesmo tamanho). */
  private readonly pixel: number;
  /** Altura do quadro desenhado no mundo. */
  private readonly frameH: number;
  /** Altura do desenho no mundo (o quadro sem a folga de cima). */
  private readonly drawnH: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly opts: CharacterOptions,
  ) {
    const sheet = characterSheet(opts.texture);
    this.frameH = 16 * opts.scale * sheet.size;
    this.pixel = this.frameH / sheet.frame;
    this.drawnH = this.frameH - (sheet.headroom ?? 0) * this.pixel;
    const ringW = opts.ringWidth;
    const ring = scene.add.ellipse(0, opts.feetY, ringW, ringW * 0.42, opts.ringColor, 0.35);
    ring.setStrokeStyle(2, opts.ringStroke ?? opts.ringColor, 0.95);
    const shadow = scene.add.image(0, opts.feetY, FX.shadow).setScale(opts.scale).setAlpha(0.6);
    this.sprite = scene.add.sprite(0, opts.feetY + opts.scale, opts.texture, idleFrame(opts.texture, "down"));
    this.sprite.setOrigin(0.5, 1).setScale(this.pixel);
    this.objects = [ring, shadow, this.sprite];
  }

  /** Topo do sprite em relação ao centro da unidade (para posicionar nome e barras). */
  get top(): number {
    return this.opts.feetY + this.opts.scale - this.drawnH;
  }

  /**
   * Corpo desenhado em relação ao centro da unidade (área de clique e marcador de alvo).
   * O boneco ocupa uns 12 dos 16 px de largura do quadro.
   */
  get body(): BodyRect {
    const { scale, feetY } = this.opts;
    const half = (this.drawnH * 6) / 16;
    return { left: -half, right: half, top: this.top + scale, bottom: feetY + scale };
  }

  /** Para onde está virado (a casca da Troca de pele copia do dono). */
  get direction(): Direction {
    return this.facing;
  }

  set direction(dir: Direction) {
    this.facing = dir;
    this.refresh(this.scene.time.now);
  }

  /** Chamado a cada quadro com a posição desenhada: decide direção e animação. */
  track(x: number, y: number): void {
    const now = this.scene.time.now;
    if (this.lastX !== undefined && this.lastY !== undefined) {
      const dx = x - this.lastX;
      const dy = y - this.lastY;
      if (Math.hypot(dx, dy) > TURN_THRESHOLD) {
        this.lastMovedAt = now;
        if (now >= this.attackUntil) this.facing = directionTo(dx, dy);
      }
    }
    this.lastX = x;
    this.lastY = y;
    this.refresh(now);
  }

  /** Vira para o alvo e mostra a pose de ataque por um instante. */
  attack(fromX: number, fromY: number, toX: number, toY: number): void {
    if (toX !== fromX || toY !== fromY) this.facing = directionTo(toX - fromX, toY - fromY);
    if (this.opts.lunge) {
      const len = Math.hypot(toX - fromX, toY - fromY) || 1;
      const baseY = this.opts.feetY + this.opts.scale;
      this.scene.tweens.add({
        targets: this.sprite,
        x: ((toX - fromX) / len) * 8,
        y: baseY + ((toY - fromY) / len) * 6,
        duration: 90,
        yoyo: true,
        ease: "Quad.easeOut",
        onComplete: () => this.sprite.setPosition(0, baseY),
      });
      this.refresh(this.scene.time.now);
      return;
    }
    const animated = attackAnimKey(this.opts.texture, this.facing);
    this.attackUntil = this.scene.time.now + (animated ? ATTACK_ANIM_MS : ATTACK_POSE_MS);
    // Golpe seguido recomeça a animação do primeiro quadro.
    if (animated) this.sprite.anims.play(animated, false);
    this.refresh(this.scene.time.now);
  }

  private refresh(now: number): void {
    const s = this.sprite;
    const texture = this.opts.texture;
    if (now < this.attackUntil) {
      const animated = attackAnimKey(texture, this.facing);
      if (animated) {
        // Virou no meio do golpe: continua na pose da direção nova.
        if (s.anims.currentAnim?.key !== animated) s.anims.play(animated, false);
        return;
      }
      s.anims.stop();
      s.setFrame(attackFrame(texture, this.facing));
      return;
    }
    if (now - this.lastMovedAt < IDLE_AFTER_MS) {
      s.anims.play(walkAnimKey(texture, this.facing), true);
      return;
    }
    s.anims.stop();
    s.setFrame(idleFrame(texture, this.facing));
  }

  /**
   * Cópia solta do boneco como está agora, com o centro da unidade em (x, y). A morte usa: a cópia pisca
   * e some enquanto a view já está escondida.
   */
  ghost(x: number, y: number, depth: number): Phaser.GameObjects.Sprite {
    return this.scene.add
      .sprite(x, y + this.opts.feetY + this.opts.scale, this.opts.texture, this.sprite.frame.name)
      .setOrigin(0.5, 1)
      .setScale(this.pixel)
      .setDepth(depth);
  }

  /** Pisca em branco ao levar dano. */
  flash(): void {
    this.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.flashTimer?.remove();
    this.flashTimer = this.scene.time.delayedCall(80, () => this.clearFlash());
  }

  private clearFlash(): void {
    this.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }

  destroy(): void {
    this.flashTimer?.remove();
  }
}
