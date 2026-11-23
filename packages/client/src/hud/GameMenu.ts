import type Phaser from "phaser";
import { sfx } from "../audio/sfx";
import type { MatchRoom } from "../net/connection";
import { $, mountHtml } from "../ui/dom";
import type { SurrenderPanel } from "./SurrenderPanel";

/**
 * Menu da partida (Esc no PC; "···" → "Menu da partida" no toque): Continuar, Controles, Configurações,
 * Render-se (com o que falta para liberar) e Sair da partida, que pede confirmação porque o herói fica com um bot até
 * o fim. O jogo continua rodando por trás.
 */
export class GameMenu {
  private readonly panel: HTMLElement;
  private readonly main: HTMLElement;
  private readonly confirm: HTMLElement;
  private readonly surrenderButton: HTMLButtonElement;
  private readonly surrenderHint: HTMLElement;

  constructor(
    scene: Phaser.Scene,
    private readonly room: MatchRoom,
    private readonly surrender: SurrenderPanel,
    /** "Controles": abre a lista do esquema em uso (a mesma do F1). */
    onControls: () => void,
    /** "Configurações": abre o painel de som, controles e tela. */
    onSettings: () => void,
  ) {
    const root = mountHtml(
      scene,
      `<div class="panel narrow game-menu" hidden>
        <div class="shop-head">
          <h2>Menu</h2>
          <button data-close title="Fechar (Esc)">✕</button>
        </div>
        <div class="game-menu-list" data-main>
          <button class="primary" data-close>Continuar</button>
          <button data-controls>Controles · F1</button>
          <button data-settings>Configurações</button>
          <button data-surrender>Render-se</button>
          <p class="hint" data-surrender-hint></p>
          <button data-leave>Sair da partida</button>
        </div>
        <div class="game-menu-list" data-confirm hidden>
          <p>Sair da partida? Um bot fica com o seu herói até o fim.</p>
          <button class="danger" data-leave-yes>Sair</button>
          <button data-leave-no>Voltar</button>
        </div>
      </div>`,
    );
    this.panel = $(root, ".game-menu");
    this.main = $(root, "[data-main]");
    this.confirm = $(root, "[data-confirm]");
    this.surrenderButton = $<HTMLButtonElement>(root, "[data-surrender]");
    this.surrenderHint = $(root, "[data-surrender-hint]");
    this.panel.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.dataset.close !== undefined) this.setOpen(false);
      else if (b.dataset.controls !== undefined) {
        this.setOpen(false);
        onControls();
      } else if (b.dataset.settings !== undefined) {
        this.setOpen(false);
        onSettings();
      } else if (b.dataset.surrender !== undefined) {
        this.surrender.request();
        this.setOpen(false);
      } else if (b.dataset.leave !== undefined) this.showConfirm(true);
      else if (b.dataset.leaveNo !== undefined) this.showConfirm(false);
      else if (b.dataset.leaveYes !== undefined) {
        sfx.play("click");
        // Sair da sala faz a cena da partida voltar ao menu; no servidor, o bot assume o herói.
        void this.room.leave();
      }
    });
    this.panel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") this.setOpen(false);
    });
  }

  get open(): boolean {
    return !this.panel.hidden;
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  setOpen(open: boolean): void {
    if (this.open === open) return;
    sfx.play("click");
    this.panel.hidden = !open;
    this.showConfirm(false);
  }

  /** A cada quadro com o menu aberto: Render-se liberado ou o que falta. `time` = MatchState.time. */
  update(time: number): void {
    if (!this.open) return;
    const blocked = this.surrender.blockedText(time);
    this.surrenderButton.disabled = blocked !== "";
    this.surrenderHint.textContent = blocked ? `Render-se: ${blocked}` : "Todos os jogadores do time precisam concordar";
  }

  private showConfirm(on: boolean): void {
    this.main.hidden = on;
    this.confirm.hidden = !on;
  }
}
