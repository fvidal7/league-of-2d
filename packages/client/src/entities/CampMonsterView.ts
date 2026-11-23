import Phaser from "phaser";
import { monsterRadius } from "@moba/shared";
import type { Monster } from "@moba/shared/schema";
import { campMonsterTexture } from "../gfx/assets";
import { NEUTRAL_COLOR, UI_FONT } from "../theme";
import { CharacterSprite } from "./CharacterSprite";
import type { BodyRect, Targetable } from "./hitArea";
import { drawUnitBar, HpTrailBar } from "./unitBar";

/** Ampliação do sprite de 16 px de cada monstro (o urso é o grandão do acampamento). */
const SCALE: Record<string, number> = { cogumelo: 1.8, fera: 2, urso: 2.6, slime: 2.6, slimeMini: 1.6 };
const BAR_H = 3;
/** Caixinha do nível, à esquerda da barra (como nos heróis). */
const LEVEL_W = 9;

/**
 * Monstro de acampamento da jungle: anda nas 4 direções (folha de 4×4 quadros, sem pose de
 * ataque: dá um bote para a frente), anel neutro no chão e barra de HP. Morto, some até voltar.
 */
export class CampMonsterView implements Targetable {
  readonly container: Phaser.GameObjects.Container;
  private readonly character: CharacterSprite;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  /** Rastro do dano (pedaço claro que encolhe). */
  private readonly trail: HpTrailBar;
  private readonly levelText: Phaser.GameObjects.Text;
  private readonly barY: number;
  private readonly barW: number;
  private lastKey = "";
  private dead = true;

  constructor(
    private readonly scene: Phaser.Scene,
    monster: Monster,
  ) {
    const radius = monsterRadius(monster.kind);
    this.character = new CharacterSprite(scene, {
      texture: campMonsterTexture(monster.kind),
      scale: SCALE[monster.kind] ?? 2,
      feetY: radius - 1,
      ringColor: NEUTRAL_COLOR,
      ringWidth: radius * 2,
      lunge: true,
    });
    this.barY = this.character.top - 5;
    this.barW = Math.round(radius * 1.8);
    this.hpBar = scene.add.graphics();
    this.trail = new HpTrailBar(scene, -this.barW / 2, this.barY, this.barW, BAR_H);
    this.levelText = scene.add
      .text(-this.barW / 2 - 2 - LEVEL_W / 2, this.barY + BAR_H / 2, "", { fontFamily: UI_FONT, fontSize: "8px", color: "#e9c8ff" })
      .setOrigin(0.5, 0.5)
      .setStroke("#000000", 2);
    this.container = scene.add.container(monster.x, monster.y, [...this.character.objects, this.hpBar, this.trail.gfx, this.levelText]);
    this.container.setVisible(false);
    this.sync(monster);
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
   * HP e vida/morte. Devolve true quando acabou de nascer (para a cena zerar a interpolação).
   * `lethal`: um auto-ataque do próprio herói já mata (contorno branco na barra).
   */
  sync(monster: Monster, lethal = false): boolean {
    const born = this.dead && !monster.dead;
    this.dead = monster.dead;
    const ratio = monster.maxHp > 0 ? Phaser.Math.Clamp(monster.hp / monster.maxHp, 0, 1) : 0;
    const key = `${monster.dead}|${ratio.toFixed(3)}|${monster.level}|${lethal}`;
    if (key === this.lastKey) return born;
    this.lastKey = key;
    if (monster.dead) {
      if (this.container.visible) {
        this.scene.tweens.add({
          targets: this.container,
          alpha: 0,
          duration: 250,
          onComplete: () => this.container.setVisible(false).setAlpha(1),
        });
      }
      return born;
    }
    if (born) {
      this.scene.tweens.killTweensOf(this.container);
      this.container.setPosition(monster.x, monster.y).setAlpha(1).setVisible(true);
    }
    const x = -this.barW / 2;
    const y = this.barY;
    this.hpBar.clear();
    drawUnitBar(this.hpBar, x, y, this.barW, BAR_H, ratio, NEUTRAL_COLOR, lethal);
    this.trail.set(ratio);
    // Nível do acampamento: sobe a cada vez que ele volta.
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 2 - LEVEL_W, y - 3, LEVEL_W, BAR_H + 6);
    const level = String(Math.max(1, monster.level));
    if (this.levelText.text !== level) this.levelText.setText(level);
    return born;
  }

  flash(): void {
    this.character.flash();
  }

  destroy(): void {
    this.character.destroy();
    this.container.destroy();
  }
}
