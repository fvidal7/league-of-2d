import Phaser from "phaser";
import {
  HEROES,
  ITEMS,
  SHOP,
  SKILL_SLOTS,
  SKILL_UNLOCK_LEVEL,
  XP,
  canUseShop,
  isItemId,
  isSlowed,
  isStunned,
  skillBlockedReason,
  skillCooldownMs,
  skillReadyAt,
  xpToNextLevel,
  type HeroType,
  type SkillSlot,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { heroFaceTexture } from "../gfx/assets";
import { teamColor, UI_FONT } from "../theme";
import { skillKey } from "../input/controls";

const WIDTH = 470;
const HEIGHT = 114;
const PORTRAIT = 34; // raio
const BAR_X = 98;
const BAR_W = 200;
const SKILL_SIZE = 44;
const SKILL_GAP = 6;
const SKILL_X = WIDTH - 14 - SKILL_SIZE * 3 - SKILL_GAP * 2;
const SKILL_Y = 30;
const ITEM_W = 44;
const ITEM_H = 16;
const ITEM_Y = 92;

/** Nome curto do item para o espaço do painel. */
function shortName(id: string): string {
  return isItemId(id) ? ITEMS[id].name.split(" ")[0]! : "";
}

interface SkillIcon {
  letter: Phaser.GameObjects.Text;
  info: Phaser.GameObjects.Text;
}

/** Painel do canto inferior esquerdo: retrato, HP, mana, XP, ouro, K/D, itens e Q/W/R com recarga. */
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
  private readonly itemTexts: Phaser.GameObjects.Text[] = [];
  private readonly skills = new Map<SkillSlot, SkillIcon>();
  private lastKey = "";

  constructor(scene: Phaser.Scene) {
    const text = (x: number, y: number, size: number, color = "#ffffff") =>
      scene.add.text(x, y, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color }).setStroke("#000000", 3);

    this.gfx = scene.add.graphics();
    this.portrait = scene.add.circle(50, 52, PORTRAIT, 0x3d8bff).setStrokeStyle(3, 0xffe066);
    // Retrato do pacote (38×38) ampliado dentro do círculo do time.
    this.face = scene.add.image(50, 52, heroFaceTexture("cavaleiro")).setScale(1.5);
    this.level = text(78, 86, 14, "#ffe066").setOrigin(0.5);
    this.name = text(BAR_X, 8, 14);
    this.hpText = text(BAR_X + BAR_W / 2, 31, 12).setOrigin(0.5, 0);
    this.manaText = text(BAR_X + BAR_W / 2, 50, 11).setOrigin(0.5, 0);
    this.stats = text(BAR_X, 72, 13, "#ffd84a");
    const objects: Phaser.GameObjects.GameObject[] = [
      this.gfx,
      this.portrait,
      this.face,
      this.level,
      this.name,
      this.hpText,
      this.manaText,
      this.stats,
    ];
    for (let i = 0; i < SHOP.slots; i++) {
      const t = text(BAR_X + i * (ITEM_W + 6) + ITEM_W / 2, ITEM_Y + ITEM_H / 2, 10, "#e8e0c8").setOrigin(0.5).setStroke("#000000", 2);
      this.itemTexts.push(t);
      objects.push(t);
    }
    SKILL_SLOTS.forEach((slot, i) => {
      const cx = SKILL_X + i * (SKILL_SIZE + SKILL_GAP) + SKILL_SIZE / 2;
      const letter = text(cx, SKILL_Y + SKILL_SIZE / 2 - 7, 20).setOrigin(0.5).setText(skillKey(slot));
      const info = text(cx, SKILL_Y + SKILL_SIZE / 2 + 11, 10, "#ffd84a").setOrigin(0.5);
      this.skills.set(slot, { letter, info });
      objects.push(letter, info);
    });
    this.container = scene.add.container(0, 0, objects);
  }

  /** Largura na tela, já com a escala. */
  get width(): number {
    return WIDTH * this.container.scale;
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
    const skillState = SKILL_SLOTS.map((slot) => {
      const left = Math.max(0, skillReadyAt(me, slot) - time);
      return { slot, left, blocked: skillBlockedReason(me, slot, time) };
    });
    const stunned = isStunned(me, time);
    const slowed = isSlowed(me, time);
    const shield = me.shieldHp > 0 && time < me.shieldUntil ? me.shieldHp : 0;
    const items = [...me.items];
    const shop = canUseShop(me);
    // Redesenha só quando algo visível mudou (o tempo das habilidades muda em passos de 0,1 s).
    const key = [
      me.hp, me.maxHp, shield, Math.floor(me.mana), me.maxMana, me.xp, me.level, me.gold, me.kills, me.deaths, me.dead,
      stunned, slowed, shop, items.join(","), ...skillState.map((s) => `${Math.ceil(s.left / 100)}${s.blocked}`),
    ].join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;

    const g = this.gfx;
    g.clear();
    g.fillStyle(0x0b1020, 0.88).fillRoundedRect(0, 0, WIDTH, HEIGHT, 8);
    g.lineStyle(2, 0x3a4a6a).strokeRoundedRect(0, 0, WIDTH, HEIGHT, 8);

    this.portrait.setFillStyle(teamColor(me.team)).setAlpha(me.dead ? 0.4 : 1);
    this.face.setTexture(heroFaceTexture(me.heroType)).setAlpha(me.dead ? 0.4 : 1);
    // Selo do nível no canto do retrato.
    g.fillStyle(0x000000, 0.9).fillCircle(78, 86, 12);
    g.lineStyle(2, 0xffe066).strokeCircle(78, 86, 12);
    this.level.setText(String(me.level));

    this.name.setText(`${me.name} · ${stats?.displayName ?? me.heroType}`);
    const bar = (y: number, h: number, ratio: number, color: number, from = 0) => {
      const r = Phaser.Math.Clamp(ratio, 0, 1 - from);
      g.fillStyle(color).fillRect(BAR_X + BAR_W * from, y, BAR_W * r, h);
    };
    g.fillStyle(0x000000, 0.85).fillRect(BAR_X, 30, BAR_W, 16).fillRect(BAR_X, 49, BAR_W, 13).fillRect(BAR_X, 65, BAR_W, 4);
    const hpRatio = me.maxHp ? me.hp / me.maxHp : 0;
    bar(30, 16, hpRatio, 0x3fbf4f);
    if (shield > 0 && me.maxHp) bar(30, 16, shield / me.maxHp, 0xe8f8ff, Math.min(1, hpRatio));
    bar(49, 13, me.maxMana ? me.mana / me.maxMana : 0, 0x4f7fff);
    const maxed = me.level >= XP.maxLevel;
    bar(65, 4, maxed ? 1 : me.xp / xpToNextLevel(me.level), 0xc9a2ff);
    this.hpText.setText(`${Math.ceil(me.hp)} / ${me.maxHp}${shield > 0 ? ` (+${Math.ceil(shield)})` : ""}`);
    this.manaText.setText(`${Math.floor(me.mana)} / ${me.maxMana}`);
    const status = stunned ? "    ATORDOADO" : slowed ? "    lento" : maxed ? "    nível máx." : "";
    this.stats.setText(`Ouro ${me.gold}    K ${me.kills} / D ${me.deaths}${status}`);

    // Espaços de item: contorno dourado quando dá para comprar (na base ou morto).
    for (let i = 0; i < SHOP.slots; i++) {
      const x = BAR_X + i * (ITEM_W + 6);
      g.fillStyle(items[i] ? 0x3a3020 : 0x141c30, 1).fillRect(x, ITEM_Y, ITEM_W, ITEM_H);
      g.lineStyle(1, shop ? 0xffd84a : 0x3a4a6a).strokeRect(x, ITEM_Y, ITEM_W, ITEM_H);
      const item = items[i];
      this.itemTexts[i]!.setText(item ? shortName(item) : i === 0 && items.length === 0 ? "B" : "");
    }

    // Habilidades: escurecem de cima para baixo durante a recarga; avermelhadas sem mana; cadeado antes do nível.
    for (const [i, s] of skillState.entries()) {
      const icon = this.skills.get(s.slot)!;
      const x = SKILL_X + i * (SKILL_SIZE + SKILL_GAP);
      const y = SKILL_Y;
      const locked = s.blocked === "locked";
      g.fillStyle(locked ? 0x1a1f2c : s.blocked === "mana" ? 0x5a2430 : 0x2d3c63).fillRect(x, y, SKILL_SIZE, SKILL_SIZE);
      const total = skillCooldownMs(me, s.slot);
      if (!locked && s.left > 0 && total > 0) {
        g.fillStyle(0x000000, 0.65).fillRect(x, y, SKILL_SIZE, SKILL_SIZE * Math.min(1, s.left / total));
      }
      g.lineStyle(2, s.blocked ? 0x666666 : 0xffe066).strokeRect(x, y, SKILL_SIZE, SKILL_SIZE);
      icon.letter.setAlpha(locked ? 0.35 : 1);
      const cost = stats?.skills[s.slot].manaCost ?? 0;
      icon.info.setText(locked ? `nv ${SKILL_UNLOCK_LEVEL[s.slot]}` : s.left > 0 ? (s.left / 1000).toFixed(1) : `${cost}`);
    }
  }
}
