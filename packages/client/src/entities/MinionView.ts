import Phaser from "phaser";
import { minionRadius } from "@moba/shared";
import type { Minion } from "@moba/shared/schema";
import { minionTexture } from "../gfx/assets";
import { teamColor } from "../theme";
import { CharacterSprite } from "./CharacterSprite";
import type { BodyRect, Targetable } from "./hitArea";

const BAR_W = 22;
const BAR_H = 3;
/** Minions um pouco menores que os heróis. */
const MINION_SCALE = 1.5;

/** Visual do minion: gladiador (corpo a corpo) ou ninja (à distância) na cor do time. */
export class MinionView implements Targetable {
  readonly container: Phaser.GameObjects.Container;
  private readonly character: CharacterSprite;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly color: number;
  private readonly barY: number;
  readonly radius: number;
  private lastRatio = -1;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly kind: string,
    minion: Minion,
  ) {
    this.color = teamColor(minion.team);
    this.radius = minionRadius(kind);
    this.character = new CharacterSprite(scene, {
      texture: minionTexture(kind, minion.team),
      scale: MINION_SCALE,
      feetY: this.radius - 1,
      ringColor: this.color,
      ringWidth: this.radius * 2,
    });
    this.barY = this.character.top - 5;
    this.hpBar = scene.add.graphics();
    this.container = scene.add.container(minion.x, minion.y, [...this.character.objects, this.hpBar]);
    this.sync(minion);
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

  sync(minion: Minion): void {
    const ratio = minion.maxHp > 0 ? Phaser.Math.Clamp(minion.hp / minion.maxHp, 0, 1) : 0;
    if (ratio === this.lastRatio) return;
    this.lastRatio = ratio;
    const x = -BAR_W / 2;
    const y = this.barY;
    this.hpBar.clear();
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, BAR_H + 2);
    this.hpBar.fillStyle(this.color).fillRect(x, y, BAR_W * ratio, BAR_H);
  }

  flash(): void {
    this.character.flash();
  }

  /** Some aos poucos depois de morrer. */
  fadeOut(): void {
    this.scene.tweens.add({ targets: this.container, alpha: 0, scale: 0.6, duration: 250, onComplete: () => this.destroy() });
  }

  destroy(): void {
    this.character.destroy();
    this.container.destroy();
  }
}
