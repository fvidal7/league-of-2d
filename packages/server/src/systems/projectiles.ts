// Projéteis teleguiados: seguem o alvo e aplicam o dano ao chegar.

import { Projectile, type Unit } from "@moba/shared/schema";
import { findUnit, nextId, type World } from "../world";
import { applyDamage } from "./damage";

export type ProjectileKind = "tower" | "ranged" | "fireball" | "arrow";

export function spawnProjectile(
  world: World,
  source: Unit,
  target: Unit,
  damage: number,
  speed: number,
  kind: ProjectileKind,
): void {
  const p = new Projectile();
  p.id = nextId(world, "p");
  p.kind = kind;
  p.x = source.x;
  p.y = source.y;
  p.targetId = target.id;
  p.ownerTeam = source.team;
  p.speed = speed;
  world.state.projectiles.set(p.id, p);
  world.projectiles.set(p.id, { damage, sourceId: source.id });
}

export function updateProjectiles(world: World, dt: number): void {
  const { state } = world;
  for (const [id, p] of state.projectiles) {
    const rt = world.projectiles.get(id);
    const target = findUnit(state, p.targetId);
    if (!rt || !target || target.dead) {
      removeProjectile(world, id);
      continue;
    }
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;
    if (dist <= step) {
      applyDamage(world, target, rt.damage, rt.sourceId);
      removeProjectile(world, id);
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
  }
}

function removeProjectile(world: World, id: string): void {
  world.state.projectiles.delete(id);
  world.projectiles.delete(id);
}
