import type Phaser from "phaser";
import type { Projectile } from "@moba/shared/schema";
import { teamColor } from "../theme";

/** Visual provisório de projétil: bolinha brilhante na cor do time. */
export class ProjectileView {
  private readonly dot: Phaser.GameObjects.Arc;

  constructor(scene: Phaser.Scene, projectile: Projectile) {
    const isTower = projectile.kind === "tower";
    this.dot = scene.add.circle(projectile.x, projectile.y, isTower ? 7 : 5, isTower ? 0xffb347 : teamColor(projectile.ownerTeam));
    this.dot.setStrokeStyle(2, isTower ? 0xfff2c0 : 0xffffff);
    this.dot.setDepth(50);
  }

  setPosition(x: number, y: number): void {
    this.dot.setPosition(x, y);
  }

  destroy(): void {
    this.dot.destroy();
  }
}
