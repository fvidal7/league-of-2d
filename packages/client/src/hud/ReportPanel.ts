import type Phaser from "phaser";
import { REPORT, REPORT_CATEGORIES, isReportCategory, type ReportCategory } from "@moba/shared";
import { sfx } from "../audio/sfx";
import { sendCommand, sendReport, type MatchRoom } from "../net/connection";
import { $, mountHtml } from "../ui/dom";

/** Largura máxima do print enviado (px); telas maiores são reduzidas. */
const SHOT_MAX_WIDTH = 1280;
const SHOT_QUALITY = 0.72;

/** Tira um print do canvas do jogo (o HTML por cima, como a loja e este painel, não sai). Vazio se falhar. */
function captureScreen(game: Phaser.Game): Promise<string> {
  return new Promise((resolve) => {
    try {
      game.renderer.snapshot((img) => {
        if (!(img instanceof HTMLImageElement)) return resolve("");
        const scale = Math.min(1, SHOT_MAX_WIDTH / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve("");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let url = canvas.toDataURL("image/jpeg", SHOT_QUALITY);
        if (url.length > REPORT.maxScreenshotChars) url = canvas.toDataURL("image/jpeg", 0.45);
        resolve(url.length > REPORT.maxScreenshotChars ? "" : url);
      });
    } catch {
      resolve("");
    }
  });
}

/**
 * Painel "Relatar problema" (tecla F8 ou botão embaixo do placar). Ao abrir, tira um print e avisa o
 * servidor (report:mark) para guardar a partida como está; o jogador escreve o que aconteceu e envia.
 * Tudo fica salvo no servidor para analisar depois. O jogo continua rodando por trás.
 */
export class ReportPanel {
  private readonly panel: HTMLElement;
  private readonly text: HTMLTextAreaElement;
  private readonly shotCheck: HTMLInputElement;
  private readonly shotImg: HTMLImageElement;
  private readonly status: HTMLElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly categoryButtons: HTMLButtonElement[];
  private category: ReportCategory = "bug";
  private screenshot = "";
  private sending = false;
  private closeTimer?: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly room: MatchRoom,
    private readonly clientInfo: () => Record<string, unknown>,
    private readonly notice: (msg: string) => void,
  ) {
    const categories = Object.entries(REPORT_CATEGORIES)
      .map(([id, label]) => `<button data-category="${id}">${label}</button>`)
      .join("");
    const root = mountHtml(
      scene,
      `<div class="panel report" hidden>
        <div class="shop-head">
          <h2>Relatar problema</h2>
          <button data-close title="Fechar (Esc)">✕</button>
        </div>
        <p class="hint">O que deu errado ou incomodou? Junto vão o print e a partida como estava quando você abriu isto.</p>
        <div class="report-categories">${categories}</div>
        <textarea data-text rows="4" maxlength="${REPORT.maxTextLength}"
          placeholder="Ex.: o minion travou na ponte; a Q da Maga não saiu; o Ciclope bate forte demais..."></textarea>
        <label class="report-shot">
          <input type="checkbox" data-shot checked />
          <span>Anexar print da tela</span>
          <img data-shot-img alt="" />
        </label>
        <div class="row">
          <button class="primary" data-send>Enviar</button>
          <button data-close>Cancelar</button>
          <span class="report-status" data-status></span>
        </div>
        <p class="hint">Ctrl+Enter envia · Esc fecha · o jogo continua rodando</p>
      </div>`,
    );
    this.panel = $(root, ".report");
    this.text = $<HTMLTextAreaElement>(root, "[data-text]");
    this.shotCheck = $<HTMLInputElement>(root, "[data-shot]");
    this.shotImg = $<HTMLImageElement>(root, "[data-shot-img]");
    this.status = $(root, "[data-status]");
    this.sendButton = $<HTMLButtonElement>(root, "[data-send]");
    this.categoryButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-category]")];

    this.panel.addEventListener("click", (e) => {
      const target = (e.target as HTMLElement).closest("button");
      if (!target) return;
      if (target.dataset.close !== undefined) this.setOpen(false);
      else if (target.dataset.send !== undefined) void this.send();
      else if (isReportCategory(target.dataset.category)) this.selectCategory(target.dataset.category);
    });
    this.shotCheck.addEventListener("change", () => this.shotImg.classList.toggle("off", !this.shotCheck.checked));
    // As teclas digitadas aqui não chegam no jogo (Q/W/R/B/I/1/S/M/Espaço/Tab têm atalho).
    for (const type of ["keydown", "keyup", "keypress"] as const) {
      this.panel.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type !== "keydown") return;
        if (e.key === "Escape") this.setOpen(false);
        else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void this.send();
      });
    }
    this.selectCategory("bug");
  }

  get open(): boolean {
    return !this.panel.hidden;
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  setOpen(open: boolean): void {
    if (this.open === open) return;
    window.clearTimeout(this.closeTimer);
    sfx.play("click");
    if (!open) {
      this.panel.hidden = true;
      this.text.blur();
      return;
    }
    // Primeiro o print e a marca no servidor, para pegar a tela e a partida de agora.
    sendCommand(this.room, "report:mark", {});
    this.screenshot = "";
    this.shotImg.removeAttribute("src");
    void captureScreen(this.scene.game).then((url) => {
      this.screenshot = url;
      if (url) this.shotImg.src = url;
      this.shotCheck.disabled = !url;
      this.shotCheck.checked = !!url;
      this.shotImg.classList.toggle("off", !url);
    });
    this.status.textContent = "";
    this.status.className = "report-status";
    this.sendButton.disabled = false;
    this.panel.hidden = false;
    this.text.focus();
  }

  private selectCategory(category: ReportCategory): void {
    this.category = category;
    for (const b of this.categoryButtons) b.classList.toggle("selected", b.dataset.category === category);
  }

  private async send(): Promise<void> {
    if (this.sending) return;
    const text = this.text.value.trim();
    if (!text) {
      this.setStatus("Escreva o que aconteceu.", true);
      this.text.focus();
      return;
    }
    this.sending = true;
    this.sendButton.disabled = true;
    this.setStatus("Enviando...", false);
    const result = await sendReport({
      roomId: this.room.roomId,
      sessionId: this.room.sessionId,
      category: this.category,
      text,
      screenshot: this.shotCheck.checked ? this.screenshot : undefined,
      client: this.clientInfo(),
    });
    this.sending = false;
    if (!result.ok) {
      this.sendButton.disabled = false;
      this.setStatus(`Não foi: ${result.error ?? "erro"}`, true);
      return;
    }
    this.text.value = "";
    this.setStatus("Enviado. Valeu!", false);
    this.notice("Relato enviado. Valeu!");
    this.closeTimer = window.setTimeout(() => this.setOpen(false), 700);
  }

  private setStatus(text: string, error: boolean): void {
    this.status.textContent = text;
    this.status.className = error ? "report-status error" : "report-status";
  }
}
