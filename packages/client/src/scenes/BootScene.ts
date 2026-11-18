import Phaser from "phaser";
import type { Team } from "@moba/shared";
import { createPlaceholderTileset } from "../gfx/placeholderTileset";
import { joinAnyMatch } from "../net/connection";
import { UI_FONT } from "../theme";

export const TILESET_TEXTURE = "tiles";

const TEAM_FROM_URL: Record<string, Team | undefined> = { azul: "blue", vermelho: "red" };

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

    // Provisório até o lobby (marco 8): nome, herói e time pela URL, ex.: ?nome=Ana&heroi=maga&time=azul
    const params = new URLSearchParams(window.location.search);
    const name = params.get("nome") ?? `Jogador${Math.floor(Math.random() * 1000)}`;
    const heroType = params.get("heroi") ?? undefined;
    const team = TEAM_FROM_URL[params.get("time") ?? ""];

    joinAnyMatch({ name, heroType, team })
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
