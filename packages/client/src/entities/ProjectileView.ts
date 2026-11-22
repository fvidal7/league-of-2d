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
  /** Maremoto: a onda (desenhada de lado, gira para onde vai). */
  private readonly wave?: Phaser.GameObjects.Graphics;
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
        // Maremoto (R da Guardiã): parede de água da largura da onda.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(2.5).setTint(0x4fc3f7).setAlpha(0.6).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        this.wave = drawWave(scene.add.graphics({ x, y }).setDepth(48));
        break;
      default:
        // Ataque básico à distância: bolinha de energia, avermelhada no time vermelho.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(1.25).play(FX.energyball);
        if (projectile.ownerTeam === "red") this.sprite.setTint(0xff9a9a);
        this.angleOffset = POINTS_UP;
    }
    if (!this.spins && aim) this.sprite.setRotation(Math.atan2(aim.y - y, aim.x - x) + this.angleOffset);
    if (this.wave && aim) this.wave.setRotation(Math.atan2(aim.y - y, aim.x - x));
    this.sprite.setDepth(50);
  }

  setPosition(x: number, y: number): void {
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    if (!this.spins && Math.hypot(dx, dy) > 0.5) this.sprite.setRotation(Math.atan2(dy, dx) + this.angleOffset);
    if (this.wave && Math.hypot(dx, dy) > 0.5) this.wave.setRotation(Math.atan2(dy, dx));
    this.wave?.setPosition(x, y);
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
    const w = this.wave;
    if (w) this.scene.tweens.add({ targets: w, alpha: 0, scaleX: 1.4, duration: 220, onComplete: () => w.destroy() });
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

/** Onda do Maremoto em coordenadas locais (vai para +x): crista curva da largura da onda, com espuma. */
function drawWave(g: Phaser.GameObjects.Graphics): Phaser.GameObjects.Graphics {
  const half = SKILLS.maremotoWidth;
  g.fillStyle(0x1e88e5, 0.45).fillEllipse(-14, 0, 46, half * 2);
  g.fillStyle(0x4fc3f7, 0.7).fillEllipse(-4, 0, 30, half * 1.9);
  g.fillStyle(0xe1f5fe, 0.95);
  for (let yy = -half + 10; yy <= half - 10; yy += 16) g.fillCircle(8 + Math.sin(yy) * 3, yy, 5);
  return g;
}
