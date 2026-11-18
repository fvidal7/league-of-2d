import Phaser from "phaser";
import type { CameraController } from "../camera/CameraController";
import type { MatchRoom } from "../net/connection";
import { UI_FONT } from "../theme";

/** HUD numa cena própria, com câmera sem zoom, por cima da partida. Provisório até o marco 9. */
export class HudScene extends Phaser.Scene {
  private room!: MatchRoom;
  private camera!: CameraController;
  private info!: Phaser.GameObjects.Text;
  private score!: Phaser.GameObjects.Text;
  private self!: Phaser.GameObjects.Text;
  private death!: Phaser.GameObjects.Text;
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
    this.score = this.add
      .text(0, 10, "", { ...style, fontSize: "18px" })
      .setStroke("#000000", 4)
      .setOrigin(0.5, 0);
    this.self = this.add.text(12, 0, "", style).setStroke("#000000", 3).setOrigin(0, 1);
    this.death = this.add
      .text(0, 0, "", { ...style, fontSize: "28px", color: "#ff6b6b", align: "center" })
      .setStroke("#000000", 5)
      .setOrigin(0.5);
    this.help = this.add
      .text(
        12,
        0,
        "Botão direito: mover/atacar   S: parar   Arrastar: câmera   Scroll: zoom   Espaço: centralizar",
        style,
      )
      .setStroke("#000000", 3)
      .setOrigin(0, 1);
    this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.layout());
  }

  override update(): void {
    const state = this.room.state;
    if (!state.players) return;
    const seconds = Math.floor(state.time / 1000);
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    this.info.setText(
      `Sala ${this.room.roomId}   ${state.players.size} jogador(es)   zoom ${this.camera.zoom.toFixed(2)}×`,
    );
    this.score.setText(`Azul ${state.killsBlue}  ×  ${state.killsRed} Vermelho     ${clock}`);

    const me = state.players.get(this.room.sessionId);
    if (!me) return;
    this.self.setText(
      `${me.name} (${me.heroType})   HP ${Math.ceil(me.hp)}/${me.maxHp}   Mana ${Math.floor(me.mana)}/${me.maxMana}` +
        `   Nível ${me.level}   Ouro ${me.gold}   K/D ${me.kills}/${me.deaths}`,
    );
    if (me.dead) {
      const left = Math.max(0, Math.ceil((me.respawnAt - state.time) / 1000));
      this.death.setText(`Você morreu\nRenasce em ${left} s`).setVisible(true);
    } else {
      this.death.setVisible(false);
    }
  }

  private layout(): void {
    const { width, height } = this.scale;
    this.score.setX(width / 2);
    this.death.setPosition(width / 2, height / 2);
    this.self.setY(height - 32);
    this.help.setY(height - 10);
  }
}
