import type Phaser from "phaser";
import {
  ITEMS,
  SHOP,
  buyBlockedReason,
  buyCost,
  canUseShop,
  isItemId,
  itemBonusText,
  sellValue,
  type BuyBlock,
  type ItemId,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { sfx } from "../audio/sfx";
import { sendCommand, type MatchRoom } from "../net/connection";
import { $, mountHtml } from "../ui/dom";

const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
const BASIC_IDS = ITEM_IDS.filter((id) => !ITEMS[id].upgradeFrom);
const UPGRADE_IDS = ITEM_IDS.filter((id) => ITEMS[id].upgradeFrom);

function itemButton(id: ItemId): string {
  const item = ITEMS[id];
  const from = item.upgradeFrom ? `<span class="from">melhora ${ITEMS[item.upgradeFrom].name}</span>` : "";
  return `<button class="shop-item" data-buy="${id}">
    <span class="name">${item.name}${item.unique ? " <small>(único)</small>" : ""}</span>
    <span class="cost">${item.cost}</span>
    ${from}
    <span class="bonus">${itemBonusText(id)}</span>
  </button>`;
}

const BLOCK_TEXT: Record<BuyBlock, string> = {
  unknown: "Item desconhecido",
  away: "Só dá para comprar na base (ou morto)",
  full: "Espaços cheios: venda um item",
  unique: "Você já tem esse item",
  gold: "Ouro insuficiente",
};

/**
 * Loja em HTML por cima do jogo (tecla B ou botão "Loja" no toque). Mostra os itens, o ouro e os
 * espaços do herói. Quem decide a compra é o servidor; aqui só se envia o pedido.
 */
export class ShopPanel {
  private readonly panel: HTMLElement;
  private readonly gold: HTMLElement;
  private readonly where: HTMLElement;
  private readonly list: HTMLElement;
  private readonly slots: HTMLElement;
  private readonly itemButtons = new Map<ItemId, HTMLButtonElement>();
  private lastKey = "";
  private lastSlotsKey = "";

  constructor(
    scene: Phaser.Scene,
    private readonly room: MatchRoom,
    private readonly notice: (msg: string) => void,
  ) {
    const root = mountHtml(
      scene,
      `<div class="panel shop" hidden>
        <div class="shop-head">
          <h2>Loja</h2>
          <span class="shop-gold" data-gold></span>
          <button data-close title="Fechar (B ou Esc)">✕</button>
        </div>
        <p class="shop-where" data-where></p>
        <div class="shop-items" data-list></div>
        <h3>Melhorias <small>(troca o item de origem pagando só a diferença)</small></h3>
        <div class="shop-items" data-upgrades></div>
        <h3>Seus itens</h3>
        <div class="shop-slots" data-slots></div>
        <p class="hint">B ou Esc fecha · vender devolve ${Math.round(SHOP.sellRefund * 100)}% do preço</p>
      </div>`,
    );
    this.panel = $(root, ".shop");
    this.gold = $(root, "[data-gold]");
    this.where = $(root, "[data-where]");
    this.list = $(root, "[data-list]");
    this.slots = $(root, "[data-slots]");
    this.list.innerHTML = BASIC_IDS.map(itemButton).join("");
    $(root, "[data-upgrades]").innerHTML = UPGRADE_IDS.map(itemButton).join("");
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>("[data-buy]")) {
      this.itemButtons.set(button.dataset.buy as ItemId, button);
    }

    // Botões não pegam foco: assim Espaço e as teclas do jogo não "clicam" neles de novo.
    this.panel.addEventListener("mousedown", (e) => e.preventDefault());
    this.panel.addEventListener("contextmenu", (e) => e.preventDefault());
    this.panel.addEventListener("click", (e) => this.onClick(e));
  }

  get open(): boolean {
    return !this.panel.hidden;
  }

  setOpen(open: boolean): void {
    if (this.panel.hidden === !open) return;
    this.panel.hidden = !open;
    this.lastKey = "";
    this.lastSlotsKey = "";
    sfx.play("click");
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  update(me: Hero): void {
    if (!this.open) return;
    const items = [...me.items];
    const here = canUseShop(me);
    const key = `${me.gold}|${items.join(",")}|${here}|${me.dead}`;
    if (key === this.lastKey) return;
    const slotsKey = `${items.join(",")}|${here}`;
    const slotsChanged = slotsKey !== this.lastSlotsKey;
    this.lastKey = key;
    this.lastSlotsKey = slotsKey;

    this.gold.textContent = `Ouro: ${me.gold}`;
    this.where.textContent = here
      ? me.dead
        ? "Morto: dá para comprar até renascer."
        : "Você está na base: pode comprar."
      : "Volte para a base (ou espere renascer) para comprar.";
    this.where.classList.toggle("away", !here);

    // Os botões de compra são fixos; só o estado muda (recriar no meio de um clique perderia o clique).
    for (const [id, button] of this.itemButtons) {
      const block = buyBlockedReason(me, id);
      button.classList.toggle("blocked", !!block);
      button.title = block ? BLOCK_TEXT[block] : "Comprar";
      // Melhoria de um item que já tem: mostra só a diferença a pagar.
      const cost = buyCost(items, id);
      const costEl = button.querySelector(".cost");
      if (costEl) {
        costEl.textContent = String(cost);
        costEl.classList.toggle("short", block === "gold");
        costEl.classList.toggle("discount", cost < ITEMS[id].cost);
      }
    }

    if (!slotsChanged) return;
    const slots: string[] = [];
    for (let i = 0; i < SHOP.slots; i++) {
      const id = items[i];
      slots.push(
        id && isItemId(id)
          ? `<div class="shop-slot"><span>${ITEMS[id].name}</span><button data-sell="${i}"${here ? "" : " disabled"}>Vender +${sellValue(id)}</button></div>`
          : `<div class="shop-slot empty">vazio</div>`,
      );
    }
    this.slots.innerHTML = slots.join("");
  }

  private onClick(e: MouseEvent): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-buy],[data-sell],[data-close]");
    if (!el) return;
    if (el.dataset.close !== undefined) {
      this.setOpen(false);
      return;
    }
    const me = this.room.state.players?.get(this.room.sessionId);
    if (!me) return;
    if (el.dataset.buy) {
      const block = buyBlockedReason(me, el.dataset.buy);
      if (block) {
        sfx.play("error");
        this.notice(BLOCK_TEXT[block]);
        return;
      }
      sfx.play("gold");
      sendCommand(this.room, "buy", { itemId: el.dataset.buy });
    } else if (el.dataset.sell) {
      sfx.play("gold");
      sendCommand(this.room, "sell", { slot: Number(el.dataset.sell) });
    }
  }
}
