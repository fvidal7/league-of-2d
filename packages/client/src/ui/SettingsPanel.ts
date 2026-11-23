import type Phaser from "phaser";
import { sfx } from "../audio/sfx";
import { CONTROL_SCHEME_LABEL, type ControlScheme } from "../input/controls";
import { isTouchMode } from "../input/touch";
import {
  getSettings,
  HUD_SCALES,
  isControlScheme,
  isHudScale,
  onSettingsChange,
  updateSettings,
  type Settings,
} from "../settings";
import { $, mountHtml } from "./dom";

/** Opções de ligar/desligar: chave da configuração, rótulo e dica. */
type Toggle = { key: "muted" | "quickAttack" | "cameraLock" | "screenShake" | "showPing" | "firstMatchTips"; label: string; title: string };

const SOUND_TOGGLE: Toggle = { key: "muted", label: "Som", title: "Mudo rápido: tecla M" };
const CONTROL_TOGGLES: Toggle[] = [
  { key: "quickAttack", label: "A ataca no cursor (sem clicar)", title: "Apertar A já ataca andando até o cursor" },
  {
    key: "cameraLock",
    label: "Câmera presa no herói",
    title: "A câmera acompanha o herói (arrastar espia e, ao soltar, ela volta; Y liga/desliga na partida)",
  },
];
const SCREEN_TOGGLES: Toggle[] = [
  { key: "screenShake", label: "Tremor de tela", title: "A tela treme nas habilidades de impacto" },
  { key: "showPing", label: "Mostrar o ping", title: "O atraso da conexão no canto da barra do placar" },
  { key: "firstMatchTips", label: "Dicas da primeira partida", title: "O lembrete \"F1: controles\" até terminar a primeira partida" },
];

function toggleRow(t: Toggle): string {
  return `<div class="settings-row" title="${t.title}">
    <span>${t.label}</span>
    <button data-toggle="${t.key}"></button>
  </div>`;
}

function volumeRow(key: "masterVolume" | "sfxVolume" | "musicVolume", label: string): string {
  return `<div class="settings-row">
    <label for="cfg-${key}">${label}</label>
    <span class="settings-volume">
      <input type="range" id="cfg-${key}" data-volume="${key}" min="0" max="100" step="5" />
      <output data-volume-value="${key}"></output>
    </span>
  </div>`;
}

/**
 * Painel de Configurações (HTML): som, controles, tela. Abre no menu inicial e no menu da partida.
 * Cada mudança vale na hora e fica salva (`settings.ts`); só o esquema de controle, trocado no meio
 * da partida, vale a partir da próxima.
 */
export class SettingsPanel {
  private readonly panel: HTMLElement;
  private readonly root: HTMLElement;
  private schemeAtOpen: ControlScheme = getSettings().controlScheme;

