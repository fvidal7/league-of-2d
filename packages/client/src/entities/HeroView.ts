import Phaser from "phaser";
import type { Hero } from "@moba/shared/schema";
import { teamColor, UI_FONT } from "../theme";

const RADIUS = 14;
const BAR_W = 44;
const BAR_H = 5;

/** Visual provisório do herói: círculo do time, nome e barra de HP acima da cabeça. */
export class HeroView {
  readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Arc;
  private readonly label: Phaser.GameObjects.Text;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private lastHpRatio = -1;

  constructor(scene: Phaser.Scene, hero: Hero, isLocal: boolean) {
    this.body = scene.add.circle(0, 0, RADIUS, teamColor(hero.team));
    this.body.setStrokeStyle(isLocal ? 3 : 2, isLocal ? 0xffe066 : 0x111111);
    this.label = scene.add
      .text(0, -RADIUS - 18, hero.name, { fontFamily: UI_FONT, fontSize: "12px", color: "#ffffff" })
      .setOrigin(0.5, 1)
      .setStroke("#000000", 3);
    this.hpBar = scene.add.graphics();
    this.container = scene.add.container(hero.x, hero.y, [this.body, this.hpBar, this.label]);
    this.container.setDepth(10);
    this.syncStats(hero);
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
    // Quem está mais abaixo na tela fica na frente.
    this.container.setDepth(10 + y / 10000);
  }

  /** Atualiza nome e HP (a posição vem da interpolação). */
  syncStats(hero: Hero): void {
    if (this.label.text !== hero.name) this.label.setText(hero.name);
    const ratio = hero.maxHp > 0 ? Phaser.Math.Clamp(hero.hp / hero.maxHp, 0, 1) : 0;
    if (ratio === this.lastHpRatio) return;
    this.lastHpRatio = ratio;
    const x = -BAR_W / 2;
    const y = -RADIUS - 14;
    this.hpBar.clear();
    this.hpBar.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, BAR_H + 2);
    this.hpBar.fillStyle(teamColor(hero.team)).fillRect(x, y, BAR_W * ratio, BAR_H);
  }

  destroy(): void {
    this.container.destroy();
  }
}
