import Phaser from "phaser";
import { HEROES, qBlockedReason, type HeroType } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { sfx } from "../audio/sfx";
import { TOUCH_EVENTS } from "../input/touch";
import { UI_FONT } from "../theme";

const Q_RADIUS = 46;
const BUTTON_RADIUS = 25;
/** Distância dos botões pequenos até o centro da Q (eles ficam num arco em volta dela). */
const RING = 102;
/** Margem da Q até o canto inferior direito. */
const CORNER = 78;
/** Largura ocupada pelo bloco de botões, para o resto do HUD saber quanto espaço sobra. */
export const TOUCH_CONTROLS_WIDTH = CORNER + RING + BUTTON_RADIUS + 8;

interface Button {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
}

/**
 * Botões de toque no canto inferior direito: Q grande (toque liga a mira, o próximo toque no mapa
 * lança) e, em arco em volta dela, parar, voltar a câmera para o herói, placar, som e tela cheia.
 * Só aparecem no modo toque.
 */
export class TouchControls {
  /** Placar aberto pelo botão (no teclado é o Tab segurado). */
  boardOpen = false;

  private readonly root: Phaser.GameObjects.Container;
  private readonly qGfx: Phaser.GameObjects.Graphics;
  private readonly qLetter: Phaser.GameObjects.Text;
  private readonly qTimer: Phaser.GameObjects.Text;
  private readonly hero: Button;
  private readonly board: Button;
  private readonly sound: Button;
  private aiming = false;
  private lastKey = "";

  constructor(private readonly scene: Phaser.Scene) {
    const text = (size: number, color = "#ffffff") =>
      scene.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: "center" }).setStroke("#000000", 3).setOrigin(0.5);

    // Q: um círculo grande, com área de toque um pouco maior que o desenho.
    this.qGfx = scene.add.graphics();
    this.qLetter = text(30).setText("Q").setY(-8);
    this.qTimer = text(12, "#ffd84a").setY(20);
    const qHit = scene.add.zone(0, 0, Q_RADIUS * 2 + 12, Q_RADIUS * 2 + 12).setInteractive();
    qHit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => scene.game.events.emit(TOUCH_EVENTS.q));
    const q = scene.add.container(0, 0, [this.qGfx, this.qLetter, this.qTimer, qHit]);

    const stop = this.button("Parar", 180, () => scene.game.events.emit(TOUCH_EVENTS.stop));
    this.hero = this.button("Herói", 210, () => scene.game.events.emit(TOUCH_EVENTS.center));
    this.board = this.button("Placar", 240, () => {
      this.boardOpen = !this.boardOpen;
      sfx.play("click");
    });
    this.sound = this.button("Som", 270, () => sfx.toggleMute());
    const buttons = [stop, this.hero, this.board, this.sound];
    // Tela cheia some com a barra do navegador; o iPhone não deixa, então o botão nem aparece.
    if (scene.scale.fullscreen.available) {
      buttons.push(this.button("Tela\ncheia", 150, () => {
        if (scene.scale.isFullscreen) scene.scale.stopFullscreen();
        else scene.scale.startFullscreen();
      }));
    }

    this.root = scene.add.container(0, 0, [q, ...buttons.map((b) => b.container)]);

    const onAiming = (on: boolean) => {
      this.aiming = on;
      this.lastKey = "";
    };
    scene.game.events.on(TOUCH_EVENTS.aiming, onAiming);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.game.events.off(TOUCH_EVENTS.aiming, onAiming));
  }

  get visible(): boolean {
    return this.root.visible;
  }

  setVisible(visible: boolean): void {
    this.root.setVisible(visible);
    if (!visible) this.boardOpen = false;
  }

  /** Posiciona o bloco no canto inferior direito da tela. */
  layout(width: number, height: number): void {
    this.root.setPosition(width - CORNER, height - CORNER);
  }

  update(me: Hero, time: number, following: boolean): void {
    if (!this.root.visible) return;
    this.highlight(this.hero, !following);
    this.highlight(this.board, this.boardOpen);
    this.sound.label.setText(sfx.muted ? "Mudo" : "Som");

    const q = HEROES[me.heroType as HeroType]?.q;
    const qLeft = Math.max(0, me.qReadyAt - time);
    const blocked = qBlockedReason(me, time);
    const key = [Math.ceil(qLeft / 100), blocked, this.aiming, me.heroType].join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;

    const g = this.qGfx;
    g.clear();
    g.fillStyle(blocked === "mana" ? 0x5a2430 : this.aiming ? 0x6b5a1f : 0x2d3c63, 0.92).fillCircle(0, 0, Q_RADIUS);
    // Recarga: uma fatia escura que diminui no sentido horário.
    if (q && qLeft > 0) {
      const ratio = Math.min(1, qLeft / (q.cooldownSeconds * 1000));
      const start = -Math.PI / 2;
      g.fillStyle(0x000000, 0.6).slice(0, 0, Q_RADIUS, start, start + ratio * Math.PI * 2, false).fillPath();
    }
    g.lineStyle(this.aiming ? 4 : 3, blocked ? 0x666666 : 0xffe066).strokeCircle(0, 0, Q_RADIUS);
    this.qLetter.setAlpha(blocked ? 0.6 : 1);
    this.qTimer.setText(qLeft > 0 ? (qLeft / 1000).toFixed(1) : this.aiming ? "mirando" : q ? `${q.manaCost} mana` : "");
  }

  /** Botão redondo pequeno no arco em volta da Q, no ângulo dado (graus; 180 = esquerda, 270 = cima). */
  private button(label: string, angle: number, onPress: () => void): Button {
    const scene = this.scene;
    const rad = Phaser.Math.DegToRad(angle);
    const bg = scene.add.circle(0, 0, BUTTON_RADIUS, 0x2d3c63, 0.9).setStrokeStyle(2, 0x3a4a6a);
    bg.setInteractive(new Phaser.Geom.Circle(BUTTON_RADIUS, BUTTON_RADIUS, BUTTON_RADIUS + 4), Phaser.Geom.Circle.Contains);
    bg.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onPress);
    const text = scene.add
      .text(0, 0, label, { fontFamily: UI_FONT, fontSize: "11px", color: "#ffffff", align: "center" })
      .setStroke("#000000", 3)
      .setOrigin(0.5);
    const container = scene.add.container(Math.cos(rad) * RING, Math.sin(rad) * RING, [bg, text]);
    return { container, bg, label: text };
  }

  private highlight(button: Button, on: boolean): void {
    button.bg.setStrokeStyle(2, on ? 0xffe066 : 0x3a4a6a);
  }
}
