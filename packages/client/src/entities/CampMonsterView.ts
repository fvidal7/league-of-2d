import Phaser from "phaser";
import { monsterRadius } from "@moba/shared";
import type { Monster } from "@moba/shared/schema";
import { campMonsterTexture } from "../gfx/assets";
import { NEUTRAL_COLOR } from "../theme";
import { CharacterSprite } from "./CharacterSprite";
import type { BodyRect, Targetable } from "./hitArea";

/** Ampliação do sprite de 16 px de cada monstro (o urso é o grandão do acampamento). */
const SCALE: Record<string, number> = { cogumelo: 1.8, fera: 2, urso: 2.6 };
const BAR_H = 3;

/**
 * Monstro de acampamento da jungle: anda nas 4 direções (folha de 4×4 quadros, sem pose de
 * ataque: dá um bote para a frente), anel neutro no chão e barra de HP. Morto, some até voltar.
 */
export class CampMonsterView implements Targetable {
  readonly container: Phaser.GameObjects.Container;
  private readonly character: CharacterSprite;
  private readonly hpBar: Phaser.GameObjects.Graphics;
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
    this.container = scene.add.container(monster.x, monster.y, [...this.character.objects, this.hpBar]);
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

  /** HP e vida/morte. Devolve true quando acabou de nascer (para a cena zerar a interpolação). */
  sync(monster: Monster): boolean {
    const born = this.dead && !monster.dead;
    this.dead = monster.dead;
    const ratio = monster.maxHp > 0 ? Phaser.Math.Clamp(monster.hp / monster.maxHp, 0, 1) : 0;
    const key = `${monster.dead}|${ratio.toFixed(3)}`;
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
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, this.barW + 2, BAR_H + 2);
    this.hpBar.fillStyle(NEUTRAL_COLOR).fillRect(x, y, this.barW * ratio, BAR_H);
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
