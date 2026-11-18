import type Phaser from "phaser";
import type { Projectile } from "@moba/shared/schema";
import { teamColor } from "../theme";

/** Visual provisório de projétil, conforme o tipo. */
export class ProjectileView {
  private readonly shape: Phaser.GameObjects.Shape;

  constructor(scene: Phaser.Scene, projectile: Projectile) {
    switch (projectile.kind) {
      case "tower":
        this.shape = scene.add.circle(projectile.x, projectile.y, 7, 0xffb347).setStrokeStyle(2, 0xfff2c0);
        break;
      case "fireball":
        this.shape = scene.add.circle(projectile.x, projectile.y, 10, 0xff6a00).setStrokeStyle(3, 0xffd36b);
        break;
      case "arrow": {
        // Linha apontando para onde a flecha vai.
        this.shape = scene.add.rectangle(projectile.x, projectile.y, 26, 4, 0xf2e6c9).setStrokeStyle(1, 0x5a3d22);
        this.shape.setRotation(Math.atan2(projectile.targetY - projectile.y, projectile.targetX - projectile.x));
        break;
      }
      default:
        this.shape = scene.add
          .circle(projectile.x, projectile.y, 5, teamColor(projectile.ownerTeam))
          .setStrokeStyle(2, 0xffffff);
    }
    this.shape.setDepth(50);
  }

  setPosition(x: number, y: number): void {
    this.shape.setPosition(x, y);
  }

  destroy(): void {
    this.shape.destroy();
  }
}
