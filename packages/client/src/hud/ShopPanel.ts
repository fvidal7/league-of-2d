import type Phaser from "phaser";
import {
  ITEMS,
  SHOP,
  buyBlockedReason,
  buyCost,
  canUseShop,
  isItemId,
  itemBonusLines,
  sellValue,
  type BuyBlock,
  type ItemId,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { sfx } from "../audio/sfx";
import { sendCommand, type MatchRoom } from "../net/connection";
import { $, mountHtml } from "../ui/dom";
import { COIN_ICON, itemIcon } from "../ui/icons";
import { CATEGORY_NAME, shopChains, type Category } from "./shopLayout";

const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

function tile(id: ItemId): string {
  return `<button class="shop-tile" data-item="${id}" title="${ITEMS[id].name}">
    <span class="cell"><img src="${itemIcon(id)}" alt="" /></span>
    <span class="cost"><img class="coin" src="${COIN_ICON}" alt="" /><b>${ITEMS[id].cost}</b></span>
  </button>`;
}

function catalog(): string {
  return (Object.keys(CATEGORY_NAME) as Category[])
    .map(
      (cat) => `<section class="shop-cat">
        <h3>${CATEGORY_NAME[cat]}</h3>
        ${shopChains(cat)
          .map((chain) => `<div class="shop-chain">${chain.map(tile).join(`<span class="chain-arrow">▶</span>`)}</div>`)
          .join("")}
      </section>`,
    )
    .join("");
}

const BLOCK_TEXT: Record<BuyBlock, string> = {
  unknown: "Item desconhecido",
  away: "Só dá para comprar na base (ou morto)",
  full: "Espaços cheios: venda um item",
  unique: "Você já tem esse item",
  gold: "Ouro insuficiente",
};

/**
 * Loja em HTML por cima do jogo (tecla B ou botão "Loja" no toque). Mostra os itens por categoria,
 * com as melhorias ao lado do item de origem, o detalhe do item escolhido, o ouro e os espaços do
 * herói. Clicar escolhe; duplo clique, botão direito ou "Comprar" compram. Quem decide a compra é o
 * servidor; aqui só se envia o pedido.
 */
export class ShopPanel {
  private readonly panel: HTMLElement;
  private readonly gold: HTMLElement;
  private readonly where: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly slots: HTMLElement;
  private readonly tiles = new Map<ItemId, HTMLButtonElement>();
  private selected?: ItemId;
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
          <span class="shop-gold"><img class="coin" src="${COIN_ICON}" alt="" /><b data-gold></b></span>
          <button class="close" data-close title="Fechar (B ou Esc)">✕</button>
        </div>
        <p class="shop-where" data-where></p>
        <div class="shop-body">
          <div class="shop-catalog">${catalog()}</div>
          <aside class="shop-detail" data-detail></aside>
        </div>
        <h3>Seus itens</h3>
        <div class="shop-slots" data-slots></div>
        <p class="hint">Clique para ver; duplo clique ou botão direito compra. B ou Esc fecha. Vender devolve ${Math.round(SHOP.sellRefund * 100)}% do preço.</p>
      </div>`,
    );
    this.panel = $(root, ".shop");
    this.gold = $(root, "[data-gold]");
    this.where = $(root, "[data-where]");
    this.detail = $(root, "[data-detail]");
    this.slots = $(root, "[data-slots]");
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>("[data-item]")) {
      this.tiles.set(button.dataset.item as ItemId, button);
    }

    // Botões não pegam foco: assim Espaço e as teclas do jogo não "clicam" neles de novo.
    this.panel.addEventListener("mousedown", (e) => e.preventDefault());
    this.panel.addEventListener("click", (e) => this.onClick(e));
    this.panel.addEventListener("dblclick", (e) => {
      const id = this.itemAt(e);
      if (id) this.buy(id);
    });
    this.panel.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const id = this.itemAt(e);
      if (id) {
        this.select(id);
        this.buy(id);
      }
    });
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
    const key = `${me.gold}|${items.join(",")}|${here}|${me.dead}|${this.selected ?? ""}`;
    if (key === this.lastKey) return;
    const slotsKey = `${items.join(",")}|${here}`;
    const slotsChanged = slotsKey !== this.lastSlotsKey;
    this.lastKey = key;
    this.lastSlotsKey = slotsKey;

    this.gold.textContent = String(me.gold);
    this.where.textContent = here
      ? me.dead
        ? "Morto: dá para comprar até renascer."
        : "Você está na base: pode comprar."
      : "Volte para a base (ou espere renascer) para comprar.";
    this.where.classList.toggle("away", !here);

    // Os botões são fixos; só o estado muda (recriar no meio de um clique perderia o clique).
    for (const [id, button] of this.tiles) {
      const block = buyBlockedReason(me, id);
      button.classList.toggle("blocked", !!block && block !== "gold");
      button.classList.toggle("owned", items.includes(id));
      button.classList.toggle("selected", id === this.selected);
      button.title = `${ITEMS[id].name}${block ? ` (${BLOCK_TEXT[block]})` : ""}`;
      // Melhoria de um item que já tem: mostra só a diferença a pagar.
      const cost = buyCost(items, id);
      const costEl = button.querySelector(".cost");
      costEl?.classList.toggle("short", block === "gold");
      costEl?.classList.toggle("discount", cost < ITEMS[id].cost);
      const costText = costEl?.querySelector("b");
      if (costText) costText.textContent = String(cost);
    }
    this.renderDetail(me);

    if (!slotsChanged) return;
    const slots: string[] = [];
    for (let i = 0; i < SHOP.slots; i++) {
      const id = items[i];
      slots.push(
        id && isItemId(id)
          ? `<div class="shop-slot">
              <span class="cell" data-item="${id}"><img src="${itemIcon(id)}" alt="" /></span>
              <span class="slot-info"><span class="slot-name">${ITEMS[id].name}</span>
              <button data-sell="${i}"${here ? "" : " disabled"}>Vender <img class="coin" src="${COIN_ICON}" alt="" />${sellValue(id)}</button></span>
            </div>`
          : `<div class="shop-slot empty"><span class="cell"></span><span class="slot-info">Espaço vazio</span></div>`,
      );
    }
    this.slots.innerHTML = slots.join("");
  }

  private renderDetail(me: Hero): void {
    const id = this.selected;
    if (!id) {
      this.detail.innerHTML = `<p class="detail-empty">Escolha um item para ver o que ele dá.</p>`;
      return;
    }
    const item = ITEMS[id];
    const items = [...me.items];
    const cost = buyCost(items, id);
    const block = buyBlockedReason(me, id);
    const upgrades = ITEM_IDS.filter((other) => ITEMS[other].upgradeFrom === id);
    const tree = item.upgradeFrom
      ? `<p class="detail-tree">Melhoria de <b>${ITEMS[item.upgradeFrom].name}</b>: quem tem ele paga só a diferença, no mesmo espaço.</p>`
      : upgrades.length
        ? `<p class="detail-tree">Melhora para <b>${upgrades.map((u) => ITEMS[u].name).join(", ")}</b> no fim do jogo.</p>`
        : "";
    const costClass = block === "gold" ? "short" : cost < item.cost ? "discount" : "";
    this.detail.innerHTML = `
      <div class="detail-head">
        <span class="cell big"><img src="${itemIcon(id)}" alt="" /></span>
        <div>
          <strong>${item.name}</strong>
          ${item.unique ? `<small>único</small>` : ""}
          <span class="cost ${costClass}"><img class="coin" src="${COIN_ICON}" alt="" /><b>${cost}</b>${cost < item.cost ? ` <s>${item.cost}</s>` : ""}</span>
        </div>
      </div>
      <ul class="detail-bonus">${itemBonusLines(id)
        .map((line) => `<li>${line}</li>`)
        .join("")}</ul>
      ${tree}
      <button class="primary" data-buy-selected${block ? " disabled" : ""}>Comprar</button>
      <p class="detail-block">${block ? BLOCK_TEXT[block] : items.includes(id) ? "Você já tem este item." : ""}</p>`;
  }

  /** Item da vitrine sob o cursor (os espaços do herói só mostram o detalhe, não compram). */
  private itemAt(e: MouseEvent): ItemId | undefined {
    const id = (e.target as HTMLElement).closest<HTMLElement>(".shop-tile[data-item]")?.dataset.item;
    return id && isItemId(id) ? id : undefined;
  }

  private select(id: ItemId): void {
    if (this.selected === id) return;
    this.selected = id;
    this.lastKey = "";
    const me = this.room.state.players?.get(this.room.sessionId);
    if (me) this.update(me);
  }

  private buy(id: ItemId): void {
    const me = this.room.state.players?.get(this.room.sessionId);
    if (!me) return;
    const block = buyBlockedReason(me, id);
    if (block) {
      sfx.play("error");
      this.notice(BLOCK_TEXT[block]);
      return;
    }
    sfx.play("gold");
    sendCommand(this.room, "buy", { itemId: id });
  }

  private onClick(e: MouseEvent): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-item],[data-buy-selected],[data-sell],[data-close]");
    if (!el) return;
    if (el.dataset.close !== undefined) {
      this.setOpen(false);
    } else if (el.dataset.buySelected !== undefined) {
      if (this.selected) this.buy(this.selected);
    } else if (el.dataset.sell) {
      sfx.play("gold");
      sendCommand(this.room, "sell", { slot: Number(el.dataset.sell) });
    } else if (el.dataset.item && isItemId(el.dataset.item)) {
      sfx.play("click");
      this.select(el.dataset.item);
    }
  }
}
