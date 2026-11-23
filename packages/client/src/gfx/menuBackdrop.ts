import Phaser from "phaser";
import { HERO_RADIUS, HERO_TYPES, gameMap, getObjectLayer, getProperty, getTileLayer, minionRadius, type Vec2 } from "@moba/shared";
import { CharacterSprite } from "../entities/CharacterSprite";
import { FEET_Y as TOWER_FEET_Y, towerFrame } from "../entities/TowerView";
import { teamColor } from "../theme";
import { FX, TILES, heroIsMonster, heroTexture, minionTexture } from "./assets";
import { PIXEL_SCALE, drawTerrain } from "./terrain";

// Fundo do menu inicial: o mapa de 1 lane desenhado, com as torres, e a câmera passando devagar de uma
// base à outra enquanto pequenos grupos (um herói e alguns minions) de cada time marcham pela lane.
// Só enfeite: nada aqui vem da rede nem decide nada.

/** Tempo da ida (ou da volta) da câmera de uma ponta do mapa à outra. */
const PAN_MS = 70_000;
/** Altura do mundo (px) que a câmera mostra; numa tela larga ela aproxima mais para cobrir a largura. */
const VIEW_HEIGHT = 620;
const HERO_SPEED = 62;
const MINION_SPEED = 56;
/** Cada time anda de um lado da lane, para os grupos se cruzarem sem se atravessar. */
const SIDE_OFFSET = 34;
const MINIONS = ["melee", "melee", "ranged"] as const;
const SPACING = 30;

interface Walker {
  sprite: CharacterSprite;
  container: Phaser.GameObjects.Container;
  /** Distância percorrida na lane (px), contada a partir da base do time. */
  dist: number;
  speed: number;
  trackedX: number;
  trackedY: number;
}

/** Caminho da lane com as distâncias acumuladas, para achar o ponto a uma distância do começo. */
class Path {
  private readonly lengths: number[] = [0];
  readonly total: number;

  constructor(private readonly points: readonly Vec2[]) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      this.lengths.push(this.lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.total = this.lengths[this.lengths.length - 1]!;
  }

  /** Ponto a `d` px do começo, deslocado `side` px para o lado (perpendicular ao trecho). */
  at(d: number, side: number): Vec2 {
    let i = 1;
    while (i < this.points.length - 1 && this.lengths[i]! < d) i++;
    const a = this.points[i - 1]!;
    const b = this.points[i]!;
    const len = this.lengths[i]! - this.lengths[i - 1]! || 1;
    const t = Phaser.Math.Clamp((d - this.lengths[i - 1]!) / len, 0, 1);
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    return { x: a.x + (b.x - a.x) * t + nx * side, y: a.y + (b.y - a.y) * t + ny * side };
  }
}

export class MenuBackdrop {
  private readonly walkers: { blue: Walker[]; red: Walker[] } = { blue: [], red: [] };
  private readonly path: Path;
  private readonly width: number;
  private readonly height: number;
  private readonly laneY: number;
  private elapsed = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const map = gameMap("lane1");
    const ground = getTileLayer(map.tiled, "ground");
    drawTerrain(scene, { width: ground.width, height: ground.height, data: ground.data });
    this.width = map.widthPx;
    this.height = map.heightPx;
    this.drawTowers(map.tiled);

    const lane = map.lanes[0]!;
    this.path = new Path(lane.points);
    this.laneY = lane.points.reduce((sum, p) => sum + p.y, 0) / lane.points.length;
    // Os grupos começam já espalhados pela lane, para o fundo ter gente desde o primeiro quadro.
    this.spawnGroup("blue", this.path.total * 0.18);
    this.spawnGroup("red", this.path.total * 0.12);

