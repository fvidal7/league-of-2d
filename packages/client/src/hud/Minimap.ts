import Phaser from "phaser";
import { PING, ZONE, captureProgress, gameMap, getTileLayer, isCampMonsterKind, isRuneKind, type GameMap, type PingKind } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import type { CameraController } from "../camera/CameraController";
import { sendCommand, type MatchRoom } from "../net/connection";
import { TOUCH_EVENTS } from "../input/touch";
import { isPingModifier } from "../input/pingInput";
import { PING_COLOR } from "../gfx/pingStyle";
import { NEUTRAL_COLOR, RUNE_COLOR, TEAM_COLOR, UI_FONT } from "../theme";
import { MINIMAP_FRAME_OUT, MINIMAP_TILE_COLOR, minimapToWorld, worldToMinimap, type Rect } from "./minimapLayout";
import { clock } from "./names";
import { hudPoint, resizePanel, woodPanel } from "./uiKit";
import { GEM_COLOR } from "../entities/GemView";

/** As unidades são redesenhadas neste intervalo (ms), não a cada quadro. */
const REDRAW_MS = 100;

/** Desenha o chão do mapa uma vez, 1 px por tile (ampliado sem suavizar). */
function buildTerrain(scene: Phaser.Scene, map: GameMap): string {
  const key = `minimap-terrain-${map.id}`;
  if (scene.textures.exists(key)) return key;
  const ground = getTileLayer(map.tiled, "ground");
  const texture = scene.textures.createCanvas(key, ground.width, ground.height);
  if (!texture) throw new Error("Não foi possível criar a textura do minimapa");
  const ctx = texture.getContext();
  ground.data.forEach((tile, i) => {
    const color = MINIMAP_TILE_COLOR[tile] ?? 0x000000;
    ctx.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
    ctx.fillRect(i % ground.width, Math.floor(i / ground.width), 1, 1);
  });
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/**
 * Minimapa do HUD: chão, torres, minions, heróis (inimigo escondido em arbusto não aparece),
 * Ciclope (com o tempo até voltar), monstros vivos dos acampamentos, a runa (quando há uma) e o
 * retângulo da câmera.
 * Botão esquerdo (ou toque): leva a câmera até o ponto (arrastando, ela acompanha). No toque é só
 * uma espiada: ao soltar o dedo, a câmera volta para o herói.
 * Botão direito: manda o herói andar até lá.
 */
export class Minimap {
  private readonly frame: Phaser.GameObjects.NineSlice;
  private readonly terrain: Phaser.GameObjects.Image;
  private readonly units: Phaser.GameObjects.Graphics;
  private readonly monsterTimer: Phaser.GameObjects.Text;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly world: { width: number; height: number };
  /** Centro da zona de dominação do mapa (só o da arena tem). */
  private readonly zoneCenter: { x: number; y: number } | undefined;
  private readonly gemMine: { x: number; y: number } | undefined;
  private rect: Rect = { x: 0, y: 0, width: 1, height: 1 };
  /** Ponteiro arrastando a câmera pelo minimapa (os outros dedos, no joystick, não contam). */
  private dragPointer: number | null = null;
  private nextDrawAt = 0;
  /** Sinais de aliados: anel pulsando no ponto (ou na unidade marcada) por PING.showMs. */
  private pings: { kind: PingKind; x: number; y: number; targetId: string; at: number }[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly room: MatchRoom,
    private readonly camera: CameraController,
  ) {
    const map = gameMap(room.state.mapId ?? "");
    const terrainKey = buildTerrain(scene, map);
    this.world = { width: map.widthPx, height: map.heightPx };
    this.zoneCenter = map.zones[0];
    this.gemMine = map.gemMine;
    this.frame = woodPanel(scene, 30, 30, 2);
    this.terrain = scene.add.image(0, 0, terrainKey).setOrigin(0);
    this.units = scene.add.graphics();
    this.monsterTimer = scene.add
      .text(0, 0, "", { fontFamily: UI_FONT, fontSize: "11px", color: "#e9c8ff" })
      .setOrigin(0.5, 0)
      .setStroke("#000000", 3);

    // A área interativa segura o clique: ele não chega ao mapa por baixo do HUD.
    this.zone = scene.add.zone(0, 0, 1, 1).setOrigin(0).setInteractive({ useHandCursor: true });
    this.zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      const at = minimapToWorld(hudPoint(scene, p), this.rect, this.world);
      // Alt/G + clique: sinal no ponto.
      if (!p.wasTouch && p.leftButtonDown() && isPingModifier(p.event)) {
        sendCommand(this.room, "ping", { kind: "sinal", x: Math.round(at.x), y: Math.round(at.y) });
        return;
      }
      if (p.rightButtonDown()) {
        sendCommand(this.room, "move", at);
        return;
      }
      this.dragPointer = p.id;
      this.lookAt(at);
    });
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (this.dragPointer === p.id && p.isDown) this.lookAt(minimapToWorld(hudPoint(scene, p), this.rect, this.world));
    });
    const stop = (p: Phaser.Input.Pointer) => {
      if (this.dragPointer !== p.id) return;
      this.dragPointer = null;
      this.camera.endPeek();
      if (p.wasTouch) scene.game.events.emit(TOUCH_EVENTS.center);
    };
    scene.input.on(Phaser.Input.Events.POINTER_UP, stop);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, stop);
  }

  get bounds(): Rect {
    return this.rect;
  }

  layout(rect: Rect): void {
    this.rect = rect;
    this.terrain.setPosition(rect.x, rect.y).setDisplaySize(rect.width, rect.height);
    this.zone.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    (this.zone.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setSize(rect.width, rect.height);
    this.frame.setPosition(rect.x - MINIMAP_FRAME_OUT, rect.y - MINIMAP_FRAME_OUT);
    resizePanel(this.frame, rect.width + MINIMAP_FRAME_OUT * 2, rect.height + MINIMAP_FRAME_OUT * 2);
    this.nextDrawAt = 0;
  }

  setVisible(visible: boolean): void {
    for (const obj of [this.frame, this.terrain, this.units, this.monsterTimer, this.zone]) obj.setVisible(visible);
  }

  update(now: number): void {
    if (now < this.nextDrawAt) return;
    this.nextDrawAt = now + REDRAW_MS;
    const state = this.room.state;
    if (!state.players) return;
    this.draw(state);
  }

  /** Sinal de um aliado: pulsa no minimapa até sumir. */
  addPing(ping: { kind: PingKind; x: number; y: number; targetId: string }): void {
    this.pings.push({ ...ping, at: this.scene.time.now });
    this.nextDrawAt = 0;
  }

  /** Leva a câmera até o ponto; se ela seguia o herói, volta para ele ao soltar (`endPeek`). */
  private lookAt(at: { x: number; y: number }): void {
    this.camera.beginPeek();
    this.camera.centerOn(at.x, at.y);
    this.nextDrawAt = 0;
  }

  private draw(state: MatchState): void {
    const g = this.units;
    g.clear();
    const at = (p: { x: number; y: number }) => worldToMinimap(p, this.rect, this.world);
    const me = state.players.get(this.room.sessionId);
    const myTeam = me?.team ?? "";
    const color = (team: string) => (team === "red" ? TEAM_COLOR.red : TEAM_COLOR.blue);

    state.towers.forEach((t) => {
      if (t.dead) return;
      const p = at(t);
      const size = t.tier === "nexus" ? 8 : 6;
      g.fillStyle(color(t.team)).fillRect(p.x - size / 2, p.y - size / 2, size, size);
      g.lineStyle(1, 0x000000, 0.8).strokeRect(p.x - size / 2, p.y - size / 2, size, size);
    });

    state.minions.forEach((m) => {
      if (m.dead) return;
      const p = at(m);
      const size = m.kind === "super" ? 4 : 2;
      g.fillStyle(color(m.team), 0.9).fillRect(p.x - size / 2, p.y - size / 2, size, size);
    });

    let timer = "";
    state.monsters?.forEach((m) => {
      const p = at(m);
      if (isCampMonsterKind(m.kind)) {
        if (!m.dead) {
          g.fillStyle(NEUTRAL_COLOR).fillCircle(p.x, p.y, 2);
          g.lineStyle(1, 0x000000, 0.7).strokeCircle(p.x, p.y, 2);
        }
        return;
      }
      if (m.dead) {
        g.lineStyle(1, 0x9a8aa8, 0.9).strokeCircle(p.x, p.y, 4);
        timer = clock(Math.max(0, m.respawnAt - state.time) + 999);
        // Embaixo do ícone: o covil fica perto da borda de cima do mapa.
        this.monsterTimer.setPosition(p.x, p.y + 5);
      } else {
        g.fillStyle(NEUTRAL_COLOR).fillCircle(p.x, p.y, 5);
        g.lineStyle(1, 0x000000, 0.8).strokeCircle(p.x, p.y, 5);
      }
    });
    this.monsterTimer.setText(timer);

    state.runes?.forEach((r) => {
      if (!isRuneKind(r.kind)) return;
      const p = at(r);
      // Capturando: contorno na cor do time (piscando quando os dois times estão no círculo).
      const capturing = captureProgress(r, state.time) > 0;
      const blink = r.capRate === 0 && Math.floor(state.time / 250) % 2 === 0;
      if (capturing && !blink) g.lineStyle(2, color(r.capTeam), 1).strokeRect(p.x - 5, p.y - 5, 10, 10);
      g.fillStyle(RUNE_COLOR[r.kind]).fillRect(p.x - 3, p.y - 3, 6, 6);
      g.lineStyle(1, 0x000000, 0.8).strokeRect(p.x - 3, p.y - 3, 6, 6);
    });

    // Zona de dominação (modo zona): círculo na cor de quem domina (piscando quando disputada).
    const zoneCenter = state.gameMode === "zona" ? this.zoneCenter : undefined;
    if (zoneCenter) {
      const p = at(zoneCenter);
      const r = Math.max(4, at({ x: zoneCenter.x + ZONE.radius, y: zoneCenter.y }).x - p.x);
      const control = state.zoneTeam;
      const blink = control === "contested" && Math.floor(state.time / 250) % 2 === 0;
      if (control === "blue" || control === "red") g.fillStyle(color(control), 0.45).fillCircle(p.x, p.y, r);
      g.lineStyle(1, blink ? 0xff6b6b : 0xfff4d0, 0.95).strokeCircle(p.x, p.y, r);
    }

    // Modo gemas: a mina, as gemas no chão e um anel roxo em quem leva gemas (inimigo escondido, não).
    const mine = state.gameMode === "gemas" ? this.gemMine : undefined;
    if (mine) {
      const p = at(mine);
      g.fillStyle(0x15100e, 1).fillCircle(p.x, p.y, 4);
      g.lineStyle(1, GEM_COLOR, 1).strokeCircle(p.x, p.y, 4);
      state.gems?.forEach((gem) => {
        const q = at(gem);
        g.fillStyle(GEM_COLOR, 1).fillRect(q.x - 1, q.y - 1, 2, 2);
      });
      state.players.forEach((h) => {
        if (h.dead || h.gems <= 0 || (h.hidden && h.team !== myTeam)) return;
        const q = at(h);
        g.lineStyle(2, GEM_COLOR, 1).strokeCircle(q.x, q.y, 6);
      });
    }

    // Casca da Troca de pele: para o time inimigo, é o herói ali parado.
    state.decoys?.forEach((d) => {
      if (d.team === myTeam) return;
      const p = at(d);
      g.fillStyle(color(d.team), 1).fillCircle(p.x, p.y, 4);
      g.lineStyle(1, 0xffffff, 0.95).strokeCircle(p.x, p.y, 4);
    });

    // Heróis por último, por cima de tudo; o próprio herói com borda amarela.
    state.players.forEach((h) => {
      if (h.dead || (h.hidden && h.team !== myTeam)) return;
      const p = at(h);
      const mine = h.id === this.room.sessionId;
      g.fillStyle(color(h.team), h.hidden ? 0.5 : 1).fillCircle(p.x, p.y, mine ? 5 : 4);
      g.lineStyle(mine ? 2 : 1, mine ? 0xffe066 : 0xffffff, 0.95).strokeCircle(p.x, p.y, mine ? 5 : 4);
    });

    // Sinais de aliados: anéis crescendo na cor do sinal; marcando uma unidade, vão com ela.
    const now = this.scene.time.now;
    this.pings = this.pings.filter((ping) => now - ping.at < PING.showMs);
    for (const ping of this.pings) {
      const unit = ping.targetId ? this.liveUnit(state, ping.targetId) : undefined;
      const p = at(unit ?? ping);
      const t = ((now - ping.at) % 800) / 800;
      const c = PING_COLOR[ping.kind];
      g.lineStyle(2, c, 1 - t).strokeCircle(p.x, p.y, 4 + 10 * t);
      g.fillStyle(c, 1).fillCircle(p.x, p.y, 3);
      g.lineStyle(1, 0x000000, 0.9).strokeCircle(p.x, p.y, 3);
    }

    // O que a câmera está mostrando.
    const view = this.camera.view;
    const a = at({ x: view.x, y: view.y });
    const b = at({ x: view.right, y: view.bottom });
    const x1 = Math.max(this.rect.x, a.x);
    const y1 = Math.max(this.rect.y, a.y);
    const x2 = Math.min(this.rect.x + this.rect.width, b.x);
    const y2 = Math.min(this.rect.y + this.rect.height, b.y);
    g.lineStyle(1, 0xffffff, 0.85).strokeRect(x1, y1, x2 - x1, y2 - y1);
  }

  /** Unidade viva (e, se for herói, não escondida) com esse id, para o sinal acompanhar. */
  private liveUnit(state: MatchState, id: string): { x: number; y: number } | undefined {
    const unit = state.players.get(id) ?? state.minions.get(id) ?? state.towers.get(id) ?? state.monsters?.get(id) ?? state.decoys?.get(id);
    if (!unit || unit.dead) return undefined;
    const hero = state.players.get(id);
    if (hero?.hidden && hero.team !== state.players.get(this.room.sessionId)?.team) return undefined;
    return unit;
  }
}
