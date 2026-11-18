import Phaser from "phaser";
import { joinAnyMatch } from "../net/connection";

/** Marco 1: conecta no servidor e mostra o sessionId. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create(): void {
    const status = this.add
      .text(16, 16, "Conectando ao servidor...", { fontFamily: "monospace", fontSize: "18px", color: "#ffffff" })
      .setScrollFactor(0);

    const name = `Jogador${Math.floor(Math.random() * 1000)}`;
    joinAnyMatch({ name })
      .then((room) => {
        console.log("Conectado. sessionId:", room.sessionId, "sala:", room.roomId);
        status.setText(`Conectado como ${name}\nsala: ${room.roomId}\nsessionId: ${room.sessionId}`);

        room.onStateChange((state) => {
          const players = [...state.players.values()].map((p) => `${p.name} (${p.team})`);
          status.setText(
            `Conectado como ${name}\nsala: ${room.roomId}\nsessionId: ${room.sessionId}\n\n` +
              `Jogadores: ${players.join(", ")}\nTempo: ${(state.time / 1000).toFixed(1)} s`,
          );
        });

        room.onLeave((code) => {
          status.setText(`Desconectado do servidor (código ${code}).`);
        });
      })
      .catch((err: unknown) => {
        console.error("Falha ao conectar:", err);
        status.setText("Não foi possível conectar ao servidor.\nO servidor está rodando? (pnpm dev)");
      });
  }
}
