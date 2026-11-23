import type Phaser from "phaser";
import { HEROES, type HeroType } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { sfx } from "../audio/sfx";
import { $, mountHtml } from "../ui/dom";
import { heroSheetHtml } from "../ui/heroInfo";

/**
 * Ficha do herói no toque (tocar no retrato do quadro): passiva e Q/W/R com os números de agora,
 * os mesmos das dicas do PC. O jogo continua por trás; fecha no ✕ ou tocando no retrato de novo.
 */
export class HeroSheetPanel {
  private readonly panel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private html = "";

  constructor(scene: Phaser.Scene) {
    const root = mountHtml(
      scene,
      `<div class="panel narrow hero-sheet" hidden>
        <div class="shop-head">
          <h2 data-title></h2>
          <button data-close title="Fechar">✕</button>
        </div>
        <div class="hero-sheet-body" data-body></div>
      </div>`,
    );
    this.panel = $(root, ".hero-sheet");
    this.title = $(root, "[data-title]");
    this.body = $(root, "[data-body]");
    $(root, "[data-close]").addEventListener("click", () => this.setOpen(false));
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
  }

  /** Aberta, refaz a ficha quando o nível ou os itens mudam. */
  update(me: Hero): void {
    if (!this.open) return;
    const html = heroSheetHtml(me);
    if (html === this.html) return;
    this.html = html;
    this.title.textContent = HEROES[me.heroType as HeroType]?.displayName ?? me.heroType;
    this.body.innerHTML = html;
  }
}
