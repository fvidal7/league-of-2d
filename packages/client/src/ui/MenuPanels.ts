import type Phaser from "phaser";
import { sfx } from "../audio/sfx";
import { controlsHelp } from "../hud/ControlsPanel";
import { isTouchMode } from "../input/touch";
import { $, mountHtml } from "./dom";
import { howToPlaySections, type HowToSection } from "./howToPlay";

/**
 * Painel do menu inicial que abre no lugar do menu (Como jogar, Créditos): título, ✕ e conteúdo.
 * Esc fecha (pela `MenuScene`).
 */
abstract class MenuPanel {
  protected readonly panel: HTMLElement;

  constructor(
    scene: Phaser.Scene,
    cls: string,
    title: string,
    body: string,
    private readonly onClose: () => void,
  ) {
    const root = mountHtml(
      scene,
      `<div class="panel ${cls}" hidden>
        <div class="shop-head">
          <h2>${title}</h2>
          <button data-close title="Fechar (Esc)">✕</button>
        </div>
        ${body}
        <button class="settings-done" data-close>Voltar</button>
      </div>`,
    );
    this.panel = $(root, ".panel");
    this.panel.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => this.setOpen(false)));
  }

  get open(): boolean {
    return !this.panel.hidden;
  }

  setOpen(open: boolean): void {
    if (this.open === open) return;
    sfx.play("click");
    if (open) this.render();
    this.panel.hidden = !open;
    if (open) this.panel.scrollTop = 0;
    else this.onClose();
  }

  protected render(): void {}
}

/** Como jogar: abas Objetivo, Mapa, Controles (do esquema em uso) e Dicas (do aparelho). */
export class HowToPlayPanel extends MenuPanel {
  private tab: HowToSection["id"] = "objetivo";
  private readonly tabs: HTMLElement;
  private readonly content: HTMLElement;

  constructor(scene: Phaser.Scene, onClose: () => void) {
    super(scene, "howto", "Como jogar", `<div class="controls-options" data-tabs></div><div class="howto-body" data-content></div>`, onClose);
    this.tabs = $(this.panel, "[data-tabs]");
    this.content = $(this.panel, "[data-content]");
    this.tabs.addEventListener("click", (e) => {
      const id = (e.target as HTMLElement).closest<HTMLButtonElement>("button")?.dataset.tab;
      if (!id || id === this.tab) return;
      sfx.play("click");
      this.tab = id as HowToSection["id"];
      this.render();
    });
  }

  /** Refeito a cada abertura: o esquema de controle pode ter mudado nas Configurações. */
  protected override render(): void {
    const sections = howToPlaySections(isTouchMode(), controlsHelp());
    this.tabs.innerHTML = sections
      .map((s) => `<button data-tab="${s.id}" class="${s.id === this.tab ? "selected" : ""}">${s.title}</button>`)
      .join("");
    this.content.innerHTML = sections.find((s) => s.id === this.tab)?.html ?? "";
  }
}

const CREDITS_HTML = `<div class="credits">
  <h3>Jogo</h3>
  <p>Feito por <b>Felipe Vidal</b>, para jogar com os amigos.</p>
  <h3>Arte, sons e música</h3>
  <p><b>Ninja Adventure Asset Pack</b>, de Pixel-boy e AAA. Licença CC0 (domínio público).<br />
    <a href="https://pixel-boy.itch.io/ninja-adventure-asset-pack" target="_blank" rel="noopener">pixel-boy.itch.io</a></p>
  <h3>Fonte</h3>
  <p><b>Pixelify Sans</b>, dos autores do projeto Pixelify Sans. Licença SIL Open Font License 1.1.<br />
    <a href="https://github.com/eifetx/Pixelify-Sans" target="_blank" rel="noopener">github.com/eifetx/Pixelify-Sans</a></p>
  <h3>Feito com</h3>
  <p>Phaser, Colyseus, TypeScript e Vite.</p>
</div>`;

/** Créditos: quem fez o jogo, os assets e a fonte. */
export class CreditsPanel extends MenuPanel {
  constructor(scene: Phaser.Scene, onClose: () => void) {
    super(scene, "narrow credits-panel", "Créditos", CREDITS_HTML, onClose);
  }
}
