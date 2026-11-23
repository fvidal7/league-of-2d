import Phaser from "phaser";
import { SHOP, XP, canUseShop, isItemId, isSlowed, isStunned, xpToNextLevel, type GameMap } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { heroFaceTexture, itemTexture, UI } from "../gfx/assets";
import { TOUCH_EVENTS } from "../input/touch";
import { teamColor, UI_FONT } from "../theme";
import { RuneBadge } from "./RuneBadge";
import { cellSlot, resizePanel, WOOD, woodPanel } from "./uiKit";

/** Largura quando fica ao lado do minimapa; embaixo dele, acompanha a largura da moldura dele. */
export const TOUCH_STATUS_WIDTH = 172;
export const TOUCH_STATUS_HEIGHT = 56;
/** Retrato: célula com o rosto 38×38 sem ampliar (passa 1 px por cima da borda da célula). */
const FACE_CELL = 40;
const FACE_X = 7;
const FACE_Y = 8;
const BAR_X = FACE_X + FACE_CELL + 6;
/** Folga entre o fim das barras e a borda direita do quadro. */
const BAR_RIGHT = 9;
/** Caixinha do nível, no canto de baixo do retrato (passa 1 px da célula). */
const LEVEL_BOX = 18;
const LEVEL_X = FACE_X + FACE_CELL + 1 - LEVEL_BOX;
const LEVEL_Y = FACE_Y + FACE_CELL + 1 - LEVEL_BOX;
/**
 * A Pixelify desenha os números numa grade de 7 "pixels" (1 pixel = 0,091 do tamanho da fonte).
 * Em 11 px cada pixel dela vira 1 px de tela e o contorno escuro fecha o miolo do 0, 5, 6, 8 e 9;
 * por isso os números do quadro são maiores e com contorno fino. 22 px = 2 px por pixel da fonte.
 */
const LEVEL_FONT = 22;
/**
 * Tamanhos de [ouro, K/D], do maior ao menor: fica o primeiro que couber na largura do quadro
 * (estreito embaixo do minimapa em celular pequeno). O K/D encolhe antes; o ouro, no mínimo 14 px.
 */
