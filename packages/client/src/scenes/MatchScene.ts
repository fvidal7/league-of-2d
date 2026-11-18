import Phaser from "phaser";
import { TILESET_NAME, laneMap } from "@moba/shared";
import { CameraController } from "../camera/CameraController";
import { showClickMarker } from "../entities/clickMarker";
import { HeroView } from "../entities/HeroView";
import type { MatchRoom } from "../net/connection";
import { TILESET_TEXTURE } from "./BootScene";

const MAP_KEY = "lane";

/** Cena da partida: desenha o mapa e as entidades e envia comandos. Nenhuma regra de jogo aqui. */
export class MatchScene extends Phaser.Scene {
  private room!: MatchRoom;
  private camera!: CameraController;
  private readonly heroes = new Map<string, HeroView>();

  constructor() {
    super("Match");
  }

  init(data: { room: MatchRoom }): void {
    this.room = data.room;
  }

  preload(): void {
    // O mapa já vem embutido no bundle (vem do pacote shared); só registramos no cache.
    this.load.tilemapTiledJSON(MAP_KEY, laneMap);
  }

  create(): void {
    const map = this.make.tilemap({ key: MAP_KEY });
    const tileset = map.addTilesetImage(TILESET_NAME, TILESET_TEXTURE);
    if (!tileset) throw new Error("Tileset do mapa não encontrado");
    map.createLayer("ground", tileset, 0, 0);

    this.camera = new CameraController(this, map.widthInPixels, map.heightInPixels);
    this.input.mouse?.disableContextMenu();

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!p.rightButtonDown()) return;
      const world = p.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
      showClickMarker(this, world.x, world.y);
      // Marco 3: enviar o comando "move" para o servidor aqui.
    });

    this.input.keyboard?.on("keydown-SPACE", () => this.centerOnLocalHero());

    this.scene.launch("Hud", { room: this.room, camera: this.camera });

    this.room.onLeave(() => {
      this.scene.stop("Hud");
      this.scene.start("Boot");
    });
  }

  override update(): void {
    this.syncHeroes();
  }

  private syncHeroes(): void {
    const players = this.room.state.players;
    players.forEach((hero, sessionId) => {
      const view = this.heroes.get(sessionId);
      if (view) {
        view.sync(hero);
        return;
      }
      const isLocal = sessionId === this.room.sessionId;
      this.heroes.set(sessionId, new HeroView(this, hero, isLocal));
      // A câmera começa no próprio herói assim que ele aparece no estado.
      if (isLocal) this.camera.centerOn(hero.x, hero.y);
    });
    for (const [sessionId, view] of this.heroes) {
      if (!players.has(sessionId)) {
        view.destroy();
        this.heroes.delete(sessionId);
      }
    }
  }

  private centerOnLocalHero(): void {
    const me = this.room.state.players?.get(this.room.sessionId);
    if (me) this.camera.centerOn(me.x, me.y);
  }
}
