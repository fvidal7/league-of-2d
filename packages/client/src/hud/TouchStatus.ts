import Phaser from "phaser";
import { SHOP, XP, canUseShop, isItemId, isSlowed, isStunned, xpToNextLevel, type GameMap } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { heroFaceTexture, itemTexture, UI } from "../gfx/assets";
import { TOUCH_EVENTS } from "../input/touch";
import { teamColor, UI_FONT } from "../theme";
import { RuneBadge } from "./RuneBadge";
import { cellSlot, WOOD, woodPanel } from "./uiKit";

export const TOUCH_STATUS_WIDTH = 200;
export const TOUCH_STATUS_HEIGHT = 64;
/** Retrato: célula com o rosto 38×38 sem ampliar. */
const FACE_CELL = 44;
const FACE_X = 9;
const FACE_Y = 10;
const BAR_X = 60;
const BAR_W = TOUCH_STATUS_WIDTH - BAR_X - 12;
const ITEM_CELL = 30;
const ITEM_GAP = 4;
export const TOUCH_ITEMS_WIDTH = SHOP.slots * ITEM_CELL + (SHOP.slots - 1) * ITEM_GAP;
export const TOUCH_ITEMS_HEIGHT = ITEM_CELL;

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
  private readonly face: Phaser.GameObjects.Image;
  private readonly rune: RuneBadge;
  private readonly level: Phaser.GameObjects.Text;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly stats: Phaser.GameObjects.Text;
  private readonly itemIcons: Phaser.GameObjects.Image[] = [];
  private readonly shopHint: Phaser.GameObjects.Text;
  private heroType = "";
  private lastKey = "";

  constructor(scene: Phaser.Scene) {
    const text = (x: number, y: number, size: number, color: string = WOOD.text) =>
      scene.add.text(x, y, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color }).setStroke("#131b1b", 3);

    const frame = woodPanel(scene, TOUCH_STATUS_WIDTH, TOUCH_STATUS_HEIGHT, 2);
    const cell = cellSlot(scene, FACE_CELL).setPosition(FACE_X, FACE_Y);
    this.face = scene.add.image(FACE_X + FACE_CELL / 2, FACE_Y + FACE_CELL / 2, heroFaceTexture("cavaleiro"));
    this.gfx = scene.add.graphics();
    this.level = text(FACE_X + FACE_CELL - 2, FACE_Y + FACE_CELL - 2, 12, WOOD.gold).setOrigin(0.5);
    this.hpText = text(BAR_X + BAR_W / 2, 11, 10).setOrigin(0.5, 0);
    const coin = scene.add.image(BAR_X, 44, UI.coin).setOrigin(0, 0.5).setScale(2);
    this.stats = text(BAR_X + 18, 37, 12, WOOD.gold);
    // Runa do time: selo no canto de cima do retrato.
    this.rune = new RuneBadge(scene, 16);
    this.rune.container.setPosition(FACE_X + 2, FACE_Y + 2);
    this.status = scene.add.container(0, 0, [frame, cell, this.face, this.gfx, this.rune.container, this.level, this.hpText, coin, this.stats]);

    this.itemGfx = scene.add.graphics();
    const itemObjects: Phaser.GameObjects.GameObject[] = [];
    for (let i = 0; i < SHOP.slots; i++) {
      const x = i * (ITEM_CELL + ITEM_GAP);
      itemObjects.push(cellSlot(scene, ITEM_CELL).setPosition(x, 0));
      const icon = scene.add.image(x + ITEM_CELL / 2, ITEM_CELL / 2, UI.coin).setVisible(false);
      this.itemIcons.push(icon);
      itemObjects.push(icon);
    }
    this.shopHint = text(ITEM_CELL / 2, ITEM_CELL / 2, 10, WOOD.muted).setOrigin(0.5).setText("Loja");
    itemObjects.push(this.itemGfx, this.shopHint);
    const hit = scene.add
      .zone(TOUCH_ITEMS_WIDTH / 2, ITEM_CELL / 2, TOUCH_ITEMS_WIDTH + 8, ITEM_CELL + 16)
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
    this.items.setPosition(Math.round(itemsCenterX - TOUCH_ITEMS_WIDTH / 2), itemsBottom - ITEM_CELL);
  }

  update(me: Hero, time: number, map: GameMap): void {
    if (!this.status.visible) return;
    this.rune.update(me, time);
    const stunned = isStunned(me, time);
    const slowed = isSlowed(me, time);
    const shield = me.shieldHp > 0 && time < me.shieldUntil ? me.shieldHp : 0;
    const items = [...me.items];
    const shop = canUseShop(map, me);
    const key = [
      me.hp, me.maxHp, shield, Math.floor(me.mana), me.maxMana, me.xp, me.level, me.gold, me.kills, me.deaths, me.dead,
      stunned, slowed, shop, items.join(","), me.team, me.heroType,
    ].join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;

    if (this.heroType !== me.heroType) {
      this.heroType = me.heroType;
      this.face.setTexture(heroFaceTexture(me.heroType));
    }
    this.face.setAlpha(me.dead ? 0.4 : 1);
    this.level.setText(String(me.level));

    const g = this.gfx;
    g.clear();
    g.lineStyle(2, teamColor(me.team)).strokeRect(FACE_X + 3, FACE_Y + 3, FACE_CELL - 6, FACE_CELL - 6);
    g.fillStyle(WOOD.ink).fillRect(FACE_X + FACE_CELL - 10, FACE_Y + FACE_CELL - 10, 16, 16);
    g.lineStyle(2, 0xffd84a).strokeRect(FACE_X + FACE_CELL - 10, FACE_Y + FACE_CELL - 10, 16, 16);
    const bar = (y: number, h: number, ratio: number, color: number, from = 0) => {
      const r = Phaser.Math.Clamp(ratio, 0, 1 - from);
      g.fillStyle(color).fillRect(BAR_X + BAR_W * from, y, BAR_W * r, h);
    };
    g.fillStyle(WOOD.ink).fillRect(BAR_X - 1, 9, BAR_W + 2, 15).fillRect(BAR_X - 1, 24, BAR_W + 2, 8).fillRect(BAR_X - 1, 32, BAR_W + 2, 4);
    const hpRatio = me.maxHp ? me.hp / me.maxHp : 0;
    bar(10, 13, hpRatio, 0x3fbf4f);
    if (shield > 0 && me.maxHp) bar(10, 13, shield / me.maxHp, 0xe8f8ff, Math.min(1, hpRatio));
    bar(25, 6, me.maxMana ? me.mana / me.maxMana : 0, 0x4f7fff);
    const maxed = me.level >= XP.maxLevel;
    bar(33, 2, maxed ? 1 : me.xp / xpToNextLevel(me.level), 0xc9a2ff);
    this.hpText.setText(`${Math.ceil(me.hp)}/${me.maxHp}${shield > 0 ? ` +${Math.ceil(shield)}` : ""}`);
    const status = stunned ? "  ATORD." : slowed ? "  lento" : "";
    this.stats.setText(`${me.gold}  ${me.kills}/${me.deaths}${status}`);

    // Itens com ícone; contorno dourado quando dá para comprar (na base ou morto).
    for (let i = 0; i < SHOP.slots; i++) {
      const id = items[i];
      const icon = this.itemIcons[i]!;
      if (id && isItemId(id)) icon.setTexture(itemTexture(id)).setVisible(true);
      else icon.setVisible(false);
    }
    this.shopHint.setVisible(items.length === 0);
    const ig = this.itemGfx;
    ig.clear();
    if (shop) ig.lineStyle(2, 0xffd84a).strokeRect(-2, -2, TOUCH_ITEMS_WIDTH + 4, ITEM_CELL + 4);
  }
}
