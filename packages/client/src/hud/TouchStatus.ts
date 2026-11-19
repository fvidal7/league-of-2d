import Phaser from "phaser";
import { ITEMS, SHOP, XP, canUseShop, isItemId, isSlowed, isStunned, xpToNextLevel } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { heroFaceTexture } from "../gfx/assets";
import { TOUCH_EVENTS } from "../input/touch";
import { teamColor, UI_FONT } from "../theme";

export const TOUCH_STATUS_WIDTH = 186;
export const TOUCH_STATUS_HEIGHT = 56;
const PORTRAIT = 22; // raio
const BAR_X = 52;
const BAR_W = TOUCH_STATUS_WIDTH - BAR_X - 8;
const ITEM_W = 46;
const ITEM_H = 20;
const ITEM_GAP = 4;
export const TOUCH_ITEMS_WIDTH = SHOP.slots * ITEM_W + (SHOP.slots - 1) * ITEM_GAP;
export const TOUCH_ITEMS_HEIGHT = ITEM_H;

/** Nome curto do item para o espaço. */
function shortName(id: string): string {
  return isItemId(id) ? ITEMS[id].name.split(" ")[0]! : "";
}

/**
 * HUD do toque, no lugar do painel grande: um quadro compacto (retrato, nível, HP com escudo,
 * mana, XP, ouro e K/D) perto do minimapa e uma fileira com os 4 itens embaixo, no meio, entre o
 * joystick e os botões. Tocar nos itens abre a loja. As habilidades ficam nos próprios botões.
 */
export class TouchStatus {
  private readonly status: Phaser.GameObjects.Container;
  private readonly items: Phaser.GameObjects.Container;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly itemGfx: Phaser.GameObjects.Graphics;
  private readonly portrait: Phaser.GameObjects.Arc;
  private readonly face: Phaser.GameObjects.Image;
  private readonly level: Phaser.GameObjects.Text;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly stats: Phaser.GameObjects.Text;
  private readonly itemTexts: Phaser.GameObjects.Text[] = [];
  private lastKey = "";

  constructor(scene: Phaser.Scene) {
    const text = (x: number, y: number, size: number, color = "#ffffff") =>
      scene.add.text(x, y, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color }).setStroke("#000000", 3);

    this.gfx = scene.add.graphics();
    this.portrait = scene.add.circle(PORTRAIT + 4, TOUCH_STATUS_HEIGHT / 2, PORTRAIT, 0x3d8bff).setStrokeStyle(2, 0xffe066);
    this.face = scene.add.image(PORTRAIT + 4, TOUCH_STATUS_HEIGHT / 2, heroFaceTexture("cavaleiro"));
    this.level = text(PORTRAIT * 2, TOUCH_STATUS_HEIGHT - 9, 11, "#ffe066").setOrigin(0.5);
    this.hpText = text(BAR_X + BAR_W / 2, 7, 10).setOrigin(0.5, 0);
    this.stats = text(BAR_X, 37, 11, "#ffd84a");
    this.status = scene.add.container(0, 0, [this.gfx, this.portrait, this.face, this.level, this.hpText, this.stats]);

