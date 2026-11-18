import Phaser from "phaser";
import { TILESET_NAME, laneMap, type ServerEvents } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { CameraController } from "../camera/CameraController";
import { showClickMarker } from "../entities/clickMarker";
import { showFloatingText } from "../entities/floatingText";
import { HERO_RADIUS, HeroView } from "../entities/HeroView";
import { ProjectileView } from "../entities/ProjectileView";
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
/** Folga do clique em volta do herói para contar como "clicou nele". */
const CLICK_SLOP = 8;

interface Tracked<V> {
  view: V;
  buffer: SnapshotBuffer;
  /** Quando saiu do estado; a view some só depois do atraso de renderização. */
  removedAt?: number;
}

/** Cena da partida: desenha o mapa e as entidades e envia comandos. Nenhuma regra de jogo aqui. */
export class MatchScene extends Phaser.Scene {
  private room!: MatchRoom;
  private camera!: CameraController;
  private readonly heroes = new Map<string, Tracked<HeroView>>();
  private readonly projectiles = new Map<string, Tracked<ProjectileView>>();
  private lastHoldMoveAt = 0;

  constructor() {
    super("Match");
  }

  init(data: { room: MatchRoom }): void {
    this.room = data.room;
    this.heroes.clear();
    this.projectiles.clear();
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

    // Cada patch do servidor vira um snapshot de posição por entidade.
    this.room.onStateChange((state: MatchState) => this.recordSnapshots(state));
    this.room.onMessage("hit", (hit: ServerEvents["hit"]) => {
      // Mostra o golpe no mesmo "atraso" em que as entidades estão sendo desenhadas.
      this.time.delayedCall(REMOTE_DELAY_MS, () => this.showHit(hit));
    });
    this.room.onLeave(() => {
      this.scene.stop("Hud");
      this.scene.start("Boot");
    });
  }

  override update(): void {
    const now = performance.now();
    const me = this.room.state.players?.get(this.room.sessionId);

    for (const [id, entry] of this.heroes) {
      const delay = id === this.room.sessionId ? LOCAL_DELAY_MS : REMOTE_DELAY_MS;
      const pos = entry.buffer.sample(now - delay);
      if (pos) entry.view.setPosition(pos.x, pos.y);
      entry.view.setTargeted(!!me && me.targetId === id);
    }

    for (const [id, entry] of this.projectiles) {
      if (entry.removedAt !== undefined && now - REMOTE_DELAY_MS >= entry.removedAt) {
        entry.view.destroy();
        this.projectiles.delete(id);
        continue;
      }
      const pos = entry.buffer.sample(now - REMOTE_DELAY_MS);
      if (pos) entry.view.setPosition(pos.x, pos.y);
    }
  }

  private setupInput(): void {
    this.input.mouse?.disableContextMenu();

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!p.rightButtonDown()) return;
      const world = this.toWorld(p);
      const enemy = this.enemyHeroAt(world.x, world.y);
      if (enemy) {
        sendCommand(this.room, "attack", { targetId: enemy });
        return;
      }
      showClickMarker(this, world.x, world.y);
      sendCommand(this.room, "move", world);
      this.lastHoldMoveAt = this.time.now;
    });

    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      const world = this.toWorld(p);
      // Cursor de mira em cima de inimigo.
      this.input.setDefaultCursor(this.enemyHeroAt(world.x, world.y) ? "crosshair" : "default");
      // Segurar o botão direito: o herói segue o cursor.
      if (!p.rightButtonDown() || this.time.now - this.lastHoldMoveAt < HOLD_MOVE_INTERVAL_MS) return;
      sendCommand(this.room, "move", world);
      this.lastHoldMoveAt = this.time.now;
    });

    this.input.keyboard?.on("keydown-S", () => sendCommand(this.room, "stop", {}));
    this.input.keyboard?.on("keydown-SPACE", () => this.centerOnLocalHero());
  }

  private toWorld(p: Phaser.Input.Pointer): { x: number; y: number } {
    const world = p.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return { x: Math.round(world.x), y: Math.round(world.y) };
  }

  /** Herói inimigo vivo sob o ponto (posição desenhada, que é o que o jogador vê). */
  private enemyHeroAt(x: number, y: number): string | undefined {
    const players = this.room.state.players;
    const me = players?.get(this.room.sessionId);
    if (!me) return undefined;
    let best: string | undefined;
    let bestDist = HERO_RADIUS + CLICK_SLOP;
    for (const [id, entry] of this.heroes) {
      const hero = players.get(id);
      if (!hero || hero.dead || hero.team === me.team) continue;
      const d = Math.hypot(entry.view.x - x, entry.view.y - y);
      if (d <= bestDist) {
        bestDist = d;
        best = id;
      }
    }
    return best;
  }

  private recordSnapshots(state: MatchState): void {
    const now = performance.now();

    state.players.forEach((hero, id) => {
      let entry = this.heroes.get(id);
      if (!entry) {
        const isLocal = id === this.room.sessionId;
        entry = { view: new HeroView(this, hero, isLocal), buffer: new SnapshotBuffer() };
        this.heroes.set(id, entry);
        // A câmera começa no próprio herói assim que ele aparece no estado.
        if (isLocal) this.camera.centerOn(hero.x, hero.y);
      }
      entry.buffer.push(now, hero.x, hero.y);
      entry.view.syncStats(hero);
    });
    for (const [id, entry] of this.heroes) {
      if (!state.players.has(id)) {
        entry.view.destroy();
        this.heroes.delete(id);
      }
    }

    state.projectiles.forEach((p, id) => {
      let entry = this.projectiles.get(id);
      if (!entry) {
        entry = { view: new ProjectileView(this, p), buffer: new SnapshotBuffer() };
        this.projectiles.set(id, entry);
      }
      entry.buffer.push(now, p.x, p.y);
    });
    for (const [id, entry] of this.projectiles) {
      if (!state.projectiles.has(id) && entry.removedAt === undefined) entry.removedAt = now;
    }
  }

  private showHit(hit: ServerEvents["hit"]): void {
    const entry = this.heroes.get(hit.targetId);
    if (!entry) return;
    entry.view.flash();
    const mine = hit.targetId === this.room.sessionId;
    showFloatingText(this, entry.view.x, entry.view.y, `-${hit.amount}`, mine ? "#ff6b6b" : "#ffffff");
  }

  private centerOnLocalHero(): void {
    const entry = this.heroes.get(this.room.sessionId);
    if (entry) this.camera.centerOn(entry.view.x, entry.view.y);
  }
}
