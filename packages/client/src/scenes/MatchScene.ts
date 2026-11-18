import Phaser from "phaser";
import { TILESET_NAME, laneMap } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { CameraController } from "../camera/CameraController";
import { showClickMarker } from "../entities/clickMarker";
import { HeroView } from "../entities/HeroView";
import { sendCommand, type MatchRoom } from "../net/connection";
import { SnapshotBuffer } from "../net/SnapshotBuffer";
import { TILESET_TEXTURE } from "./BootScene";

const MAP_KEY = "lane";

/** Atraso de renderização das outras entidades (ms): ~2 snapshots de folga. */
const REMOTE_DELAY_MS = 100;
/** O próprio herói usa um atraso menor para responder mais rápido ao clique. */
const LOCAL_DELAY_MS = 70;
/** Com o botão direito segurado, reenvia o destino no máximo a cada X ms. */
const HOLD_MOVE_INTERVAL_MS = 120;

interface HeroEntry {
  view: HeroView;
  buffer: SnapshotBuffer;
}

/** Cena da partida: desenha o mapa e as entidades e envia comandos. Nenhuma regra de jogo aqui. */
export class MatchScene extends Phaser.Scene {
  private room!: MatchRoom;
  private camera!: CameraController;
  private readonly heroes = new Map<string, HeroEntry>();
  private lastHoldMoveAt = 0;

  constructor() {
    super("Match");
  }

  init(data: { room: MatchRoom }): void {
    this.room = data.room;
    this.heroes.clear();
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
    this.setupInput();

    this.scene.launch("Hud", { room: this.room, camera: this.camera });

    // Cada patch do servidor vira um snapshot de posição por herói.
    const onState = (state: MatchState) => this.recordSnapshots(state);
    this.room.onStateChange(onState);
    this.room.onLeave(() => {
      this.scene.stop("Hud");
      this.scene.start("Boot");
    });
  }

  override update(): void {
    const now = performance.now();
    for (const [sessionId, entry] of this.heroes) {
      const delay = sessionId === this.room.sessionId ? LOCAL_DELAY_MS : REMOTE_DELAY_MS;
      const pos = entry.buffer.sample(now - delay);
      if (pos) entry.view.setPosition(pos.x, pos.y);
    }
  }

  private setupInput(): void {
    this.input.mouse?.disableContextMenu();

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!p.rightButtonDown()) return;
      const world = this.toWorld(p);
      showClickMarker(this, world.x, world.y);
      sendCommand(this.room, "move", world);
      this.lastHoldMoveAt = this.time.now;
    });

    // Segurar o botão direito: o herói segue o cursor.
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (!p.rightButtonDown() || this.time.now - this.lastHoldMoveAt < HOLD_MOVE_INTERVAL_MS) return;
      sendCommand(this.room, "move", this.toWorld(p));
      this.lastHoldMoveAt = this.time.now;
    });

    this.input.keyboard?.on("keydown-S", () => sendCommand(this.room, "stop", {}));
    this.input.keyboard?.on("keydown-SPACE", () => this.centerOnLocalHero());
  }

  private toWorld(p: Phaser.Input.Pointer): { x: number; y: number } {
    const world = p.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return { x: Math.round(world.x), y: Math.round(world.y) };
  }

  private recordSnapshots(state: MatchState): void {
    const now = performance.now();
    state.players.forEach((hero, sessionId) => {
      let entry = this.heroes.get(sessionId);
      if (!entry) {
        const isLocal = sessionId === this.room.sessionId;
        entry = { view: new HeroView(this, hero, isLocal), buffer: new SnapshotBuffer() };
        this.heroes.set(sessionId, entry);
        // A câmera começa no próprio herói assim que ele aparece no estado.
        if (isLocal) this.camera.centerOn(hero.x, hero.y);
      }
      entry.buffer.push(now, hero.x, hero.y);
      entry.view.syncStats(hero);
    });
    for (const [sessionId, entry] of this.heroes) {
      if (!state.players.has(sessionId)) {
        entry.view.destroy();
        this.heroes.delete(sessionId);
      }
    }
  }

  private centerOnLocalHero(): void {
    const entry = this.heroes.get(this.room.sessionId);
    if (entry) this.camera.centerOn(entry.view.container.x, entry.view.container.y);
  }
}
