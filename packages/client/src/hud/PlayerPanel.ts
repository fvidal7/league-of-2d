import Phaser from "phaser";
import { HEROES, Q_NAME, XP, qBlockedReason, type HeroType } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { heroFaceTexture } from "../gfx/assets";
import { teamColor, UI_FONT } from "../theme";

const WIDTH = 420;
const HEIGHT = 100;
const PORTRAIT = 34; // raio
const BAR_W = 200;
const Q_SIZE = 56;


/** Painel do canto inferior esquerdo: retrato, HP, mana, XP, ouro, K/D e a Q com recarga. */
export class PlayerPanel {
  readonly container: Phaser.GameObjects.Container;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly portrait: Phaser.GameObjects.Arc;
  private readonly face: Phaser.GameObjects.Image;
  private readonly level: Phaser.GameObjects.Text;
  private readonly name: Phaser.GameObjects.Text;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly manaText: Phaser.GameObjects.Text;
  private readonly stats: Phaser.GameObjects.Text;
  private readonly qGfx: Phaser.GameObjects.Graphics;
  private readonly qTimer: Phaser.GameObjects.Text;
  private readonly qName: Phaser.GameObjects.Text;
  private lastKey = "";

  constructor(scene: Phaser.Scene) {
    const text = (x: number, y: number, size: number, color = "#ffffff") =>
      scene.add.text(x, y, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color }).setStroke("#000000", 3);

    this.gfx = scene.add.graphics();
    this.portrait = scene.add.circle(50, HEIGHT / 2, PORTRAIT, 0x3d8bff).setStrokeStyle(3, 0xffe066);
    // Retrato do pacote (38×38) ampliado dentro do círculo do time.
    this.face = scene.add.image(50, HEIGHT / 2, heroFaceTexture("cavaleiro")).setScale(1.5);
    this.level = text(78, HEIGHT - 20, 14, "#ffe066").setOrigin(0.5);
    this.name = text(98, 8, 14);
    this.hpText = text(98 + BAR_W / 2, 31, 12).setOrigin(0.5, 0);
    this.manaText = text(98 + BAR_W / 2, 50, 11).setOrigin(0.5, 0);
    this.stats = text(98, 72, 13, "#ffd84a");
    const qx = WIDTH - Q_SIZE / 2 - 14;
    this.qGfx = scene.add.graphics();
    const qLetter = text(qx, HEIGHT / 2 - 8, 24).setOrigin(0.5);
    qLetter.setText("Q");
    this.qTimer = text(qx, HEIGHT / 2 + 12, 12, "#ffd84a").setOrigin(0.5);
    this.qName = text(qx, 4, 11, "#c9d4e8").setOrigin(0.5, 0);

    this.container = scene.add.container(0, 0, [
      this.gfx,
      this.portrait,
      this.face,
      this.level,
      this.name,
      this.hpText,
      this.manaText,
      this.stats,
      this.qGfx,
      qLetter,
      this.qTimer,
      this.qName,
    ]);
  }

  /** Altura na tela, já com a escala. */
  get height(): number {
    return HEIGHT * this.container.scale;
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
  }

  /** Encolhe o painel para caber em telas estreitas (celular deitado), sem ficar menor que `min`. */
  fitWidth(available: number, min = 0.6): void {
    this.container.setScale(Phaser.Math.Clamp(available / WIDTH, min, 1));
  }

  update(me: Hero, time: number): void {
    const stats = HEROES[me.heroType as HeroType];
    const qLeft = Math.max(0, me.qReadyAt - time);
    const blocked = qBlockedReason(me, time);
    // Redesenha só quando algo visível mudou (o tempo da Q muda em passos de 0,1 s).
    const key = [me.hp, me.maxHp, Math.floor(me.mana), me.maxMana, me.xp, me.level, me.gold, me.kills, me.deaths, me.dead, Math.ceil(qLeft / 100), blocked].join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;

    const g = this.gfx;
    g.clear();
    g.fillStyle(0x0b1020, 0.88).fillRoundedRect(0, 0, WIDTH, HEIGHT, 8);
    g.lineStyle(2, 0x3a4a6a).strokeRoundedRect(0, 0, WIDTH, HEIGHT, 8);

    this.portrait.setFillStyle(teamColor(me.team)).setAlpha(me.dead ? 0.4 : 1);
    this.face.setTexture(heroFaceTexture(me.heroType)).setAlpha(me.dead ? 0.4 : 1);
    // Selo do nível no canto do retrato.
    g.fillStyle(0x000000, 0.9).fillCircle(78, HEIGHT - 20, 12);
    g.lineStyle(2, 0xffe066).strokeCircle(78, HEIGHT - 20, 12);
    this.level.setText(String(me.level));

    this.name.setText(`${me.name} · ${stats?.displayName ?? me.heroType}`);
    const bar = (y: number, h: number, ratio: number, color: number) => {
      g.fillStyle(0x000000, 0.85).fillRect(98, y, BAR_W, h);
      g.fillStyle(color).fillRect(98, y, BAR_W * Phaser.Math.Clamp(ratio, 0, 1), h);
    };
    bar(30, 16, me.maxHp ? me.hp / me.maxHp : 0, 0x3fbf4f);
    bar(49, 13, me.maxMana ? me.mana / me.maxMana : 0, 0x4f7fff);
    const maxed = me.level >= XP.maxLevel;
    bar(65, 4, maxed ? 1 : me.xp / XP.perLevel, 0xc9a2ff);
    this.hpText.setText(`${Math.ceil(me.hp)} / ${me.maxHp}`);
    this.manaText.setText(`${Math.floor(me.mana)} / ${me.maxMana}`);
    this.stats.setText(`Ouro ${me.gold}    K ${me.kills} / D ${me.deaths}${maxed ? "    nível máx." : ""}`);

    // Ícone da Q: escurece de cima para baixo durante a recarga; avermelhado sem mana.
    const q = stats?.q;
    const qx = WIDTH - Q_SIZE - 14;
    const qy = HEIGHT / 2 - Q_SIZE / 2 + 6;
    const qg = this.qGfx;
    qg.clear();
    qg.fillStyle(blocked === "mana" ? 0x5a2430 : 0x2d3c63).fillRect(qx, qy, Q_SIZE, Q_SIZE);
    if (q && qLeft > 0) {
      qg.fillStyle(0x000000, 0.65).fillRect(qx, qy, Q_SIZE, Q_SIZE * Math.min(1, qLeft / (q.cooldownSeconds * 1000)));
    }
    qg.lineStyle(2, blocked ? 0x666666 : 0xffe066).strokeRect(qx, qy, Q_SIZE, Q_SIZE);
    this.qTimer.setText(qLeft > 0 ? (qLeft / 1000).toFixed(1) : q ? `${q.manaCost} mana` : "");
    this.qName.setText(Q_NAME[me.heroType as HeroType] ?? "");
  }
}
