import type Phaser from "phaser";
import { $, mountHtml } from "../ui/dom";

/** Retângulo na tela (px), de onde a dica sai. */
export interface TipAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Folga entre a dica e o que ela descreve, e da borda da tela. */
const GAP = 8;

/**
 * Dica em HTML do HUD do PC (passar o mouse em Q/W/R, no retrato e nos itens): aparece acima do que
 * descreve (abaixo, se não couber) e não pega o mouse.
 */
export class HudTip {
  private readonly el: HTMLElement;
  private html = "";
  private anchor?: TipAnchor;

  constructor(scene: Phaser.Scene) {
    const root = mountHtml(scene, `<div class="panel hud-tip" hidden></div>`);
    this.el = $(root, ".hud-tip");
  }

  get shown(): boolean {
    return !this.el.hidden;
  }

  /** Mostra (ou atualiza) a dica; só mexe no HTML quando ele muda. */
  show(html: string, anchor: TipAnchor): void {
    const changed = html !== this.html;
    if (changed) {
      this.html = html;
      this.el.innerHTML = html;
    }
    const moved = !this.anchor || this.anchor.x !== anchor.x || this.anchor.y !== anchor.y || this.el.hidden;
    this.el.hidden = false;
    if (!changed && !moved) return;
    this.anchor = anchor;
    this.place(anchor);
  }

  hide(): void {
    this.el.hidden = true;
    this.anchor = undefined;
  }

  private place(a: TipAnchor): void {
    const { offsetWidth: w, offsetHeight: h } = this.el;
    const left = Math.min(Math.max(GAP, a.x + a.width / 2 - w / 2), window.innerWidth - w - GAP);
    const above = a.y - GAP - h;
    const top = above >= GAP ? above : Math.min(a.y + a.height + GAP, window.innerHeight - h - GAP);
    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.top = `${Math.round(top)}px`;
  }
}