const STATS_FONTS: readonly (readonly [number, number])[] = [[17, 17], [17, 14], [17, 11], [14, 11]];
const STATS_Y = 43;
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
  private readonly gold: Phaser.GameObjects.Text;
  private readonly stats: Phaser.GameObjects.Text;
  private readonly itemIcons: Phaser.GameObjects.Image[] = [];
  private readonly shopHint: Phaser.GameObjects.Text;
  private readonly frame: Phaser.GameObjects.NineSlice;
  private barW = TOUCH_STATUS_WIDTH - BAR_X - BAR_RIGHT;
  private heroType = "";
  private lastKey = "";

  /** `onPortrait`: tocar no retrato (abre a ficha do herói). */
  constructor(scene: Phaser.Scene, onPortrait: () => void) {
    const text = (x: number, y: number, size: number, color: string = WOOD.text, stroke = 3) =>
      scene.add.text(x, y, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color }).setStroke("#131b1b", stroke);

    this.frame = woodPanel(scene, TOUCH_STATUS_WIDTH, TOUCH_STATUS_HEIGHT, 2);
    const cell = cellSlot(scene, FACE_CELL).setPosition(FACE_X, FACE_Y);
    this.face = scene.add.image(FACE_X + FACE_CELL / 2, FACE_Y + FACE_CELL / 2, heroFaceTexture("cavaleiro"));
    this.gfx = scene.add.graphics();
    this.level = text(LEVEL_X + LEVEL_BOX / 2, LEVEL_Y + LEVEL_BOX / 2, LEVEL_FONT, WOOD.gold, 0).setOrigin(0.5);
    // 11 px: 1 px de tela por pixel da fonte, o menor tamanho em que os números saem nítidos.
    this.hpText = text(BAR_X, 8, 11, WOOD.text, 2).setOrigin(0.5, 0);
    const coin = scene.add.image(BAR_X, STATS_Y, UI.coin).setOrigin(0, 0.5).setScale(2);
    this.gold = text(BAR_X + 17, STATS_Y, STATS_FONTS[0]![0], WOOD.gold, 2).setOrigin(0, 0.5);
    this.stats = text(BAR_X + 17, STATS_Y, STATS_FONTS[0]![1], WOOD.text, 2).setOrigin(0, 0.5);
    // Runa do time: selo no canto de cima do retrato.
    this.rune = new RuneBadge(scene, 14);
    this.rune.container.setPosition(FACE_X + 2, FACE_Y + 2);
    // Toque no retrato (com folga, para o dedo): ficha do herói.
    const portrait = scene.add
      .zone(FACE_X + FACE_CELL / 2, FACE_Y + FACE_CELL / 2, FACE_CELL + 12, FACE_CELL + 12)
      .setInteractive()
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onPortrait);
    this.status = scene.add.container(0, 0, [this.frame, cell, this.face, this.gfx, this.rune.container, this.level, this.hpText, coin, this.gold, this.stats, portrait]);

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

  /** Quadro no canto (x, y = canto de cima à esquerda, `width` de largura) e itens centralizados em `itemsCenterX`. */
  layout(x: number, y: number, width: number, itemsCenterX: number, itemsBottom: number): void {
    this.status.setPosition(x, y);
    resizePanel(this.frame, width, TOUCH_STATUS_HEIGHT);
    this.barW = width - BAR_X - BAR_RIGHT;
    this.hpText.setX(BAR_X + this.barW / 2);
    this.lastKey = "";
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
      me.hp, me.maxHp, shield, Math.floor(me.mana), me.maxMana, me.xp, me.level, me.gold, me.kills, me.deaths, me.assists, me.dead,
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
    g.fillStyle(WOOD.ink).fillRect(LEVEL_X, LEVEL_Y, LEVEL_BOX, LEVEL_BOX);
    g.lineStyle(2, 0xffd84a).strokeRect(LEVEL_X, LEVEL_Y, LEVEL_BOX, LEVEL_BOX);
    const barW = this.barW;
    const bar = (y: number, h: number, ratio: number, color: number, from = 0) => {
      const r = Phaser.Math.Clamp(ratio, 0, 1 - from);
      g.fillStyle(color).fillRect(BAR_X + barW * from, y, barW * r, h);
    };
    g.fillStyle(WOOD.ink).fillRect(BAR_X - 1, 8, barW + 2, 14).fillRect(BAR_X - 1, 22, barW + 2, 6).fillRect(BAR_X - 1, 28, barW + 2, 4);
    const hpRatio = me.maxHp ? me.hp / me.maxHp : 0;
    bar(9, 12, hpRatio, 0x3fbf4f);
    if (shield > 0 && me.maxHp) bar(9, 12, shield / me.maxHp, 0xe8f8ff, Math.min(1, hpRatio));
    bar(23, 4, me.maxMana ? me.mana / me.maxMana : 0, 0x4f7fff);
    const maxed = me.level >= XP.maxLevel;
    bar(29, 2, maxed ? 1 : me.xp / xpToNextLevel(me.level), 0xc9a2ff);
    this.hpText.setText(`${Math.ceil(me.hp)}/${me.maxHp}${shield > 0 ? ` +${Math.ceil(shield)}` : ""}`);
    // Com os números maiores não cabe tudo na linha: atordoado ou lento aparece no lugar do K/D
    // enquanto dura (o K/D continua no placar).
    this.gold.setText(String(me.gold));
    const status = stunned ? "ATORD." : slowed ? "lento" : "";
    this.stats
      .setText(status || `${me.kills}/${me.deaths}/${me.assists}`)
      .setColor(stunned ? "#ff9a6a" : slowed ? "#9fd8ff" : WOOD.text);
    for (const [goldSize, statsSize] of STATS_FONTS) {
      this.gold.setFontSize(goldSize);
      this.stats.setFontSize(statsSize).setX(this.gold.x + this.gold.width + Math.round(goldSize * 0.4));
      if (this.stats.x + this.stats.width <= BAR_X + this.barW + 2) break;
    }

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