  constructor(
    scene: Phaser.Scene,
    private readonly opts: { inMatch: boolean; onClose?: () => void },
  ) {
    const schemes = (Object.keys(CONTROL_SCHEME_LABEL) as ControlScheme[])
      .map((s) => `<button data-scheme="${s}">${CONTROL_SCHEME_LABEL[s]}</button>`)
      .join("");
    const scales = HUD_SCALES.map((s) => `<button data-hud-scale="${s}">${Math.round(s * 100)}%</button>`).join("");
    this.root = mountHtml(
      scene,
      `<div class="panel narrow settings" hidden>
        <div class="shop-head">
          <h2>Configurações</h2>
          <button data-close title="Fechar (Esc)">✕</button>
        </div>
        <h3>Som</h3>
        ${volumeRow("masterVolume", "Volume geral")}
        ${volumeRow("sfxVolume", "Efeitos")}
        ${volumeRow("musicVolume", "Música")}
        ${toggleRow(SOUND_TOGGLE)}
        <div data-controls-box>
          <h3>Controles</h3>
          <div class="controls-options">${schemes}</div>
          <p class="hint" data-scheme-hint hidden>O novo esquema vale a partir da próxima partida.</p>
          <div data-mouse-box>${CONTROL_TOGGLES.map(toggleRow).join("")}</div>
        </div>
        <h3>Tela</h3>
        <div class="settings-row">
          <span>Tamanho do HUD</span>
          <span class="settings-choices">${scales}</span>
        </div>
        ${SCREEN_TOGGLES.map(toggleRow).join("")}
        <button class="primary settings-done" data-close>Pronto</button>
      </div>`,
    );
    this.panel = $(this.root, ".settings");

    this.panel.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      const { toggle, scheme, hudScale } = b.dataset;
      if (b.dataset.close !== undefined) {
        this.setOpen(false);
        return;
      }
      if (toggle) {
        const key = toggle as Toggle["key"];
        updateSettings({ [key]: !getSettings()[key] });
      } else if (isControlScheme(scheme)) updateSettings({ controlScheme: scheme });
      else if (hudScale !== undefined && isHudScale(Number(hudScale))) updateSettings({ hudScale: Number(hudScale) as Settings["hudScale"] });
      else return;
      sfx.play("click");
    });
    this.panel.querySelectorAll<HTMLInputElement>("[data-volume]").forEach((input) => {
      const key = input.dataset.volume as "masterVolume" | "sfxVolume" | "musicVolume";
      input.addEventListener("input", () => updateSettings({ [key]: Number(input.value) / 100 }));
      // Ao soltar: um clique no volume novo, para ouvir como ficou.
      input.addEventListener("change", () => sfx.play("click"));
    });
    // As teclas digitadas aqui (setas no volume) não chegam ao jogo.
    this.panel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") this.setOpen(false);
    });
    // Muda também por fora (M, Y, botão "Som" do toque): o painel acompanha.
    const off = onSettingsChange(() => this.render());
    scene.events.once("shutdown", off);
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
    if (open) {
      this.schemeAtOpen = getSettings().controlScheme;
      this.render();
    }
    this.panel.hidden = !open;
    if (!open) this.opts.onClose?.();
  }

  private render(): void {
    const s = getSettings();
    // No toque não há esquema de mouse/teclado (o toque tem os próprios controles).
    $(this.panel, "[data-controls-box]").hidden = isTouchMode();
    // Ataque rápido e câmera presa são do esquema de mouse (no WASD o A anda e a câmera segue o herói).
    $(this.panel, "[data-mouse-box]").hidden = s.controlScheme !== "mouse";
    $(this.panel, "[data-scheme-hint]").hidden = !this.opts.inMatch || s.controlScheme === this.schemeAtOpen;
    this.panel.querySelectorAll<HTMLButtonElement>("[data-scheme]").forEach((b) =>
      b.classList.toggle("selected", b.dataset.scheme === s.controlScheme),
    );
    this.panel.querySelectorAll<HTMLButtonElement>("[data-hud-scale]").forEach((b) =>
      b.classList.toggle("selected", Number(b.dataset.hudScale) === s.hudScale),
    );
    this.panel.querySelectorAll<HTMLButtonElement>("[data-toggle]").forEach((b) => {
      const key = b.dataset.toggle as Toggle["key"];
      // "Som" é o contrário do mudo.
      const on = key === "muted" ? !s.muted : s[key];
      b.classList.toggle("selected", on);
      b.textContent = on ? "Ligado" : "Desligado";
    });
    this.panel.querySelectorAll<HTMLInputElement>("[data-volume]").forEach((input) => {
      const key = input.dataset.volume as "masterVolume" | "sfxVolume" | "musicVolume";
      const pct = Math.round(s[key] * 100);
      // Não mexe no controle enquanto ele é arrastado (o valor já é o dele).
      if (document.activeElement !== input) input.value = String(pct);
      $(this.panel, `[data-volume-value="${key}"]`).textContent = `${pct}%`;
    });
  }
}
