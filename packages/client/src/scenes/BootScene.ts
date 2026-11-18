import Phaser from "phaser";
import { createPlaceholderTileset } from "../gfx/placeholderTileset";
import { reconnectSaved } from "../net/connection";
import { UI_FONT } from "../theme";
import { enterRoom } from "./routing";

export const TILESET_TEXTURE = "tiles";

/** Prepara as texturas e decide a primeira tela: volta para a sala desta aba ou abre o menu. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create(): void {
    createPlaceholderTileset(this, TILESET_TEXTURE);
    this.add.text(16, 16, "Carregando...", { fontFamily: UI_FONT, fontSize: "18px", color: "#ffffff" });

    void reconnectSaved().then((room) => {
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
