import Phaser from "phaser";
import { CONSUMABLES, ITEMS, quickBuyPick, type QuickBuy as QuickBuyPick } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { itemTexture, UI } from "../gfx/assets";
import { UI_FONT } from "../theme";
import { cellSlot, resizePanel, WOOD, woodButton } from "./uiKit";

const PAD = 6;
const CELL = 34;
const HEIGHT = CELL + PAD * 2;
const TEXT_X = PAD + CELL + 8;
const PAD_RIGHT = 10;

/**
 * Compra rápida: na base ou morto, um botão com o próximo item da lista de compra do herói
 * (`quickBuyPick`, a mesma lista dos bots), o preço a pagar e um toque para comprar, sem abrir a loja.
 * O preço fica verde quando é só a diferença da melhoria e vermelho quando falta ouro.
 */
export class QuickBuy {
  readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.NineSlice;
  private readonly icon: Phaser.GameObjects.Image;
  private readonly name: Phaser.GameObjects.Text;
  private readonly coin: Phaser.GameObjects.Image;
  private readonly price: Phaser.GameObjects.Text;
  private pick: QuickBuyPick | undefined;
  private width = 0;
  private anchor = { x: 0, bottom: 0, center: false };
  private lastKey = "";

  constructor(scene: Phaser.Scene, onBuy: (pick: QuickBuyPick) => void) {
    const text = (size: number, color: string) =>
      scene.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color }).setStroke("#131b1b", 3);
    this.bg = woodButton(scene, 120, HEIGHT, 2);
    const cell = cellSlot(scene, CELL).setPosition(PAD, PAD);
    this.icon = scene.add.image(PAD + CELL / 2, PAD + CELL / 2, UI.coin);
    this.name = text(12, WOOD.text).setPosition(TEXT_X, PAD + 1);
    this.coin = scene.add.image(TEXT_X, PAD + 26, UI.coin).setOrigin(0, 0.5).setScale(1.5);
    this.price = text(15, WOOD.gold).setOrigin(0, 0.5).setPosition(TEXT_X + 15, PAD + 26);
    this.container = scene.add.container(0, 0, [this.bg, cell, this.icon, this.name, this.coin, this.price]).setVisible(false);
    this.bg
      .setInteractive({ useHandCursor: true })
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => this.bg.setTexture(UI.buttonHover))
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.bg.setTexture(UI.button))
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
        if (this.pick) onBuy(this.pick);
      });
  }

  get height(): number {
    return HEIGHT;
  }

  /** Posição pelo canto de baixo: `x` é a borda esquerda ou, com `center`, o meio do botão. */
  setAnchor(x: number, bottom: number, center = false): void {
    this.anchor = { x, bottom, center };
    this.place();
  }

  /** `show`: na base ou morto, com a partida rolando e a loja fechada. */
  update(me: Hero, show: boolean): void {
    this.pick = show ? quickBuyPick(me) : undefined;
    const pick = this.pick;
    this.container.setVisible(!!pick);
    if (!pick) return;
    const affordable = me.gold >= pick.cost;
    const key = `${pick.kind}|${pick.id}|${pick.cost}|${affordable}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const isItem = pick.kind === "item";
    const full = isItem ? ITEMS[pick.id].cost : pick.cost;
    this.icon.setTexture(isItem ? itemTexture(pick.id) : UI.potion).setScale(isItem ? 1 : 1.25);
    this.icon.setTint(affordable ? 0xffffff : 0x7a7a7a);
    this.name.setText(isItem ? ITEMS[pick.id].name : CONSUMABLES[pick.id].name);
    this.price
      .setText(String(pick.cost))
      .setColor(!affordable ? "#ff7a6a" : pick.cost < full ? "#7fe08a" : WOOD.gold);
    this.width = Math.ceil(TEXT_X + Math.max(this.name.width, this.price.x - TEXT_X + this.price.width) + PAD_RIGHT);
    resizePanel(this.bg, this.width, HEIGHT);
    // A área de clique não acompanha o tamanho da peça sozinha.
    (this.bg.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setSize(this.bg.width, this.bg.height);
    this.place();
  }

  private place(): void {
    const { x, bottom, center } = this.anchor;
    this.container.setPosition(Math.round(center ? x - this.width / 2 : x), Math.round(bottom - HEIGHT));
  }
}
