import Phaser from "phaser";
import { HERO_RADIUS } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { teamColor, UI_FONT } from "../theme";

const BAR_W = 44;
const BAR_H = 5;
const MANA_H = 3;

/** Letra no centro do círculo, até termos sprites. */
const HERO_LETTER: Record<string, string> = { cavaleiro: "C", maga: "M", arqueiro: "A" };

/** Visual provisório do herói: círculo do time, nome e barra de HP acima da cabeça. */
export class HeroView {
  readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Arc;
  private readonly letter: Phaser.GameObjects.Text;
  private readonly targetRing: Phaser.GameObjects.Arc;
  private readonly label: Phaser.GameObjects.Text;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly baseColor: number;
  private lastHpRatio = -1;
  private flashTimer?: Phaser.Time.TimerEvent;

  constructor(
    private readonly scene: Phaser.Scene,
    hero: Hero,
    private readonly isLocal: boolean,
  ) {
    this.baseColor = teamColor(hero.team);
    this.targetRing = scene.add.circle(0, 0, HERO_RADIUS + 6).setStrokeStyle(2, 0xff3030).setVisible(false);
    this.body = scene.add.circle(0, 0, HERO_RADIUS, this.baseColor);
    this.body.setStrokeStyle(isLocal ? 3 : 2, isLocal ? 0xffe066 : 0x111111);
    this.letter = scene.add
      .text(0, 0, HERO_LETTER[hero.heroType] ?? "?", { fontFamily: UI_FONT, fontSize: "14px", color: "#ffffff" })
      .setOrigin(0.5)
      .setStroke("#000000", 3);
    this.label = scene.add
      .text(0, -HERO_RADIUS - 18, hero.name, { fontFamily: UI_FONT, fontSize: "12px", color: "#ffffff" })
      .setOrigin(0.5, 1)
      .setStroke("#000000", 3);
    this.hpBar = scene.add.graphics();
    this.container = scene.add.container(hero.x, hero.y, [
      this.targetRing,
      this.body,
      this.letter,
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
    const y = -HERO_RADIUS - 14;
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
    this.body.setFillStyle(0xffffff);
    this.flashTimer?.remove();
    this.flashTimer = this.scene.time.delayedCall(80, () => this.body.setFillStyle(this.baseColor));
  }

  destroy(): void {
    this.flashTimer?.remove();
    this.container.destroy();
  }
}
