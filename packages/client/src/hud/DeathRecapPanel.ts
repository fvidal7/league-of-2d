import type Phaser from "phaser";
import { DEATH_RECAP, type DeathRecap } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { $, escapeHtml, mountHtml } from "../ui/dom";
import { DAMAGE_TYPE_NAME, recapRows, type RecapRow } from "./deathRecapRows";

/** Linhas mostradas; o resto vira "+N outras fontes". */
const MAX_ROWS = 7;

function iconHtml(icon: RecapRow["icon"]): string {
  if ("image" in icon) return icon.image ? `<img src="${icon.image}" alt="" />` : "";
  // Quadro da folha de sprites ampliado até encher o ícone (em %, vale para qualquer tamanho dele).
  const s = icon.sprite;
  const pos = (offset: number, sheet: number) => (sheet > s.frame ? (offset / (sheet - s.frame)) * 100 : 0);
  const style = [
    `background-image:url('${s.src}')`,
    `background-size:${(s.sheetWidth / s.frame) * 100}% ${(s.sheetHeight / s.frame) * 100}%`,
    `background-position:${pos(s.x, s.sheetWidth)}% ${pos(s.y, s.sheetHeight)}%`,
  ].join(";");
  return `<i class="recap-sprite" style="${style}"></i>`;
}

function rowHtml(r: RecapRow): string {
  const hits = r.hits === 1 ? "1 golpe" : `${r.hits} golpes`;
  return `<div class="recap-row">
    <span class="recap-icon">${iconHtml(r.icon)}</span>
    <span class="recap-name"><b class="team-${r.team}">${escapeHtml(r.title)}</b>${r.subtitle ? `<small>${escapeHtml(r.subtitle)}</small>` : ""}</span>
    <span class="recap-bar"><i class="dmg-${r.type}" style="width:${Math.round(r.share * 100)}%"></i></span>
    <span class="recap-amount">${r.amount}<small>${hits} · ${DAMAGE_TYPE_NAME[r.type]}</small></span>
  </div>`;
}

/**
 * Resumo da morte, em HTML por cima do jogo enquanto o herói está morto: quem abateu, quanto falta
 * para renascer e o dano recebido nos últimos segundos, por fonte. O ✕ esconde até a próxima morte.
 */
export class DeathRecapPanel {
  private readonly panel: HTMLElement;
  private readonly header: HTMLElement;
  private readonly body: HTMLElement;
  private recap?: DeathRecap;
  private dismissed = false;
  private lastHeader = "";

  constructor(scene: Phaser.Scene) {
    const root = mountHtml(
      scene,
      `<div class="panel death-recap" hidden>
        <button class="close recap-close" data-close title="Esconder">✕</button>
        <div data-header></div>
        <div data-body></div>
      </div>`,
    );
    this.panel = $(root, ".death-recap");
    this.header = $(root, "[data-header]");
    this.body = $(root, "[data-body]");
    $(root, "[data-close]").addEventListener("click", () => {
      this.dismissed = true;
      this.panel.hidden = true;
    });
  }

  /** Chegou o resumo da morte de agora. */
  set(recap: DeathRecap, state: MatchState, myTeam: string): void {
    this.recap = recap;
    this.dismissed = false;
    this.lastHeader = "";
    const rows = recapRows(recap, state, myTeam);
    const extra = rows.length - MAX_ROWS;
    this.body.innerHTML =
      rows.length === 0
        ? `<p class="recap-empty">Nenhum dano registrado.</p>`
        : rows.slice(0, MAX_ROWS).map(rowHtml).join("") + (extra > 0 ? `<p class="recap-more">+${extra} outras fontes</p>` : "");
  }

  /** Herói vivo de novo: esquece o resumo. */
  clear(): void {
    this.recap = undefined;
    this.panel.hidden = true;
  }

  /** O painel está na tela (aí o texto de morte do Phaser some, porque ele já mostra tudo). */
  get shown(): boolean {
    return !this.panel.hidden;
  }

  /**
   * `visible`: morto e sem outro painel (loja, placar) na frente. `watchHint`: como levar a câmera
   * aos aliados vivos ("" quando não há nenhum).
   */
  update(visible: boolean, killedBy: string, respawnSeconds: number, watchHint = ""): void {
    const show = visible && !!this.recap && !this.dismissed;
    if (this.panel.hidden === show) this.panel.hidden = !show;
    if (!show || !this.recap) return;
    const by = killedBy ? `Abatido por <b class="recap-killer">${escapeHtml(killedBy)}</b> · ` : "";
    const html = `<h3>Você morreu</h3>
      <p class="recap-summary">${by}Renasce em <b>${respawnSeconds} s</b></p>
      <p class="recap-summary">${this.recap.total} de dano nos últimos ${DEATH_RECAP.windowSeconds} s</p>${
        watchHint ? `<p class="recap-summary recap-watch">${escapeHtml(watchHint)}</p>` : ""
      }`;
    if (html === this.lastHeader) return;
    this.lastHeader = html;
    this.header.innerHTML = html;
  }
}
