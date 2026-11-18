import Phaser from "phaser";
import {
  HEROES,
  SKILL_UNLOCK_LEVEL,
  skillBlockedReason,
  skillCooldownMs,
  skillReadyAt,
  type HeroType,
  type SkillSlot,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { sfx } from "../audio/sfx";
import { TOUCH_EVENTS } from "../input/touch";
import { UI_FONT } from "../theme";
import { skillKey } from "../input/controls";

const Q_RADIUS = 46;
/** W e R: um pouco menores, à esquerda e acima da Q. */
const SKILL_RADIUS = 34;
const SKILL_RING = 100;
const BUTTON_RADIUS = 25;
/** Distância dos botões pequenos até o centro da Q (num arco por fora das habilidades). */
const RING = 165;
/** Margem da Q até o canto inferior direito. */
const CORNER = 78;
/** Largura ocupada pelo bloco de botões, para o resto do HUD saber quanto espaço sobra. */
export const TOUCH_CONTROLS_WIDTH = CORNER + RING + BUTTON_RADIUS + 8;

interface Button {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
}

interface SkillButton {
  slot: SkillSlot;
  radius: number;
  gfx: Phaser.GameObjects.Graphics;
  letter: Phaser.GameObjects.Text;
  timer: Phaser.GameObjects.Text;
  container: Phaser.GameObjects.Container;
  lastKey: string;
}

/**
 * Botões de toque no canto inferior direito: Q grande, W e R ao lado (toque liga a mira, o próximo
 * toque no mapa lança; as que não miram saem na hora) e, num arco por fora, parar, voltar a câmera
 * para o herói, placar, loja, som e tela cheia. Só aparecem no modo toque.
 */
export class TouchControls {
  /** Placar aberto pelo botão (no teclado é o Tab segurado). */
  boardOpen = false;

  private readonly root: Phaser.GameObjects.Container;
  private readonly skills: SkillButton[];
  private readonly hero: Button;
  private readonly board: Button;
  private readonly shop: Button;
  private readonly sound: Button;
  private aiming: SkillSlot | null = null;
  private shopOpen = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.skills = [
      this.skillButton("Q", Q_RADIUS, 0, 0),
      this.skillButton("W", SKILL_RADIUS, -SKILL_RING, 0),
      this.skillButton("R", SKILL_RADIUS, 0, -SKILL_RING),
    ];

    const stop = this.button("Parar", 165, () => scene.game.events.emit(TOUCH_EVENTS.stop));
    this.hero = this.button("Herói", 189, () => scene.game.events.emit(TOUCH_EVENTS.center));
    this.board = this.button("Placar", 213, () => {
      this.boardOpen = !this.boardOpen;
      sfx.play("click");
    });
    this.shop = this.button("Loja", 237, () => scene.game.events.emit(TOUCH_EVENTS.shop));
    this.sound = this.button("Som", 261, () => sfx.toggleMute());
    const buttons = [stop, this.hero, this.board, this.shop, this.sound];
    // Tela cheia some com a barra do navegador; o iPhone não deixa, então o botão nem aparece.
    if (scene.scale.fullscreen.available) {
      buttons.push(this.button("Tela\ncheia", 285, () => {
        if (scene.scale.isFullscreen) scene.scale.stopFullscreen();
        else scene.scale.startFullscreen();
      }));
    }

    this.root = scene.add.container(0, 0, [...this.skills.map((s) => s.container), ...buttons.map((b) => b.container)]);

    const onAiming = (slot: SkillSlot | null) => {
      this.aiming = slot;
      for (const s of this.skills) s.lastKey = "";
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

  /** Loja aberta (para acender o botão). */
  setShopOpen(open: boolean): void {
    this.shopOpen = open;
  }

  /** Posiciona o bloco no canto inferior direito da tela. */
  layout(width: number, height: number): void {
    this.root.setPosition(width - CORNER, height - CORNER);
  }

  update(me: Hero, time: number, following: boolean): void {
    if (!this.root.visible) return;
    this.highlight(this.hero, !following);
    this.highlight(this.board, this.boardOpen);
    this.highlight(this.shop, this.shopOpen);
    this.sound.label.setText(sfx.muted ? "Mudo" : "Som");
    for (const s of this.skills) this.drawSkill(s, me, time);
  }

  private drawSkill(s: SkillButton, me: Hero, time: number): void {
    const sk = HEROES[me.heroType as HeroType]?.skills[s.slot];
    const left = Math.max(0, skillReadyAt(me, s.slot) - time);
    const blocked = skillBlockedReason(me, s.slot, time);
    const aiming = this.aiming === s.slot;
    const key = [Math.ceil(left / 100), blocked, aiming, me.heroType].join("|");
    if (key === s.lastKey) return;
    s.lastKey = key;

    const locked = blocked === "locked";
    const g = s.gfx;
    const r = s.radius;
    g.clear();
    g.fillStyle(locked ? 0x1a1f2c : blocked === "mana" ? 0x5a2430 : aiming ? 0x6b5a1f : 0x2d3c63, 0.92).fillCircle(0, 0, r);
    // Recarga: uma fatia escura que diminui no sentido horário.
    const total = skillCooldownMs(me, s.slot);
    if (!locked && left > 0 && total > 0) {
      const ratio = Math.min(1, left / total);
      const start = -Math.PI / 2;
      g.fillStyle(0x000000, 0.6).slice(0, 0, r, start, start + ratio * Math.PI * 2, false).fillPath();
    }
    g.lineStyle(aiming ? 4 : 3, blocked ? 0x666666 : 0xffe066).strokeCircle(0, 0, r);
    s.letter.setAlpha(blocked ? 0.5 : 1);
    s.timer.setText(
      locked
        ? `nv ${SKILL_UNLOCK_LEVEL[s.slot]}`
        : left > 0
          ? (left / 1000).toFixed(1)
          : aiming
            ? "mirando"
            : sk
              ? `${sk.manaCost}`
              : "",
    );
  }

  private skillButton(slot: SkillSlot, radius: number, x: number, y: number): SkillButton {
    const scene = this.scene;
    const big = radius >= Q_RADIUS;
    const text = (size: number, color = "#ffffff") =>
      scene.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: "center" }).setStroke("#000000", 3).setOrigin(0.5);
    const gfx = scene.add.graphics();
    const letter = text(big ? 30 : 22).setText(skillKey(slot)).setY(big ? -8 : -6);
    const timer = text(big ? 12 : 10, "#ffd84a").setY(big ? 20 : 15);
    // Área de toque um pouco maior que o desenho.
    const hit = scene.add.zone(0, 0, radius * 2 + 12, radius * 2 + 12).setInteractive();
    hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => scene.game.events.emit(TOUCH_EVENTS.skill, slot));
    const container = scene.add.container(x, y, [gfx, letter, timer, hit]);
    return { slot, radius, gfx, letter, timer, container, lastKey: "" };
  }

  /** Botão redondo pequeno no arco por fora das habilidades, no ângulo dado (graus; 180 = esquerda, 270 = cima). */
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
