import Phaser from "phaser";
import { sfx } from "../audio/sfx";
import { createAnimations, preloadAssets } from "../gfx/assets";
import { buildTerrainTexture } from "../gfx/terrain";
import { reconnectSaved } from "../net/connection";
import { UI_FONT } from "../theme";
import { enterRoom } from "./routing";

/** Carrega sprites, tilesets e sons e decide a primeira tela: volta para a sala desta aba ou abre o menu. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  preload(): void {
    const text = this.add.text(16, 16, "Carregando...", { fontFamily: UI_FONT, fontSize: "18px", color: "#ffffff" });
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => text.setText(`Carregando... ${Math.round(p * 100)}%`));
    preloadAssets(this);
  }

  create(): void {
    createAnimations(this);
    buildTerrainTexture(this);
    sfx.attach(this.sound);

    // Os textos do Phaser usam a fonte pixelada: ela precisa estar carregada antes de qualquer cena desenhar.
    const fontReady = document.fonts.load(`16px ${UI_FONT}`).catch(() => undefined);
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
