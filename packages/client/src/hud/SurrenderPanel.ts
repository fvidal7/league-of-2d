import type Phaser from "phaser";
import { SURRENDER, type ServerEvents, type Team } from "@moba/shared";
import { sfx } from "../audio/sfx";
import { sendCommand, type MatchRoom } from "../net/connection";
import { $, mountHtml } from "../ui/dom";
import { clock } from "./names";

type SurrenderEvent = ServerEvents["surrender"];

/**
 * Votação para se render do time (só o time que vota recebe os eventos): painel no topo com o placar
 * da votação, o tempo correndo e Sim/Não para quem ainda não votou. Também guarda quando dá para
 * abrir outra (o menu Esc mostra).
 */
export class SurrenderPanel {
  private readonly panel: HTMLElement;
  private readonly count: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly buttons: HTMLElement;
  /** Votação aberta agora (do meu time), ou undefined. */
  private vote?: SurrenderEvent;
  /** A partir de quando (MatchState.time) o meu time pode abrir outra votação. */
  private cooldownUntil = 0;

  constructor(
    scene: Phaser.Scene,
    private readonly room: MatchRoom,
  ) {
    const root = mountHtml(
      scene,
      `<div class="panel surrender-vote" hidden>
        <span class="surrender-title">Render-se?</span>
        <span data-count></span>
        <span class="surrender-clock" data-clock></span>
        <span class="surrender-buttons" data-buttons>
          <button class="primary" data-yes>Sim</button>
          <button data-no>Não</button>
        </span>
      </div>`,
    );
    this.panel = $(root, ".surrender-vote");
    this.count = $(root, "[data-count]");
    this.clockEl = $(root, "[data-clock]");
    this.buttons = $(root, "[data-buttons]");
    this.panel.addEventListener("click", (e) => {
      const target = (e.target as HTMLElement).closest("button");
      if (!target) return;
      sfx.play("click");
      this.cast(target.dataset.yes !== undefined);
    });
  }

  /** Abre a votação (o pedido já conta como o meu "sim"). */
  request(): void {
    sendCommand(this.room, "surrender", { yes: true });
  }

  /** Vota na que está aberta (se ainda não votei). */
  cast(yes: boolean): void {
    if (!this.vote || this.voted) return;
    sendCommand(this.room, "surrender", { yes });
    // Some na hora; o evento seguinte confirma.
    this.buttons.hidden = true;
  }

  get voting(): boolean {
    return !!this.vote;
  }

  private get voted(): boolean {
    return !!this.vote && this.vote.yesIds.includes(this.room.sessionId);
  }

  /**
   * Por que não dá para pedir agora, com o tempo que falta ("" = dá). `time` = MatchState.time.
   * Só o que o cliente sabe: tempo mínimo, intervalo e votação aberta (o servidor confere o resto).
   */
  blockedText(time: number): string {
    if (this.vote) return "votação em andamento";
    const minAt = SURRENDER.minMinutes * 60_000;
    if (time < minAt) return `libera em ${clock(minAt - time)}`;
    if (time < this.cooldownUntil) return `de novo em ${clock(this.cooldownUntil - time)}`;
    return "";
  }

  /** Evento do servidor. Devolve o aviso a mostrar (ou ""). */
  onEvent(e: SurrenderEvent, myTeam: Team | string, nameOf: (id: string) => string): string {
    if (e.team !== myTeam) return "";
    this.cooldownUntil = e.cooldownUntil;
    if (e.action === "passed" || e.action === "failed") {
      this.vote = undefined;
      this.panel.hidden = true;
      return e.action === "failed" ? "A votação para se render não passou" : "";
    }
    this.vote = e;
    this.panel.hidden = false;
    this.buttons.hidden = this.voted;
    this.count.textContent = `${e.yesIds.length}/${e.needed} a favor`;
    if (e.action === "start" && e.heroId !== this.room.sessionId) return `${nameOf(e.heroId)} quer se render: vote no topo da tela`;
    return "";
  }

  /** A cada quadro: o tempo que falta. */
  update(time: number, ended: boolean): void {
    if (ended && this.vote) {
      this.vote = undefined;
      this.panel.hidden = true;
    }
    if (!this.vote) return;
    this.clockEl.textContent = clock(Math.max(0, this.vote.endsAt - time));
  }
}
