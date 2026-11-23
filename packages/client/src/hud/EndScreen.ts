import type Phaser from "phaser";
import {
  HEROES,
  ITEMS,
  SHOP,
  isItemId,
  matchHighlights,
  type HeroType,
  type MatchSummary,
  type MatchSummaryPlayer,
} from "@moba/shared";
import { $, escapeHtml, mountHtml } from "../ui/dom";
import { clock } from "../ui/howToPlay";
import { COIN_ICON, heroFace, itemIcon } from "../ui/icons";
import { endReasonText, shortNumber } from "./endScreenText";

const TEAM_TITLE: Record<string, string> = { blue: "Time azul", red: "Time vermelho" };

function heroName(heroType: string): string {
  return HEROES[heroType as HeroType]?.displayName ?? heroType;
}

function playerName(p: MatchSummaryPlayer): string {
  return `${escapeHtml(p.name)}${p.left ? " (saiu)" : ""}`;
}

function itemCells(items: readonly string[]): string {
  const cells: string[] = [];
  for (let i = 0; i < SHOP.slots; i++) {
    const id = items[i];
    cells.push(
      id && isItemId(id)
        ? `<span class="cell small" title="${ITEMS[id].name}"><img src="${itemIcon(id)}" alt="" /></span>`
        : `<span class="cell small empty"></span>`,
    );
  }
  return cells.join("");
}

function row(p: MatchSummaryPlayer, myId: string): string {
  return `<div class="end-row${p.id === myId ? " me" : ""}">
    <span class="board-face"><img src="${heroFace(p.heroType)}" alt="" /><b>${p.level}</b></span>
    <span class="board-name">${playerName(p)}<small>${heroName(p.heroType)}</small></span>
    <span>${p.kills}/${p.deaths}/${p.assists}</span>
    <span>${shortNumber(p.damageToHeroes)}</span>
    <span>${shortNumber(p.damageTaken)}</span>
    <span>${shortNumber(p.healShield)}</span>
    <span>${p.cs}</span>
    <span class="board-gold"><img class="coin" src="${COIN_ICON}" alt="" />${shortNumber(p.netWorth)}</span>
    <span class="board-items">${itemCells(p.items)}</span>
  </div>`;
}

const HEAD = `<div class="end-row head">
  <span></span><span>Jogador</span><span>K / D / A</span>
  <span title="Dano em heróis inimigos">Dano</span>
  <span title="Dano que levou (vida e escudo)">Recebido</span>
  <span title="Cura e escudo dados aos aliados">Cura/escudo</span>
  <span title="Últimos golpes em minions e monstros">Minions</span>
  <span>Ouro</span><span>Itens</span>
</div>`;

/**
 * Tela de fim da partida (HTML): Vitória ou Derrota com o motivo e a duração, os destaques (o melhor
 * em abates, dano, cura e escudo, ouro e minions) e a tabela de cada time, com os números que o
 * servidor manda no `matchEnd`. Até ele chegar, só o título.
 */
export class EndScreen {
  private readonly panel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly highlights: HTMLElement;
  private readonly table: HTMLElement;
  private readonly again: HTMLButtonElement;
  private readonly wait: HTMLElement;
  private summary: MatchSummary | null = null;
  private rendered = "";

  /** `onAgain`: o dono pediu para jogar de novo (o servidor volta a sala para o lobby). */
  constructor(scene: Phaser.Scene, onMenu: () => void, onAgain: () => void) {
    const root = mountHtml(
      scene,
      `<div class="panel end-screen" hidden>
        <h1 data-title></h1>
        <p class="end-sub" data-sub></p>
        <div class="end-highlights" data-highlights></div>
        <div class="end-table" data-table></div>
        <div class="end-actions">
          <button class="primary" data-again hidden title="A sala volta para o lobby com o mesmo código">Jogar de novo</button>
          <span class="hint end-wait" data-wait hidden>Esperando o dono da sala jogar de novo</span>
          <button data-menu>Voltar ao menu</button>
        </div>
      </div>`,
    );
    this.panel = $(root, ".end-screen");
    this.title = $(root, "[data-title]");
    this.sub = $(root, "[data-sub]");
    this.highlights = $(root, "[data-highlights]");
    this.table = $(root, "[data-table]");
    this.again = $<HTMLButtonElement>(root, "[data-again]");
    this.wait = $(root, "[data-wait]");
    $(root, "[data-menu]").addEventListener("click", onMenu);
    this.again.addEventListener("click", () => {
      // Um clique só: a resposta é a sala voltando para o lobby.
      this.again.disabled = true;
      onAgain();
    });
  }

  get visible(): boolean {
    return !this.panel.hidden;
  }

  get hasSummary(): boolean {
    return this.summary !== null;
  }

  setSummary(summary: MatchSummary): void {
    this.summary = summary;
    this.rendered = "";
  }

  setVisible(visible: boolean): void {
    this.panel.hidden = !visible;
  }

  /**
   * `won`: o lado de quem vê (do estado, para o título sair antes do resumo chegar). `host`: é o dono
   * da sala (só ele aperta "Jogar de novo"; os outros esperam ou saem).
   */
  update(won: boolean, myId: string, host: boolean): void {
    if (this.panel.hidden) return;
    const s = this.summary;
    const key = `${won}|${myId}|${host}|${s ? "s" : ""}`;
    if (key === this.rendered) return;
    this.rendered = key;
    this.again.hidden = !host;
    this.wait.hidden = host;
    this.title.textContent = won ? "Vitória!" : "Derrota";
    this.title.className = won ? "won" : "lost";
    if (!s) {
      this.sub.textContent = "";
      this.highlights.innerHTML = "";
      this.table.innerHTML = `<p class="hint">Carregando as estatísticas...</p>`;
      return;
    }
    const reason = endReasonText(s, won);
    this.sub.textContent = `${reason ? `${reason} · ` : ""}Duração ${clock(s.durationMs / 1000)}`;
    const byId = new Map(s.players.map((p) => [p.id, p]));
    this.highlights.innerHTML = matchHighlights(s)
      .map((h) => {
        const p = byId.get(h.playerId)!;
        const value = h.kind === "kills" || h.kind === "cs" ? String(h.value) : shortNumber(h.value);
        return `<div class="end-highlight ${p.team}${p.id === myId ? " me" : ""}">
          <small>${h.label}</small>
          <img src="${heroFace(p.heroType)}" alt="" />
          <span class="end-hl-name">${playerName(p)}</span>
          <b>${value}</b>
        </div>`;
      })
      .join("");
    const kills: Record<string, number> = { blue: s.killsBlue, red: s.killsRed };
    // O time de quem vê primeiro.
    const me = byId.get(myId);
    const order = me?.team === "red" ? (["red", "blue"] as const) : (["blue", "red"] as const);
    this.table.innerHTML = order
      .map((team) => {
        const players = s.players.filter((p) => p.team === team);
        const result = s.winner === team ? "vitória" : s.winner ? "derrota" : "";
        return `<section class="board-team ${team}">
          <h3>${TEAM_TITLE[team]} <span>${kills[team]} abates${result ? ` · ${result}` : ""}</span></h3>
          <div class="end-rows">${HEAD}${players.map((p) => row(p, myId)).join("")}</div>
        </section>`;
      })
      .join("");
  }
}
