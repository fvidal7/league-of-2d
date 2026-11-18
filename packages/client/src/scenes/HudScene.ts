import Phaser from "phaser";
import type { CameraController } from "../camera/CameraController";
import type { MatchRoom } from "../net/connection";
import { UI_FONT } from "../theme";

/** HUD numa cena própria, com câmera sem zoom, por cima da partida. */
export class HudScene extends Phaser.Scene {
  private room!: MatchRoom;
  private camera!: CameraController;
  private info!: Phaser.GameObjects.Text;
  private help!: Phaser.GameObjects.Text;

  constructor() {
    super("Hud");
  }

  init(data: { room: MatchRoom; camera: CameraController }): void {
    this.room = data.room;
    this.camera = data.camera;
  }

  create(): void {
    const style = { fontFamily: UI_FONT, fontSize: "14px", color: "#ffffff" };
    this.info = this.add.text(12, 10, "", style).setStroke("#000000", 3);
    this.help = this.add
      .text(12, 0, "Arrastar: mover câmera   Scroll: zoom   Espaço: centralizar   Botão direito: mover", style)
      .setStroke("#000000", 3)
      .setOrigin(0, 1);
    this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.layout());
  }

  override update(): void {
    const state = this.room.state;
    const seconds = Math.floor(state.time / 1000);
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    this.info.setText(
      `Sala ${this.room.roomId}   ${clock}   ${state.players.size} jogador(es)   zoom ${this.camera.zoom.toFixed(2)}×`,
    );
  }

  private layout(): void {
    this.help.setY(this.scale.height - 10);
  }
}
