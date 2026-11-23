import Phaser from "phaser";
import { isFeared, isPoisoned, isRooted, isSlowed, isStunned, minionRadius } from "@moba/shared";
import type { Minion } from "@moba/shared/schema";
import { minionTexture } from "../gfx/assets";
import { NEUTRAL_COLOR, teamColor } from "../theme";
import { CharacterSprite } from "./CharacterSprite";
import type { BodyRect, Targetable } from "./hitArea";
import { StatusFx } from "./StatusFx";
import { drawUnitBar, HpTrailBar } from "./unitBar";

const BAR_W = 22;
const BAR_H = 3;
/** Minions um pouco menores que os heróis; o super minion, bem maior. */
const MINION_SCALE = 1.5;
const SUPER_SCALE = 2.3;
const SUPER_BAR_W = 34;

/**
 * Visual do minion: gladiador (corpo a corpo e super minion, maior) ou ninja (à distância) na cor
 * do time. Perto de um herói aliado com a Bênção do Ciclope ganha uma aura roxa.
 */
export class MinionView implements Targetable {
  readonly container: Phaser.GameObjects.Container;
  private readonly character: CharacterSprite;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  /** Rastro do dano (pedaço claro que encolhe). */
  private readonly trail: HpTrailBar;
  private readonly status: StatusFx;
  private readonly color: number;
  private readonly barY: number;
  private readonly barW: number;
  private readonly aura: Phaser.GameObjects.Ellipse;
  readonly radius: number;
  private lastBar = "";

  constructor(
    private readonly scene: Phaser.Scene,
    readonly kind: string,
    minion: Minion,
  ) {
    this.color = teamColor(minion.team);
    this.radius = minionRadius(kind);
    const isSuper = kind === "super";
    this.barW = isSuper ? SUPER_BAR_W : BAR_W;
    this.character = new CharacterSprite(scene, {
      texture: minionTexture(kind, minion.team),
      scale: isSuper ? SUPER_SCALE : MINION_SCALE,
      feetY: this.radius - 1,
      ringColor: this.color,
      ringWidth: this.radius * 2,
    });
    this.barY = this.character.top - 5;
    this.hpBar = scene.add.graphics();
    this.trail = new HpTrailBar(scene, -this.barW / 2, this.barY, this.barW, BAR_H);
    this.status = new StatusFx(scene, this.barY - 10, this.radius - 1, this.radius);
    this.aura = scene.add
      .ellipse(0, this.radius - 2, this.radius * 2 + 14, this.radius + 8, NEUTRAL_COLOR, 0.3)
      .setStrokeStyle(2, NEUTRAL_COLOR, 0.85)
      .setVisible(false);
    this.container = scene.add.container(minion.x, minion.y, [this.aura, ...this.status.ground, ...this.character.objects, ...this.status.overlay, this.hpBar, this.trail.gfx]);
    this.sync(minion, 0, false);
  }

  get x(): number {
    return this.container.x;
  }

  get y(): number {
    return this.container.y;
  }

  get body(): BodyRect {
    return this.character.body;
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
    this.container.setDepth(10 + y / 10000);
    this.character.track(x, y);
  }

  attack(toX: number, toY: number): void {
    this.character.attack(this.x, this.y, toX, toY);
  }

  /**
   * HP e efeitos. `time` é MatchState.time; `empowered` = perto de um aliado com a Bênção do Ciclope;
   * `lethal` = um auto-ataque do próprio herói já mata (contorno branco na barra).
   */
  sync(minion: Minion, time: number, empowered: boolean, lethal = false): void {
    if (this.aura.visible !== empowered) this.aura.setVisible(empowered);
    this.status.update({
      stunned: isStunned(minion, time),
      poisoned: isPoisoned(minion, time),
      feared: isFeared(minion, time),
      slowed: isSlowed(minion, time),
      shielded: false,
      rooted: isRooted(minion, time),
    });
    const ratio = minion.maxHp > 0 ? Phaser.Math.Clamp(minion.hp / minion.maxHp, 0, 1) : 0;
    const bar = `${ratio}|${lethal}`;
    if (bar === this.lastBar) return;
    this.lastBar = bar;
    this.hpBar.clear();
    drawUnitBar(this.hpBar, -this.barW / 2, this.barY, this.barW, BAR_H, ratio, this.color, lethal);
    this.trail.set(ratio);
  }

  flash(): void {
    this.character.flash();
  }

  /** Some aos poucos depois de morrer. */
  fadeOut(): void {
    this.scene.tweens.add({ targets: this.container, alpha: 0, scale: 0.6, duration: 250, onComplete: () => this.destroy() });
  }

  destroy(): void {
    this.status.destroy();
    this.character.destroy();
    this.container.destroy();
  }
}
