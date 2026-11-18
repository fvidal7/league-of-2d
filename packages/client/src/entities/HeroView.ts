import Phaser from "phaser";
import { HERO_RADIUS } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { heroTexture } from "../gfx/assets";
import { PIXEL_SCALE } from "../gfx/terrain";
import { teamColor, UI_FONT } from "../theme";
import { CharacterSprite } from "./CharacterSprite";

const BAR_W = 44;
const BAR_H = 5;
const MANA_H = 3;
/** Pés do herói um pouco abaixo do centro do círculo de colisão. */
const FEET_Y = 10;

/** Visual do herói: sprite animado, anel do time no chão, nome e barra de HP acima da cabeça. */
export class HeroView {
  readonly container: Phaser.GameObjects.Container;
  private readonly character: CharacterSprite;
  private readonly targetRing: Phaser.GameObjects.Ellipse;
  private readonly label: Phaser.GameObjects.Text;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly baseColor: number;
  private readonly barY: number;
  private lastHpRatio = -1;

  constructor(
    scene: Phaser.Scene,
    hero: Hero,
    private readonly isLocal: boolean,
  ) {
    this.baseColor = teamColor(hero.team);
    this.character = new CharacterSprite(scene, {
      texture: heroTexture(hero.heroType),
      scale: PIXEL_SCALE,
      feetY: FEET_Y,
      ringColor: this.baseColor,
      ringStroke: isLocal ? 0xffe066 : undefined,
      ringWidth: HERO_RADIUS * 2 + 4,
    });
    this.targetRing = scene.add
      .ellipse(0, FEET_Y, HERO_RADIUS * 2 + 14, (HERO_RADIUS * 2 + 14) * 0.5)
      .setStrokeStyle(2, 0xff3030)
      .setVisible(false);
    this.barY = this.character.top - 8;
    this.label = scene.add
      .text(0, this.barY - 3, hero.name, { fontFamily: UI_FONT, fontSize: "12px", color: "#ffffff" })
      .setOrigin(0.5, 1)
      .setStroke("#000000", 3);
    this.hpBar = scene.add.graphics();
    this.container = scene.add.container(hero.x, hero.y, [
      this.targetRing,
      ...this.character.objects,
      this.hpBar,
      this.label,
    ]);
    this.container.setDepth(10);
    this.syncStats(hero);
  }

  get x(): number {
    return this.container.x;
  }

  get y(): number {
    return this.container.y;
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
    // Quem está mais abaixo na tela fica na frente.
    this.container.setDepth(10 + y / 10000);
    this.character.track(x, y);
  }

  /** Pose de ataque virada para o ponto (posição desenhada do alvo). */
  attack(toX: number, toY: number): void {
    this.character.attack(this.x, this.y, toX, toY);
  }

  /** Atualiza nome, HP, mana (só do próprio herói) e se está vivo (a posição vem da interpolação). */
  syncStats(hero: Hero): void {
    this.container.setVisible(!hero.dead);
    // Jogador com a conexão caída: herói apagado até ele voltar.
    this.container.setAlpha(hero.connected ? 1 : 0.45);
    const label = hero.connected ? hero.name : `${hero.name} (caiu)`;
    if (this.label.text !== label) this.label.setText(label);
    const hp = hero.maxHp > 0 ? Phaser.Math.Clamp(hero.hp / hero.maxHp, 0, 1) : 0;
    const mana = hero.maxMana > 0 ? Phaser.Math.Clamp(hero.mana / hero.maxMana, 0, 1) : 0;
    const key = this.isLocal ? hp * 1000 + mana : hp;
    if (key === this.lastHpRatio) return;
    this.lastHpRatio = key;
    const x = -BAR_W / 2;
    const y = this.barY;
    const g = this.hpBar;
    g.clear();
    const height = this.isLocal ? BAR_H + MANA_H + 1 : BAR_H;
    g.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, height + 2);
    g.fillStyle(this.baseColor).fillRect(x, y, BAR_W * hp, BAR_H);
    if (this.isLocal) g.fillStyle(0x6fa8ff).fillRect(x, y + BAR_H + 1, BAR_W * mana, MANA_H);
  }

  setTargeted(targeted: boolean): void {
    this.targetRing.setVisible(targeted);
  }

  /** Pisca em branco ao levar dano. */
  flash(): void {
    this.character.flash();
  }

  destroy(): void {
    this.character.destroy();
    this.container.destroy();
  }
}
