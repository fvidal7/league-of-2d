import Phaser from "phaser";
import type { Projectile } from "@moba/shared/schema";
import { FX } from "../gfx/assets";

/** Os sprites de bola do pacote apontam para cima; a flecha aponta para a direita. */
const POINTS_UP = Math.PI / 2;

/** Visual de projétil conforme o tipo; gira na direção em que está indo. */
export class ProjectileView {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly angleOffset: number;
  private readonly spins: boolean;
  private lastX: number;
  private lastY: number;

  /** `aim`: para onde o projétil aponta ao nascer (antes de começar a andar). */
  constructor(scene: Phaser.Scene, projectile: Projectile, aim?: { x: number; y: number }) {
    const { x, y } = projectile;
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
        // Chamado da coroa (W da Princesa): luz dourada.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(2.2).setTint(0xffd166).play(FX.energyball);
        this.angleOffset = POINTS_UP;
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
      default:
        // Ataque básico à distância: bolinha de energia, avermelhada no time vermelho.
        this.sprite = scene.add.sprite(x, y, FX.energyball).setScale(1.25).play(FX.energyball);
        if (projectile.ownerTeam === "red") this.sprite.setTint(0xff9a9a);
        this.angleOffset = POINTS_UP;
    }
    if (!this.spins && aim) this.sprite.setRotation(Math.atan2(aim.y - y, aim.x - x) + this.angleOffset);
    this.sprite.setDepth(50);
  }

  setPosition(x: number, y: number): void {
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    if (!this.spins && Math.hypot(dx, dy) > 0.5) this.sprite.setRotation(Math.atan2(dy, dx) + this.angleOffset);
    this.lastX = x;
    this.lastY = y;
    this.sprite.setPosition(x, y);
  }

  destroy(): void {
    this.sprite.destroy();
  }
}
