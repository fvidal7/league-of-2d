import Phaser from "phaser";
import type { Projectile } from "@moba/shared/schema";
import { SKILLS } from "@moba/shared";
import { FX } from "../gfx/assets";

/** Os sprites de bola do pacote apontam para cima; a flecha aponta para a direita. */
const POINTS_UP = Math.PI / 2;

/** Visual de projétil conforme o tipo; gira na direção em que está indo. */
export class ProjectileView {
  private readonly scene: Phaser.Scene;
  private readonly sprite: Phaser.GameObjects.Sprite;
  /** Chamado da coroa: feixe de luz que vai da Princesa até a ponta. */
  private readonly beam?: { g: Phaser.GameObjects.Graphics; x: number; y: number; colors: readonly number[] };
  /** Maremoto: a onda (desenhada de lado, gira para onde vai) e de onde ela saiu, para o rastro. */
  private readonly wave?: { g: Phaser.GameObjects.Graphics; x: number; y: number };
  private readonly angleOffset: number;
  private readonly spins: boolean;
  private lastX: number;
  private lastY: number;

  /** `aim`: para onde o projétil aponta ao nascer (antes de começar a andar). */
  constructor(scene: Phaser.Scene, projectile: Projectile, aim?: { x: number; y: number }) {
    const { x, y } = projectile;
    this.scene = scene;
    this.lastX = x;
    this.lastY = y;
    this.spins = false;
    switch (projectile.kind) {
      case "tower":
        // Bala de canhão rolando.
        this.sprite = scene.add.sprite(x, y, FX.canonball).setScale(1.5).play(FX.canonball);
        this.angleOffset = 0;
        this.spins = true;
        break;
      case "fireball":
        this.sprite = scene.add.sprite(x, y, FX.fireball).setScale(2.5).play(FX.fireball);
        this.angleOffset = POINTS_UP;
        break;
      case "arrow":
        // Flecha perfurante (Q): maior que a do ataque básico.
        this.sprite = scene.add.sprite(x, y, FX.arrow).setScale(2.5);
        this.angleOffset = 0;
        break;
      case "cacador":
        // Flecha do caçador (R): grande e dourada.
        this.sprite = scene.add.sprite(x, y, FX.arrow).setScale(3.25).setTint(0xffe066);
        this.angleOffset = 0;
        break;
      case "chamado":
        // Chamado da coroa (W da Princesa): feixe de luz dourada saindo dela, com a ponta brilhando.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(2.2).setTint(0xfff1c1).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        this.beam = { g: scene.add.graphics().setDepth(49), x, y, colors: GOLD_BEAM };
        break;
      case "cuspeVenenoso":
        // Cuspe venenoso (Q do Envenenador): bola verde grande.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(2).setTint(0x7bd64a).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        break;
      case "cuspe":
        // Ataque básico do Envenenador: cuspe verde.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(1.25).setTint(0x9be86a).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        break;
      case "shuriken":
        // Shuriken do Ninja (Q): gira no ar.
        this.sprite = scene.add.sprite(x, y, FX.shuriken).setScale(2).play(FX.shuriken);
        this.angleOffset = 0;
        this.spins = true;
        break;
      case "basicArrow":
        // Ataque básico do Arqueiro.
        this.sprite = scene.add.sprite(x, y, FX.arrow).setScale(1.75);
        this.angleOffset = 0;
        break;
      case "faca":
        // Ataque básico do Malabarista (e as facas que ricocheteiam ou saem do Leque).
        this.sprite = scene.add.sprite(x, y, FX.kunai).setScale(2);
        this.angleOffset = 0;
        break;
      case "bumerangue":
        // Faca bumerangue (Q do Malabarista): grande, girando no ar.
        this.sprite = scene.add.sprite(x, y, FX.kunai).setScale(3.2).setTint(0xffd08a);
        this.angleOffset = 0;
        this.spins = true;
        scene.tweens.add({ targets: this.sprite, rotation: Math.PI * 2, duration: 280, repeat: -1 });
        break;
      case "jato":
        // Jato d'água (Q da Guardiã): feixe azul saindo dela, com a ponta de água.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(2).setTint(0x8fdcff).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        this.beam = { g: scene.add.graphics().setDepth(49), x, y, colors: WATER_BEAM };
        break;
      case "maremoto":
        // Maremoto (R da Guardiã): parede de água da largura da onda, com espuma e rastro (desenhada a cada quadro).
        this.sprite = scene.add.sprite(x, y, FX.energyball).setVisible(false);
        this.angleOffset = POINTS_UP;
        this.wave = { g: scene.add.graphics({ x, y }).setDepth(48), x, y };
        drawWave(this.wave.g, 0, scene.time.now);
        break;
      default:
        // Ataque básico à distância: bolinha de energia, avermelhada no time vermelho.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(1.25).play(FX.energyball);
        if (projectile.ownerTeam === "red") this.sprite.setTint(0xff9a9a);
        this.angleOffset = POINTS_UP;
    }
    if (!this.spins && aim) this.sprite.setRotation(Math.atan2(aim.y - y, aim.x - x) + this.angleOffset);
    if (this.wave && aim) this.wave.g.setRotation(Math.atan2(aim.y - y, aim.x - x));
    this.sprite.setDepth(50);
  }

