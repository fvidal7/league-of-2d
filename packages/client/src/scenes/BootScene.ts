import Phaser from "phaser";
import { createPlaceholderTileset } from "../gfx/placeholderTileset";
import { joinAnyMatch } from "../net/connection";
import { UI_FONT } from "../theme";

export const TILESET_TEXTURE = "tiles";

/** Prepara as texturas, conecta ao servidor e abre a partida. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create(): void {
    createPlaceholderTileset(this, TILESET_TEXTURE);

    const status = this.add.text(16, 16, "Conectando ao servidor...", {
      fontFamily: UI_FONT,
      fontSize: "18px",
      color: "#ffffff",
    });

    const name = `Jogador${Math.floor(Math.random() * 1000)}`;
    joinAnyMatch({ name })
      .then((room) => {
        console.log("Conectado. sessionId:", room.sessionId, "sala:", room.roomId);
        this.scene.start("Match", { room });
      })
      .catch((err: unknown) => {
        console.error("Falha ao conectar:", err);
        status.setText("Não foi possível conectar ao servidor.\nO servidor está rodando? (pnpm dev)");
      });
  }
}
