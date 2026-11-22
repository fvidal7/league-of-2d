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
  /** Jato d'água: o jorro (desenhado de lado a partir de onde saiu, gira para a ponta). */
  private readonly jet?: { g: Phaser.GameObjects.Graphics; x: number; y: number };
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
        this.sprite = scene.add.sprite(x, y, FX.arrow).setScale(3);
        this.angleOffset = 0;
        break;
      case "cacador":
        // Flecha do caçador (R): grande e dourada.
        this.sprite = scene.add.sprite(x, y, FX.arrow).setScale(3.25).setTint(0xffe066);
        this.angleOffset = 0;
        break;
      case "chamado":
        // Chamado da coroa (W da Princesa): feixe de luz dourada saindo dela, com a ponta brilhando.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(2.6).setTint(0xfff1c1).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        this.beam = { g: scene.add.graphics().setDepth(49), x, y, colors: GOLD_BEAM };
        break;
      case "cuspeVenenoso":
        // Cuspe venenoso (Q do Envenenador): bola verde grande.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(2.8).setTint(0x7bd64a).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        break;
      case "cuspe":
        // Ataque básico do Envenenador: cuspe verde.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(1.25).setTint(0x9be86a).play(FX.energyball);
        this.angleOffset = POINTS_UP;
        break;
      case "shuriken":
        // Shuriken do Ninja (Q): gira no ar.
        this.sprite = scene.add.sprite(x, y, FX.shuriken).setScale(2.6).play(FX.shuriken);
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
        // Jato d'água (Q da Guardiã): jorro de água ondulando, com gotas e espirro na ponta (desenhado a cada quadro).
        this.sprite = scene.add.sprite(x, y, FX.energyball).setVisible(false);
        this.angleOffset = POINTS_UP;
        this.jet = { g: scene.add.graphics({ x, y }).setDepth(49), x, y };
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
    if (this.jet) {
      const { g } = this.jet;
      const len = Math.hypot(x - this.jet.x, y - this.jet.y);
      if (len > 0.5) g.setRotation(Math.atan2(y - this.jet.y, x - this.jet.x));
      drawJet(g, len, this.scene.time.now);
    }
    if (this.beam) drawBeam(this.beam.g, this.beam.x, this.beam.y, x, y, this.beam.colors);
  }

  destroy(): void {
    this.scene.tweens.killTweensOf(this.sprite);
    this.sprite.destroy();
    // O feixe não some de uma vez: apaga rápido onde parou.
    const g = this.beam?.g;
    if (g) this.scene.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
    const j = this.jet?.g;
    if (j) {
      // O jorro afina e some; na ponta, um espirro de gotas.
      this.scene.tweens.add({ targets: j, alpha: 0, scaleY: 0.3, duration: 260, onComplete: () => j.destroy() });
      const splash = this.scene.add.graphics({ x: this.lastX, y: this.lastY }).setDepth(49).setRotation(j.rotation);
      for (let i = 0; i < 9; i++) {
        const a = (Math.random() - 0.5) * 2.2;
        const r = 6 + Math.random() * 14;
        splash.fillStyle(i % 3 ? 0x4fc3f7 : 0xffffff, 0.9).fillCircle(Math.cos(a) * r, Math.sin(a) * r, 2 + Math.random() * 3);
      }
      this.scene.tweens.add({ targets: splash, alpha: 0, scale: 2, duration: 320, ease: "Quad.easeOut", onComplete: () => splash.destroy() });
    }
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

/** Feixe de luz: brilho largo por fora e miolo claro (Chamado da coroa). */
function drawBeam(g: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, colors: readonly number[]): void {
  g.clear();
  g.lineStyle(36, colors[0]!, 0.22).lineBetween(x1, y1, x2, y2);
  g.lineStyle(20, colors[1]!, 0.55).lineBetween(x1, y1, x2, y2);
  g.lineStyle(8, colors[2]!, 1).lineBetween(x1, y1, x2, y2);
}

/**
 * Jato d'água em coordenadas locais (sai de 0 e vai para +x até `len`), redesenhado a cada quadro:
 * jorro que ondula e engrossa um pouco para a ponta, miolo claro, gotas correndo e espirro na ponta.
 */
function drawJet(g: Phaser.GameObjects.Graphics, len: number, t: number): void {
  g.clear();
  if (len < 2) return;
  const halfAt = (s: number, base: number): number => base * (0.6 + 0.4 * Math.min(1, s / 120)) + Math.sin(s * 0.09 - t * 0.03) * 2.5;
  const sway = (s: number): number => Math.sin(s * 0.05 - t * 0.02) * 2;
  const band = (base: number): Phaser.Math.Vector2[] => {
    const top: Phaser.Math.Vector2[] = [];
    const bottom: Phaser.Math.Vector2[] = [];
    for (let s = 0; s <= len; s += Math.max(6, len / 40)) {
      top.push(new Phaser.Math.Vector2(s, sway(s) - halfAt(s, base)));
      bottom.push(new Phaser.Math.Vector2(s, sway(s) + halfAt(s, base)));
    }
    top.push(new Phaser.Math.Vector2(len, sway(len) - halfAt(len, base)));
    bottom.push(new Phaser.Math.Vector2(len, sway(len) + halfAt(len, base)));
    return top.concat(bottom.reverse());
  };
  g.fillStyle(0x0d47a1, 0.35).fillPoints(band(20), true);
  g.fillStyle(0x1e88e5, 0.75).fillPoints(band(14), true);
  g.fillStyle(0x4fc3f7, 0.9).fillPoints(band(8), true);
  // Miolo: reflexo claro em tracinhos que correm para a ponta.
  for (let s = (t * 0.4) % 28; s < len - 6; s += 28) {
    g.lineStyle(2, 0xe1f5fe, 0.9).lineBetween(s, sway(s) - 1, Math.min(len, s + 14), sway(s + 14) - 1);
  }
  // Gotas soltas pelas beiradas.
  for (let i = 0; i < len / 30; i++) {
    const s = (i * 30 + t * 0.3) % len;
    const side = i % 2 ? 1 : -1;
    g.fillStyle(0xe1f5fe, 0.8).fillCircle(s, sway(s) + side * (halfAt(s, 20) + 2 + (i % 3) * 2), 2);
  }
  // Ponta: bolha de água com espuma e espirro para a frente.
  const tipY = sway(len);
  g.fillStyle(0x4fc3f7, 0.95).fillCircle(len, tipY, 17);
  g.fillStyle(0xffffff, 0.95).fillCircle(len + 4, tipY - 3, 5);
  for (let i = 0; i < 5; i++) {
    const hop = (t * 0.2 + i * 9) % 26;
    const a = (i - 2) * 0.45;
    g.fillStyle(0xe1f5fe, 0.85 * (1 - hop / 26)).fillCircle(len + 8 + Math.cos(a) * hop, tipY + Math.sin(a) * hop, 2.5);
  }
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
