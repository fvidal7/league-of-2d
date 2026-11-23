import Phaser from "phaser";
import { MONSTER } from "@moba/shared";
import type { Monster } from "@moba/shared/schema";
import { FX, MONSTER_KEYS } from "../gfx/assets";
import { PIXEL_SCALE } from "../gfx/terrain";
import { clock } from "../hud/names";
import { NEUTRAL_COLOR, UI_FONT } from "../theme";
import type { BodyRect, Targetable } from "./hitArea";
import { HpTrailBar } from "./unitBar";

const BAR_W = 70;
const BAR_H = 6;
/** Pés do Ciclope abaixo do centro da unidade. */
const FEET_Y = 26;
/** Quadro de 50 px do pacote, ampliado. */
const SPRITE_H = 50 * PIXEL_SCALE;
/** Corpo desenhado (a arte não ocupa o quadro todo). */
const BODY: BodyRect = { left: -36, right: 36, top: FEET_Y - SPRITE_H + 20, bottom: FEET_Y };

/**
 * Visual do monstro épico: sprite animado parado no covil, sombra, nome e barra de HP.
 * Morto, some e deixa no lugar o tempo até voltar.
 */
export class MonsterView implements Targetable {
  readonly container: Phaser.GameObjects.Container;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  /** Rastro do dano (pedaço claro que encolhe). */
  private readonly trail: HpTrailBar;
  private readonly label: Phaser.GameObjects.Text;
  private readonly timer: Phaser.GameObjects.Text;
  private readonly alive: Phaser.GameObjects.GameObject[];
  private lastKey = "";
  private flashTimer?: Phaser.Time.TimerEvent;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly monster: Monster,
  ) {
    const ring = scene.add.ellipse(0, FEET_Y - 4, MONSTER.radius * 2 + 30, MONSTER.radius + 12, NEUTRAL_COLOR, 0.2);
    ring.setStrokeStyle(2, NEUTRAL_COLOR, 0.8);
    const shadow = scene.add.image(0, FEET_Y - 2, FX.shadow).setScale(PIXEL_SCALE * 2.2, PIXEL_SCALE * 1.4).setAlpha(0.5);
    this.sprite = scene.add.sprite(0, FEET_Y, MONSTER_KEYS.ciclopeIdle, 0).setOrigin(0.5, 1).setScale(PIXEL_SCALE);
    this.sprite.play(MONSTER_KEYS.ciclopeIdle);
    this.hpBar = scene.add.graphics();
    this.trail = new HpTrailBar(scene, -BAR_W / 2, BODY.top - 10, BAR_W, BAR_H);
    this.label = scene.add
      .text(0, BODY.top - 14, MONSTER.name, { fontFamily: UI_FONT, fontSize: "13px", color: "#e9c8ff" })
      .setOrigin(0.5, 1)
      .setStroke("#000000", 3);
    this.timer = scene.add
      .text(0, 0, "", { fontFamily: UI_FONT, fontSize: "13px", color: "#e9c8ff", align: "center" })
      .setOrigin(0.5, 0.5)
      .setStroke("#000000", 3);
    this.alive = [ring, shadow, this.sprite, this.hpBar, this.trail.gfx, this.label];
    this.container = scene.add.container(monster.x, monster.y, [...this.alive, this.timer]);
    this.container.setDepth(10 + (monster.y + FEET_Y) / 10000);
  }

  get x(): number {
    return this.monster.x;
  }

  get y(): number {
    return this.monster.y;
  }

  get body(): BodyRect {
    return BODY;
  }

  /** `time` é MatchState.time (para o tempo até voltar). */
  sync(monster: Monster, time: number): void {
    const ratio = monster.maxHp > 0 ? Phaser.Math.Clamp(monster.hp / monster.maxHp, 0, 1) : 0;
    const left = monster.dead ? Math.max(0, monster.respawnAt - time) : 0;
    const key = `${monster.dead}|${ratio.toFixed(3)}|${Math.ceil(left / 1000)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    for (const obj of this.alive) (obj as unknown as Phaser.GameObjects.Components.Visible).setVisible(!monster.dead);
    this.timer.setVisible(monster.dead);
    if (monster.dead) {
      // Antes da primeira aparição o respawnAt é o horário dela (MONSTER.firstSpawnSeconds); depois
      // de morto é a hora da morte + MONSTER.respawnSeconds, sempre maior.
      const first = monster.respawnAt <= MONSTER.firstSpawnSeconds * 1000;
      this.timer.setText(`${MONSTER.name}\n${first ? "desperta" : "volta"} em ${clock(left + 999)}`);
      return;
    }
    const x = -BAR_W / 2;
    const y = BODY.top - 10;
    this.hpBar.clear();
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, BAR_H + 2);
    this.hpBar.fillStyle(NEUTRAL_COLOR).fillRect(x, y, BAR_W * ratio, BAR_H);
    this.trail.set(ratio);
  }

  /** Golpe no alvo: um pulo rápido para a frente. */
  attack(toX: number, toY: number): void {
    const dx = Math.sign(toX - this.x) * 8;
    const dy = Math.sign(toY - this.y) * 4;
    this.sprite.setFlipX(toX < this.x);
    this.scene.tweens.add({ targets: this.sprite, x: dx, y: FEET_Y + dy, duration: 90, yoyo: true, ease: "Quad.easeOut" });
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
