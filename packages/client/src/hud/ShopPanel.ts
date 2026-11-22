import type Phaser from "phaser";
import {
  CONSUMABLES,
  CONSUMABLE_IDS,
  ITEMS,
  SHOP,
  buyBlockedReason,
  buyCost,
  canUseShop,
  consumableBuyBlockedReason,
  isConsumableId,
  isItemId,
  itemBonusLines,
  sellValue,
  type BuyBlock,
  type ConsumableBuyBlock,
  type ConsumableId,
  type HeroType,
  type ItemId,
  gameMap,
  type GameMap,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { sfx } from "../audio/sfx";
import { sendCommand, type MatchRoom } from "../net/connection";
import { $, mountHtml } from "../ui/dom";
import { COIN_ICON, POTION_ICON, itemIcon } from "../ui/icons";
import { CATEGORY_NAME, HERO_CATEGORY, ITEM_CATEGORY, shopChains, type Category } from "./shopLayout";

const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

function tile(id: ItemId): string {
  return `<button class="shop-tile" data-item="${id}" title="${ITEMS[id].name}">
    <span class="cell"><img src="${itemIcon(id)}" alt="" /></span>
    <span class="cost"><img class="coin" src="${COIN_ICON}" alt="" /><b>${ITEMS[id].cost}</b></span>
  </button>`;
}

/** Ícone de cada consumível (por enquanto só a poção). */
const CONSUMABLE_ICON: Record<ConsumableId, string> = { pocao: POTION_ICON };

function consumableTile(id: ConsumableId): string {
  return `<button class="shop-tile" data-consumable="${id}" title="${CONSUMABLES[id].name}">
    <span class="cell"><img src="${CONSUMABLE_ICON[id]}" alt="" /><i class="count" data-count></i></span>
    <span class="cost"><img class="coin" src="${COIN_ICON}" alt="" /><b>${CONSUMABLES[id].cost}</b></span>
  </button>`;
}

const CATEGORIES = Object.keys(CATEGORY_NAME) as Category[];

/** Abas da loja, uma por classe e a de utilidade. */
function tabs(): string {
  return CATEGORIES.map((cat) => `<button class="shop-tab" data-tab="${cat}">${CATEGORY_NAME[cat]}</button>`).join("");
}

/** Páginas das abas: cada item de origem seguido das melhorias dele; na utilidade, também os consumíveis. */
function catalog(): string {
  return CATEGORIES.map((cat) => {
    const chains = shopChains(cat)
      .map(
        ({ base, upgrades }) => `<div class="shop-chain">${tile(base)}${
          upgrades.length ? `<span class="chain-arrow">▶</span><div class="chain-ups">${upgrades.map(tile).join("")}</div>` : ""
        }</div>`,
      )
      .join("");
    const consumables =
      cat === "utilidade"
        ? `<h3>Consumíveis</h3><div class="shop-chain">${CONSUMABLE_IDS.map(consumableTile).join("")}</div>`
        : "";
    return `<section class="shop-page" data-page="${cat}" hidden>${chains}${consumables}</section>`;
  }).join("");
}

const BLOCK_TEXT: Record<BuyBlock, string> = {
  unknown: "Item desconhecido",
  away: "Só dá para comprar na base (ou morto)",
  full: "Espaços cheios: venda um item",
  unique: "Você já tem esse item",
  group: "Você já tem um par de botas",
  gold: "Ouro insuficiente",
};

const CONSUMABLE_BLOCK_TEXT: Record<ConsumableBuyBlock, string> = {
  unknown: "Item desconhecido",
  away: "Só dá para comprar na base (ou morto)",
  max: `Você já carrega o máximo (${CONSUMABLES.pocao.maxCarried})`,
  gold: "Ouro insuficiente",
};

/**
 * Loja em HTML por cima do jogo (tecla I ou botão "Loja" no toque). Mostra os itens por categoria,
 * com as melhorias ao lado do item de origem, o detalhe do item escolhido, o ouro e os espaços do
 * herói. Clicar escolhe; duplo clique, botão direito ou "Comprar" compram. Quem decide a compra é o
 * servidor; aqui só se envia o pedido.
 */
export class ShopPanel {
  /** Mapa da partida (a loja só funciona na base dele). */
  private get map(): GameMap {
    return gameMap(this.room.state.mapId ?? "");
  }

  private readonly panel: HTMLElement;
  private readonly gold: HTMLElement;
  private readonly where: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly slots: HTMLElement;
  private readonly tiles = new Map<ItemId, HTMLButtonElement>();
  private readonly consumableTiles = new Map<ConsumableId, HTMLButtonElement>();
  private selected?: ItemId | ConsumableId;
  /** Aba aberta (a primeira vez, a da função do herói). */
  private tab?: Category;
  private lastKey = "";
  private lastSlotsKey = "";
  private lastDetail = "";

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
          <button class="close" data-close title="Fechar (I ou Esc)">✕</button>
        </div>
        <p class="shop-where" data-where></p>
        <div class="shop-tabs">${tabs()}</div>
        <div class="shop-body">
          <div class="shop-catalog">${catalog()}</div>
          <aside class="shop-detail" data-detail></aside>
        </div>
        <h3>Seus itens</h3>
        <div class="shop-slots" data-slots></div>
        <p class="hint">Clique para ver; duplo clique ou botão direito compra. I ou Esc fecha. Vender devolve ${Math.round(SHOP.sellRefund * 100)}% do preço.</p>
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
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>("[data-consumable]")) {
      this.consumableTiles.set(button.dataset.consumable as ConsumableId, button);
    }

    // Botões não pegam foco: assim Espaço e as teclas do jogo não "clicam" neles de novo.
    this.panel.addEventListener("mousedown", (e) => e.preventDefault());
    this.panel.addEventListener("click", (e) => this.onClick(e));
    this.panel.addEventListener("dblclick", (e) => {
      const id = this.itemAt(e);
      if (id) this.purchase(id);
    });
    this.panel.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const id = this.itemAt(e);
      if (id) {
        this.select(id);
        this.purchase(id);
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
    if (!this.tab) this.showTab(HERO_CATEGORY[me.heroType as HeroType] ?? "lutador");
    const items = [...me.items];
    const here = canUseShop(this.map, me);
    const key = `${me.gold}|${items.join(",")}|${me.potions}|${here}|${me.dead}|${this.selected ?? ""}`;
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
      const block = buyBlockedReason(this.map, me, id);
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
    for (const [id, button] of this.consumableTiles) {
      const block = consumableBuyBlockedReason(this.map, me, id);
      button.classList.toggle("blocked", !!block && block !== "gold");
      button.classList.toggle("selected", id === this.selected);
      button.title = `${CONSUMABLES[id].name}${block ? ` (${CONSUMABLE_BLOCK_TEXT[block]})` : ""}`;
      button.querySelector(".cost")?.classList.toggle("short", block === "gold");
      const count = button.querySelector<HTMLElement>("[data-count]");
      if (count) count.textContent = me.potions > 0 ? String(me.potions) : "";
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
      this.setDetail(`<p class="detail-empty">Escolha um item para ver o que ele dá.</p>`);
      return;
    }
    if (isConsumableId(id)) {
      this.renderConsumableDetail(me, id);
      return;
    }
    const item = ITEMS[id];
    const items = [...me.items];
    const cost = buyCost(items, id);
    const block = buyBlockedReason(this.map, me, id);
    const upgrades = ITEM_IDS.filter((other) => ITEMS[other].upgradeFrom === id);
    const tree = item.upgradeFrom
      ? `<p class="detail-tree">Melhoria de <b>${ITEMS[item.upgradeFrom].name}</b>: quem tem ele paga só a diferença, no mesmo espaço.</p>`
      : upgrades.length
        ? `<p class="detail-tree">Melhora para <b>${upgrades.map((u) => ITEMS[u].name).join(", ")}</b>${
            upgrades.length > 1 ? " (escolha uma)" : ""
          }.</p>`
        : "";
    const costClass = block === "gold" ? "short" : cost < item.cost ? "discount" : "";
    this.setDetail(`
      <div class="detail-head">
        <span class="cell big"><img src="${itemIcon(id)}" alt="" /></span>
        <div>
          <strong>${item.name}</strong>
          ${item.unique ? `<small>único</small>` : item.group ? `<small>um par por herói</small>` : ""}
          <span class="cost ${costClass}"><img class="coin" src="${COIN_ICON}" alt="" /><b>${cost}</b>${cost < item.cost ? ` <s>${item.cost}</s>` : ""}</span>
        </div>
      </div>
      <ul class="detail-bonus">${itemBonusLines(id)
        .map((line) => `<li>${line}</li>`)
        .join("")}</ul>
      ${item.passive ? `<p class="passive"><b>${item.passive.name}:</b> ${item.passive.text}.</p>` : ""}
      ${tree}
      <button class="primary" data-buy-selected${block ? " disabled" : ""}>Comprar</button>
      <p class="detail-block">${block ? BLOCK_TEXT[block] : items.includes(id) ? "Você já tem este item." : ""}</p>`);
  }

  /**
   * Só troca o HTML do detalhe quando ele muda. O ouro sobe a cada segundo: recriar o detalhe com o
   * dedo em cima tira da página o elemento tocado, o toque perde o clique e o fim dele não chega à
   * janela (o Phaser ficava com aquele dedo preso; ver `input/stuckTouches.ts`).
   */
  private setDetail(html: string): void {
    if (html === this.lastDetail) return;
    this.lastDetail = html;
    this.detail.innerHTML = html;
  }

  private renderConsumableDetail(me: Hero, id: ConsumableId): void {
    const def = CONSUMABLES[id];
    const block = consumableBuyBlockedReason(this.map, me, id);
    this.setDetail(`
      <div class="detail-head">
        <span class="cell big"><img src="${CONSUMABLE_ICON[id]}" alt="" /></span>
        <div>
          <strong>${def.name}</strong>
          <small>tecla ${def.key}</small>
          <span class="cost ${block === "gold" ? "short" : ""}"><img class="coin" src="${COIN_ICON}" alt="" /><b>${def.cost}</b></span>
        </div>
      </div>
      <ul class="detail-bonus">
        <li>Cura ${def.healPerSecond * def.seconds} HP em ${def.seconds} s</li>
        <li>Carrega até ${def.maxCarried}, fora dos espaços de item</li>
        <li>Uma por vez; morrer corta o efeito</li>
      </ul>
      <p class="detail-tree">Você tem ${me.potions}. Não dá para vender.</p>
      <button class="primary" data-buy-selected${block ? " disabled" : ""}>Comprar</button>
      <p class="detail-block">${block ? CONSUMABLE_BLOCK_TEXT[block] : ""}</p>`);
  }

  /** Item ou consumível da vitrine sob o cursor (os espaços do herói só mostram o detalhe, não compram). */
  private itemAt(e: MouseEvent): ItemId | ConsumableId | undefined {
    const tile = (e.target as HTMLElement).closest<HTMLElement>(".shop-tile");
    const id = tile?.dataset.item ?? tile?.dataset.consumable;
    return id && (isItemId(id) || isConsumableId(id)) ? id : undefined;
  }

  /** Mostra a página da aba `cat`. */
  private showTab(cat: Category): void {
    this.tab = cat;
    for (const page of this.panel.querySelectorAll<HTMLElement>("[data-page]")) page.hidden = page.dataset.page !== cat;
    for (const button of this.panel.querySelectorAll<HTMLElement>("[data-tab]")) {
      button.classList.toggle("selected", button.dataset.tab === cat);
    }
  }

  private select(id: ItemId | ConsumableId): void {
    if (this.selected === id) return;
    // Item escolhido em "Seus itens": abre a aba dele, para ver a linha de melhoria.
    this.showTab(isConsumableId(id) ? "utilidade" : ITEM_CATEGORY[id]);
    this.selected = id;
    this.lastKey = "";
    const me = this.room.state.players?.get(this.room.sessionId);
    if (me) this.update(me);
  }

  /** Compra o item ou consumível (também pela Compra rápida); sem poder, toca o erro e avisa por quê. */
  purchase(id: ItemId | ConsumableId): void {
    const me = this.room.state.players?.get(this.room.sessionId);
    if (!me) return;
    if (isConsumableId(id)) {
      const block = consumableBuyBlockedReason(this.map, me, id);
      if (block) {
        sfx.play("error");
        this.notice(CONSUMABLE_BLOCK_TEXT[block]);
        return;
      }
      sfx.play("gold");
      sendCommand(this.room, "buyConsumable", { id });
      return;
    }
    const block = buyBlockedReason(this.map, me, id);
    if (block) {
      sfx.play("error");
      this.notice(BLOCK_TEXT[block]);
      return;
    }
    sfx.play("gold");
    sendCommand(this.room, "buy", { itemId: id });
  }

  private onClick(e: MouseEvent): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>(
      "[data-item],[data-consumable],[data-buy-selected],[data-sell],[data-close],[data-tab]",
    );
    if (!el) return;
    if (el.dataset.tab) {
      sfx.play("click");
      this.showTab(el.dataset.tab as Category);
    } else if (el.dataset.close !== undefined) {
      this.setOpen(false);
    } else if (el.dataset.buySelected !== undefined) {
      if (this.selected) this.purchase(this.selected);
    } else if (el.dataset.sell) {
      sfx.play("gold");
      sendCommand(this.room, "sell", { slot: Number(el.dataset.sell) });
    } else if (el.dataset.item && isItemId(el.dataset.item)) {
      sfx.play("click");
      this.select(el.dataset.item);
    } else if (el.dataset.consumable && isConsumableId(el.dataset.consumable)) {
      sfx.play("click");
      this.select(el.dataset.consumable);
    }
  }
}
