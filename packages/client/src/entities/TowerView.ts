import Phaser from "phaser";
import { towerRadius } from "@moba/shared";
import type { Tower } from "@moba/shared/schema";
import { FX, TILES } from "../gfx/assets";
import { PIXEL_SCALE } from "../gfx/terrain";
import { teamColor } from "../theme";
import type { BodyRect, Targetable } from "./hitArea";

const BAR_W = 56;
const BAR_H = 6;
/** Pé da torre em relação ao centro da unidade. */
export const FEET_Y = 16;
/** Altura do sprite da torre (32 px ampliado). */
const SPRITE_H = 32 * PIXEL_SCALE;
/** Abaixo desta fração de HP a torre aparece rachada. */
const DAMAGED_RATIO = 0.5;
/** Corpo desenhado da torre (a arte ocupa uns 22 dos 32 px de largura do quadro). */
const BODY: BodyRect = { left: -22, right: 22, top: FEET_Y - SPRITE_H + 6, bottom: FEET_Y };

/**
 * Quadro inicial (inteira) de cada torre no tileset de torres (12 colunas de 32 px);
 * o quadro seguinte é a versão danificada e o outro, os escombros.
 */
const FRAMES = {
  blue: 12, // torre de pedra
  red: 21, // torre vermelha
  nexus: 33, // cristal
} as const;

/** Quadro inteiro da torre (o seguinte é a danificada; o outro, os escombros). */
export function towerFrame(team: string, tier: string): number {
  return tier === "nexus" ? FRAMES.nexus : team === "red" ? FRAMES.red : FRAMES.blue;
}

/** Visual de torre/nexus: sprite com estados de dano, bandeira do time, barra de HP e escudo. */
export class TowerView implements Targetable {
  readonly container: Phaser.GameObjects.Container;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly ring: Phaser.GameObjects.Ellipse;
  private readonly flag: Phaser.GameObjects.Sprite;
  private readonly shield: Phaser.GameObjects.Arc;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly color: number;
  private readonly radius: number;
  private readonly firstFrame: number;
  private lastKey = "";
  /** Como estava na última sincronização (`undefined` antes da primeira: quem entra com ela caída não vê a queda). */
  private wasDead?: boolean;
  private flashTimer?: Phaser.Time.TimerEvent;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tower: Tower,
  ) {
    this.color = teamColor(tower.team);
    this.radius = towerRadius(tower.tier);
    this.firstFrame = towerFrame(tower.team, tower.tier);

    this.ring = scene.add.ellipse(0, FEET_Y - 4, this.radius * 2 + 16, this.radius + 6, this.color, 0.3);
    this.ring.setStrokeStyle(2, this.color, 0.9);
    this.sprite = scene.add
      .sprite(0, FEET_Y, TILES.towers, this.firstFrame)
      .setOrigin(0.5, 1)
      .setScale(PIXEL_SCALE);
    const flagKey = tower.team === "red" ? FX.flagRed : FX.flagBlue;
    // Bandeira fincada no chão, ao lado da torre.
    this.flag = scene.add.sprite(SPRITE_H / 2 - 6, FEET_Y, flagKey).setOrigin(0, 1).setScale(PIXEL_SCALE * 0.75);
    this.flag.play(flagKey);
    this.shield = scene.add
      .circle(0, FEET_Y - SPRITE_H / 2, SPRITE_H / 2 + 6)
      .setStrokeStyle(2, 0xbfe6ff, 0.9)
      .setFillStyle(0xbfe6ff, 0.12);
    this.hpBar = scene.add.graphics();
    this.container = scene.add.container(tower.x, tower.y, [this.ring, this.sprite, this.flag, this.shield, this.hpBar]);
    this.container.setDepth(10 + (tower.y + FEET_Y) / 10000);
  }

  get x(): number {
    return this.tower.x;
  }

  get y(): number {
    return this.tower.y;
  }

  get body(): BodyRect {
    return BODY;
  }

  /** Meio do corpo da torre (no mundo), onde as explosões da queda acontecem. */
  get center(): { x: number; y: number } {
    return { x: this.tower.x, y: this.tower.y + FEET_Y - SPRITE_H / 2 };
  }

  get depth(): number {
    return this.container.depth;
  }

  /** Atualiza o desenho; devolve `true` se a torre acabou de cair (vista de pé antes nesta tela). */
  sync(tower: Tower, invulnerable: boolean): boolean {
    const fell = this.wasDead === false && tower.dead;
    this.wasDead = tower.dead;
    const ratio = tower.maxHp > 0 ? Phaser.Math.Clamp(tower.hp / tower.maxHp, 0, 1) : 0;
    const key = `${tower.dead}|${invulnerable}|${ratio.toFixed(3)}`;
    if (key === this.lastKey) return fell;
    this.lastKey = key;
    this.shield.setVisible(invulnerable && !tower.dead);
    this.flag.setVisible(!tower.dead);
    this.ring.setVisible(!tower.dead);
    const state = tower.dead ? 2 : ratio < DAMAGED_RATIO ? 1 : 0;
    this.sprite.setFrame(this.firstFrame + state);
    this.hpBar.clear();
    if (tower.dead) return fell;
    const x = -BAR_W / 2;
    const y = FEET_Y - SPRITE_H - 10;
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, BAR_H + 2);
    this.hpBar.fillStyle(this.color).fillRect(x, y, BAR_W * ratio, BAR_H);
    return fell;
  }

  flash(): void {
    this.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.flashTimer?.remove();
    this.flashTimer = this.scene.time.delayedCall(80, () =>
      this.sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY),
    );
  }

  destroy(): void {
    this.flashTimer?.remove();
    this.container.destroy();
  }
}