  setPosition(x: number, y: number): void {
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    if (!this.spins && Math.hypot(dx, dy) > 0.5) this.sprite.setRotation(Math.atan2(dy, dx) + this.angleOffset);
    if (this.wave) {
      const { g } = this.wave;
      if (Math.hypot(dx, dy) > 0.5) g.setRotation(Math.atan2(dy, dx));
      g.setPosition(x, y);
      drawWave(g, Math.hypot(x - this.wave.x, y - this.wave.y), this.scene.time.now);
    }
    this.lastX = x;
    this.lastY = y;
    this.sprite.setPosition(x, y);
    if (this.beam) drawBeam(this.beam.g, this.beam.x, this.beam.y, x, y, this.beam.colors);
  }

  destroy(): void {
    this.scene.tweens.killTweensOf(this.sprite);
    this.sprite.destroy();
    // O feixe não some de uma vez: apaga rápido onde parou.
    const g = this.beam?.g;
    if (g) this.scene.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
    const w = this.wave?.g;
    if (w) {
      // A onda quebra no fim: estoura em espuma e some.
      this.scene.tweens.add({ targets: w, alpha: 0, duration: 380, onComplete: () => w.destroy() });
      const { x, y, rotation } = w;
      const splash = this.scene.add.graphics({ x, y }).setDepth(49).setRotation(rotation);
      const half = SKILLS.maremotoWidth;
      for (let yy = -half; yy <= half; yy += 14) {
        splash.fillStyle(0xe1f5fe, 0.9).fillCircle(10 + Math.random() * 16, yy + (Math.random() - 0.5) * 8, 4 + Math.random() * 4);
        splash.fillStyle(0x4fc3f7, 0.6).fillCircle(Math.random() * 24, yy, 6 + Math.random() * 5);
      }
      this.scene.tweens.add({ targets: splash, alpha: 0, scaleX: 1.8, scaleY: 1.15, duration: 420, ease: "Quad.easeOut", onComplete: () => splash.destroy() });
    }
  }
}

const GOLD_BEAM = [0xffb703, 0xffd166, 0xfff6d5] as const;
const WATER_BEAM = [0x1e88e5, 0x4fc3f7, 0xe1f5fe] as const;

/** Feixe: brilho largo por fora e miolo claro (dourado no Chamado, azul no Jato). */
function drawBeam(g: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, colors: readonly number[]): void {
  g.clear();
  g.lineStyle(22, colors[0]!, 0.22).lineBetween(x1, y1, x2, y2);
  g.lineStyle(12, colors[1]!, 0.55).lineBetween(x1, y1, x2, y2);
  g.lineStyle(5, colors[2]!, 1).lineBetween(x1, y1, x2, y2);
}

/** Até onde, atrás da crista, o rastro de água aparece (px). */
const WAVE_WAKE = 260;

/**
 * Onda do Maremoto em coordenadas locais (vai para +x), redesenhada a cada quadro: rastro de água
 * atrás (some com a distância), corpo da onda da largura do golpe e crista de espuma ondulando.
 * `traveled`: quanto já andou (o rastro não passa de onde ela saiu); `t`: relógio da cena (ms).
 */
function drawWave(g: Phaser.GameObjects.Graphics, traveled: number, t: number): void {
  const half = SKILLS.maremotoWidth;
  g.clear();
  // Rastro: faixas cada vez mais apagadas para trás, com riscos de espuma correndo.
  const wake = Math.min(traveled, WAVE_WAKE);
  for (let s = 0; s < wake; s += 20) {
    const fade = 1 - s / WAVE_WAKE;
    const w = Math.min(20, wake - s);
    g.fillStyle(0x1565c0, 0.32 * fade).fillRect(-s - w - 20, -half * (0.75 + 0.2 * fade), w, half * 2 * (0.75 + 0.2 * fade));
  }
  for (let i = 0; i < 6; i++) {
    const yy = -half * 0.8 + (i * half * 1.6) / 5;
    const len = 30 + ((i * 37 + t * 0.05) % 50);
    const back = 30 + ((i * 53 + t * 0.12) % Math.max(1, wake));
    if (back > wake) continue;
    g.lineStyle(3, 0xe1f5fe, 0.5 * (1 - back / WAVE_WAKE)).lineBetween(-back - len, yy, -back, yy);
  }
  // Corpo: água funda atrás, mais clara na frente.
  g.fillStyle(0x0d47a1, 0.55).fillEllipse(-36, 0, 90, half * 2.15);
  g.fillStyle(0x1e88e5, 0.8).fillEllipse(-16, 0, 64, half * 2.05);
  g.fillStyle(0x4fc3f7, 0.9).fillEllipse(0, 0, 36, half * 1.95);
  // Crista: espuma ondulando na frente, com gotas pulando adiante.
  for (let yy = -half + 6; yy <= half - 6; yy += 10) {
    const edge = 1 - (yy / half) ** 2; // a frente é curva: mais adiantada no meio
    const x = 12 + edge * 8 + Math.sin(yy * 0.12 + t * 0.015) * 4;
    g.fillStyle(0xffffff, 0.95).fillCircle(x, yy, 4 + Math.sin(yy * 0.3 + t * 0.02) * 1.5);
    const hop = (t * 0.25 + yy * 7.3) % 40;
    if (hop < 24) g.fillStyle(0xe1f5fe, 0.8 * (1 - hop / 24)).fillCircle(x + 6 + hop, yy + Math.sin(yy) * 4, 2.5);
  }
}
