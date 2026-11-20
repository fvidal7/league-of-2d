import type Phaser from "phaser";
import { HEROES, ITEMS, SHOP, isItemId, netWorth, type HeroType } from "@moba/shared";
import type { Hero, MatchState } from "@moba/shared/schema";
import { $, escapeHtml, mountHtml } from "../ui/dom";
import { COIN_ICON, heroFace, itemIcon } from "../ui/icons";

const TEAM_TITLE: Record<string, string> = { blue: "Time azul", red: "Time vermelho" };

function itemCells(items: Iterable<string>): string {
  const ids = [...items];
  const cells: string[] = [];
  for (let i = 0; i < SHOP.slots; i++) {
    const id = ids[i];
    cells.push(
      id && isItemId(id)
        ? `<span class="cell small" title="${ITEMS[id].name}"><img src="${itemIcon(id)}" alt="" /></span>`
        : `<span class="cell small empty"></span>`,
    );
  }
  return cells.join("");
}

function row(h: Hero, myId: string): string {
  const heroName = HEROES[h.heroType as HeroType]?.displayName ?? h.heroType;
  // Ouro total = patrimônio (ouro na mão + preço dos itens), para comparar quem está mais forte.
  return `<div class="board-row${h.id === myId ? " me" : ""}${h.dead ? " dead" : ""}">
    <span class="board-face"><img src="${heroFace(h.heroType)}" alt="" /><b>${h.level}</b></span>
    <span class="board-name">${escapeHtml(h.name)}<small>${heroName}</small></span>
    <span class="board-kd">${h.kills} / ${h.deaths}</span>
    <span class="board-gold"><img class="coin" src="${COIN_ICON}" alt="" />${netWorth(h)}</span>
    <span class="board-items">${itemCells(h.items)}</span>
  </div>`;
}

/** Placar com todos os jogadores, em HTML por cima do jogo (Tab durante a partida e na tela de fim). */
export class Scoreboard {
  private readonly panel: HTMLElement;
  private readonly body: HTMLElement;
  private lastKey = "";

  constructor(scene: Phaser.Scene) {
    const root = mountHtml(scene, `<div class="panel scoreboard" hidden><div data-board></div></div>`);
    this.panel = $(root, ".scoreboard");
    this.body = $(root, "[data-board]");
  }

  setVisible(visible: boolean): void {
    if (this.panel.hidden === !visible) return;
    this.panel.hidden = !visible;
    this.lastKey = "";
  }

  /** No fim da partida o placar fica mais baixo (o título e o botão do Phaser ficam em volta). */
  setEndScreen(end: boolean): void {
    this.panel.classList.toggle("end", end);
  }

  update(state: MatchState, myId: string): void {
    if (this.panel.hidden) return;
    const teams: Record<string, Hero[]> = { blue: [], red: [] };
    state.players.forEach((h) => teams[h.team]?.push(h));
    const kills: Record<string, number> = { blue: state.killsBlue, red: state.killsRed };
    const html = (["blue", "red"] as const)
      .map(
        (team) => `<section class="board-team ${team}">
          <h3>${TEAM_TITLE[team]} <span>${kills[team]} abates</span></h3>
          <div class="board-row head"><span></span><span>Jogador</span><span>K / D</span><span>Ouro total</span><span>Itens</span></div>
          ${teams[team]!.map((h) => row(h, myId)).join("")}
        </section>`,
      )
      .join("");
    if (html === this.lastKey) return;
    this.lastKey = html;
    this.body.innerHTML = html;
  }
}
