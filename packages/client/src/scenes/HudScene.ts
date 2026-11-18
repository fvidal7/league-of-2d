import Phaser from "phaser";
import { HEROES, Q_NAME, XP, qBlockedReason, type HeroType } from "@moba/shared";
import type { CameraController } from "../camera/CameraController";
import type { MatchRoom } from "../net/connection";
import { UI_FONT } from "../theme";

/** Evento do jogo para mostrar um aviso curto no HUD (ex.: "Sem mana"). */
export const HUD_NOTICE = "hud:notice";

const Q_SIZE = 52;

/** HUD numa cena própria, com câmera sem zoom, por cima da partida. Provisório até o marco 9. */
export class HudScene extends Phaser.Scene {
  private room!: MatchRoom;
  private camera!: CameraController;
  private info!: Phaser.GameObjects.Text;
  private score!: Phaser.GameObjects.Text;
  private self!: Phaser.GameObjects.Text;
  private death!: Phaser.GameObjects.Text;
  private help!: Phaser.GameObjects.Text;
  private endTitle!: Phaser.GameObjects.Text;
  private endButton!: Phaser.GameObjects.Text;
  private qBox!: Phaser.GameObjects.Container;
  private qGfx!: Phaser.GameObjects.Graphics;
  private qTimer!: Phaser.GameObjects.Text;
  private qLabel!: Phaser.GameObjects.Text;
  private notice!: Phaser.GameObjects.Text;
  private noticeTween?: Phaser.Tweens.Tween;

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
        "Botão direito: mover/atacar   Q: skill no cursor   S: parar   Arrastar: câmera   Scroll: zoom   Espaço: centralizar",
        style,
      )
      .setStroke("#000000", 3)
      .setOrigin(0, 1);

    this.endTitle = this.add
      .text(0, 0, "", { ...style, fontSize: "56px", align: "center" })
      .setStroke("#000000", 8)
      .setOrigin(0.5)
      .setVisible(false);
    this.endButton = this.add
      .text(0, 0, "  Voltar ao menu  ", { ...style, fontSize: "22px", backgroundColor: "#2d3c63" })
      .setPadding(8)
      .setOrigin(0.5)
      .setVisible(false)
      .setInteractive({ useHandCursor: true })
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
        // Sair da sala faz a cena da partida voltar ao menu.
        void this.room.leave();
      });

    this.createQIcon(style);
    this.notice = this.add
      .text(0, 0, "", { ...style, fontSize: "18px", color: "#ffd84a" })
      .setStroke("#000000", 4)
      .setOrigin(0.5)
      .setAlpha(0);
    const onNotice = (text: string, holdMs?: number) => this.showNotice(text, holdMs);
    this.game.events.on(HUD_NOTICE, onNotice);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(HUD_NOTICE, onNotice));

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
        `   Nível ${me.level}${me.level < XP.maxLevel ? ` (XP ${Math.floor(me.xp)}/${XP.perLevel})` : " (máx.)"}` +
        `   Ouro ${me.gold}   K/D ${me.kills}/${me.deaths}`,
    );
    this.updateQIcon(me, state.time);
    if (state.phase === "ended") {
      const won = state.winner === me.team;
      this.endTitle.setText(won ? "Vitória!" : "Derrota").setColor(won ? "#7dff7d" : "#ff6b6b").setVisible(true);
      this.endButton.setVisible(true);
      this.death.setVisible(false);
      return;
    }
    if (me.dead) {
      const left = Math.max(0, Math.ceil((me.respawnAt - state.time) / 1000));
      this.death.setText(`Você morreu\nRenasce em ${left} s`).setVisible(true);
    } else {
      this.death.setVisible(false);
    }
  }

  private createQIcon(style: Phaser.Types.GameObjects.Text.TextStyle): void {
    this.qGfx = this.add.graphics();
    const letter = this.add.text(0, -6, "Q", { ...style, fontSize: "22px" }).setOrigin(0.5).setStroke("#000000", 4);
    this.qTimer = this.add
      .text(0, 12, "", { ...style, fontSize: "13px", color: "#ffd84a" })
      .setOrigin(0.5)
      .setStroke("#000000", 3);
    this.qLabel = this.add
      .text(0, -Q_SIZE / 2 - 4, "", { ...style, fontSize: "12px" })
      .setOrigin(0.5, 1)
      .setStroke("#000000", 3);
    this.qBox = this.add.container(0, 0, [this.qGfx, letter, this.qTimer, this.qLabel]);
  }

  /** Ícone da Q: escurece de cima para baixo conforme a recarga e fica avermelhado sem mana. */
  private updateQIcon(
    me: { heroType: string; dead: boolean; mana: number; qReadyAt: number },
    time: number,
  ): void {
    const q = HEROES[me.heroType as HeroType]?.q;
    if (!q) return;
    const blocked = qBlockedReason(me, time);
    const left = Math.max(0, me.qReadyAt - time);
    const half = Q_SIZE / 2;
    const g = this.qGfx;
    g.clear();
    g.fillStyle(blocked === "mana" ? 0x5a2430 : 0x2d3c63).fillRect(-half, -half, Q_SIZE, Q_SIZE);
    if (left > 0) {
      const frac = Math.min(1, left / (q.cooldownSeconds * 1000));
      g.fillStyle(0x000000, 0.6).fillRect(-half, -half, Q_SIZE, Q_SIZE * frac);
    }
    g.lineStyle(2, blocked ? 0x666666 : 0xffe066).strokeRect(-half, -half, Q_SIZE, Q_SIZE);
    this.qTimer.setText(left > 0 ? (left / 1000).toFixed(1) : `${q.manaCost} mana`);
    this.qLabel.setText(Q_NAME[me.heroType as HeroType] ?? "");
  }

  /** Aviso curto no centro de baixo. `holdMs = 0` deixa fixo até o próximo aviso. */
  private showNotice(text: string, holdMs = 600): void {
    this.noticeTween?.stop();
    this.notice.setText(text).setAlpha(1);
    if (holdMs === 0) return;
    this.noticeTween = this.tweens.add({ targets: this.notice, alpha: 0, delay: holdMs, duration: 400 });
  }

  private layout(): void {
    const { width, height } = this.scale;
    this.score.setX(width / 2);
    this.death.setPosition(width / 2, height / 2);
    this.endTitle.setPosition(width / 2, height / 2 - 40);
    this.endButton.setPosition(width / 2, height / 2 + 40);
    this.self.setY(height - 32);
    this.qBox.setPosition(width / 2, height - 90);
    this.notice.setPosition(width / 2, height - 150);
    this.help.setY(height - 10);
  }
}
