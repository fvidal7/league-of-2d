import Phaser from "phaser";
import { music } from "../audio/music";
import { sfx } from "../audio/sfx";
import { createAnimations, preloadAssets } from "../gfx/assets";
import { buildTerrainTexture } from "../gfx/terrain";
import { reconnectSaved } from "../net/connection";
import { isTouchMode } from "../input/touch";
import { UI_FONT } from "../theme";
import { $, escapeHtml, mountHtml } from "../ui/dom";
import { randomTip } from "../ui/tips";
import { enterRoom } from "./routing";

/**
 * Carrega sprites, tilesets e sons (com a tela de carregamento: nome do jogo, barra e uma dica) e decide
 * a primeira tela: volta para a sala desta aba ou abre o menu.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  preload(): void {
    // Em HTML, como o menu: a fonte pixelada entra sozinha quando chega (o canvas teria de esperar por ela).
    const root = mountHtml(
      this,
      `<div class="panel narrow loading">
        <h1>League of 2D</h1>
        <div class="loading-bar"><div data-fill></div></div>
        <p class="loading-status" data-status>Carregando... 0%</p>
        <p class="loading-tip"><b>Dica:</b> ${escapeHtml(randomTip(isTouchMode()))}</p>
      </div>`,
    );
    const fill = $(root, "[data-fill]");
    const status = $(root, "[data-status]");
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => {
      fill.style.width = `${Math.round(p * 100)}%`;
      status.textContent = `Carregando... ${Math.round(p * 100)}%`;
    });
    this.load.once(Phaser.Loader.Events.COMPLETE, () => (status.textContent = "Entrando..."));
    preloadAssets(this);
  }

  create(): void {
    createAnimations(this);
    buildTerrainTexture(this);
    sfx.attach(this.sound);
    music.attach(this.sound);

    // Os textos do Phaser usam a fonte pixelada: ela precisa estar carregada antes de qualquer cena desenhar.
    // O texto de teste tem letra e algarismo: os algarismos vêm de outro arquivo (unicode-range).
    const fontReady = document.fonts.load(`16px ${UI_FONT}`, "Aa0").catch(() => undefined);
    void Promise.all([reconnectSaved(), fontReady]).then(([room]) => {
      if (room) {
        console.log("Reconectado à sala", room.roomId);
        // Espera o primeiro estado para saber se é lobby ou partida.
        enterRoom(this, room);
      } else {
        this.scene.start("Menu");
      }
    });
  }
}