    this.itemGfx = scene.add.graphics();
    const itemObjects: Phaser.GameObjects.GameObject[] = [this.itemGfx];
    for (let i = 0; i < SHOP.slots; i++) {
      const t = text(i * (ITEM_W + ITEM_GAP) + ITEM_W / 2, ITEM_H / 2, 10, "#e8e0c8").setOrigin(0.5).setStroke("#000000", 2);
      this.itemTexts.push(t);
      itemObjects.push(t);
    }
    const hit = scene.add
      .zone(TOUCH_ITEMS_WIDTH / 2, ITEM_H / 2, TOUCH_ITEMS_WIDTH + 8, ITEM_H + 16)
      .setInteractive()
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => scene.game.events.emit(TOUCH_EVENTS.shop));
    itemObjects.push(hit);
    this.items = scene.add.container(0, 0, itemObjects);
  }

  setVisible(visible: boolean): void {
    this.status.setVisible(visible);
    this.items.setVisible(visible);
  }

  /** Quadro no canto (x, y = canto de cima à esquerda) e itens centralizados em `itemsCenterX`. */
  layout(x: number, y: number, itemsCenterX: number, itemsBottom: number): void {
    this.status.setPosition(x, y);
    this.items.setPosition(Math.round(itemsCenterX - TOUCH_ITEMS_WIDTH / 2), itemsBottom - ITEM_H);
  }

  update(me: Hero, time: number): void {
    if (!this.status.visible) return;
    const stunned = isStunned(me, time);
    const slowed = isSlowed(me, time);
    const shield = me.shieldHp > 0 && time < me.shieldUntil ? me.shieldHp : 0;
    const items = [...me.items];
    const shop = canUseShop(me);
    const key = [
      me.hp, me.maxHp, shield, Math.floor(me.mana), me.maxMana, me.xp, me.level, me.gold, me.kills, me.deaths, me.dead,
      stunned, slowed, shop, items.join(","), me.team, me.heroType,
    ].join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;

    const g = this.gfx;
    g.clear();
    g.fillStyle(0x0b1020, 0.82).fillRoundedRect(0, 0, TOUCH_STATUS_WIDTH, TOUCH_STATUS_HEIGHT, 8);
    g.lineStyle(2, 0x3a4a6a).strokeRoundedRect(0, 0, TOUCH_STATUS_WIDTH, TOUCH_STATUS_HEIGHT, 8);

    this.portrait.setFillStyle(teamColor(me.team)).setAlpha(me.dead ? 0.4 : 1);
    this.face.setTexture(heroFaceTexture(me.heroType)).setAlpha(me.dead ? 0.4 : 1);
    g.fillStyle(0x000000, 0.9).fillCircle(PORTRAIT * 2, TOUCH_STATUS_HEIGHT - 9, 9);
    g.lineStyle(2, 0xffe066).strokeCircle(PORTRAIT * 2, TOUCH_STATUS_HEIGHT - 9, 9);
    this.level.setText(String(me.level));

    const bar = (y: number, h: number, ratio: number, color: number, from = 0) => {
      const r = Phaser.Math.Clamp(ratio, 0, 1 - from);
      g.fillStyle(color).fillRect(BAR_X + BAR_W * from, y, BAR_W * r, h);
    };
    g.fillStyle(0x000000, 0.85).fillRect(BAR_X, 6, BAR_W, 14).fillRect(BAR_X, 23, BAR_W, 7).fillRect(BAR_X, 32, BAR_W, 3);
    const hpRatio = me.maxHp ? me.hp / me.maxHp : 0;
    bar(6, 14, hpRatio, 0x3fbf4f);
    if (shield > 0 && me.maxHp) bar(6, 14, shield / me.maxHp, 0xe8f8ff, Math.min(1, hpRatio));
    bar(23, 7, me.maxMana ? me.mana / me.maxMana : 0, 0x4f7fff);
    const maxed = me.level >= XP.maxLevel;
    bar(32, 3, maxed ? 1 : me.xp / xpToNextLevel(me.level), 0xc9a2ff);
    this.hpText.setText(`${Math.ceil(me.hp)}/${me.maxHp}${shield > 0 ? ` +${Math.ceil(shield)}` : ""}`);
    const status = stunned ? " ATORD." : slowed ? " lento" : "";
    this.stats.setText(`$${me.gold}  ${me.kills}/${me.deaths}${status}`);

    // Espaços de item: contorno dourado quando dá para comprar (na base ou morto).
    const ig = this.itemGfx;
    ig.clear();
    for (let i = 0; i < SHOP.slots; i++) {
      const x = i * (ITEM_W + ITEM_GAP);
      ig.fillStyle(items[i] ? 0x3a3020 : 0x141c30, 0.9).fillRect(x, 0, ITEM_W, ITEM_H);
      ig.lineStyle(1, shop ? 0xffd84a : 0x3a4a6a).strokeRect(x, 0, ITEM_W, ITEM_H);
      const item = items[i];
      this.itemTexts[i]!.setText(item ? shortName(item) : i === 0 && items.length === 0 ? "Loja" : "");
    }
  }
}