    scene.cameras.main.setBounds(0, 0, this.width, this.height);
  }

  private drawTowers(tiled: Parameters<typeof getObjectLayer>[0]): void {
    for (const o of getObjectLayer(tiled, "objects").objects) {
      if (o.type !== "tower") continue;
      const team = String(getProperty(o, "team") ?? "blue");
      const tier = String(getProperty(o, "tier") ?? "outer");
      const feet = o.y + TOWER_FEET_Y;
      this.scene.add
        .sprite(o.x, feet, TILES.towers, towerFrame(team, tier))
        .setOrigin(0.5, 1)
        .setScale(PIXEL_SCALE)
        .setDepth(10 + feet / 10000);
      const flag = team === "red" ? FX.flagRed : FX.flagBlue;
      this.scene.add
        .sprite(o.x + 26, feet, flag)
        .setOrigin(0, 1)
        .setScale(PIXEL_SCALE * 0.75)
        .setDepth(10 + feet / 10000)
        .play(flag);
    }
  }

  /** Um herói sorteado na frente e os minions atrás, começando a `dist` px da base do time. */
  private spawnGroup(team: "blue" | "red", dist: number): void {
    const color = teamColor(team);
    const heroType = HERO_TYPES[Math.floor(Math.random() * HERO_TYPES.length)]!;
    const group = this.walkers[team];
    group.length = 0;
    group.push(
      this.walker(
        new CharacterSprite(this.scene, {
          texture: heroTexture(heroType),
          scale: PIXEL_SCALE,
          feetY: 10,
          ringColor: color,
          ringWidth: HERO_RADIUS * 2 + 4,
          lunge: heroIsMonster(heroType),
        }),
        dist,
        HERO_SPEED,
      ),
    );
    MINIONS.forEach((kind, i) => {
      const r = minionRadius(kind);
      const sprite = new CharacterSprite(this.scene, {
        texture: minionTexture(kind, team),
        scale: 1.5,
        feetY: r - 1,
        ringColor: color,
        ringWidth: r * 2,
      });
      group.push(this.walker(sprite, dist - (i + 1) * SPACING, MINION_SPEED));
    });
  }

  private walker(sprite: CharacterSprite, dist: number, speed: number): Walker {
    return { sprite, container: this.scene.add.container(0, 0, sprite.objects), dist, speed, trackedX: Infinity, trackedY: Infinity };
  }

  update(deltaMs: number): void {
    this.elapsed += deltaMs;
    const dt = Math.min(deltaMs, 100) / 1000;
    for (const team of ["blue", "red"] as const) {
      const group = this.walkers[team];
      let arrived = true;
      for (const w of group) {
        w.dist += w.speed * dt;
        if (w.dist < this.path.total) arrived = false;
        // O vermelho percorre a lane ao contrário (da base dele, à direita).
        const d = Phaser.Math.Clamp(team === "blue" ? w.dist : this.path.total - w.dist, 0, this.path.total);
        const p = this.path.at(d, team === "blue" ? -SIDE_OFFSET : SIDE_OFFSET);
        w.container.setPosition(p.x, p.y).setDepth(10 + p.y / 10000).setVisible(w.dist >= 0);
        // Avisa o boneco a cada pixel andado: em tela de 144 Hz o passo por quadro fica abaixo do
        // mínimo dele para contar como andando, e ele piscaria parado.
        if (Math.hypot(p.x - w.trackedX, p.y - w.trackedY) >= 1) {
          w.sprite.track(p.x, p.y);
          w.trackedX = p.x;
          w.trackedY = p.y;
        }
      }
      // Grupo inteiro chegou à outra base: some e um novo sai de casa.
      if (arrived) {
        group.forEach((w) => w.container.destroy());
        this.spawnGroup(team, 0);
      }
    }
    this.updateCamera();
  }

  /** Vai e volta de uma ponta à outra, devagar e suave nas pontas. */
  private updateCamera(): void {
    const cam = this.scene.cameras.main;
    cam.setZoom(Math.max(cam.height / VIEW_HEIGHT, cam.width / this.width));
    const viewW = cam.width / cam.zoom;
    const phase = (this.elapsed / PAN_MS) * Math.PI;
    const t = 0.5 - 0.5 * Math.cos(phase);
    const x = viewW / 2 + (this.width - viewW) * t;
    cam.centerOn(x, this.laneY);
  }
}
