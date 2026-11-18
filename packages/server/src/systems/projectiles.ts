// Projéteis teleguiados: seguem o alvo e aplicam o dano ao chegar.

import { findUnit, type World } from "../world";
import { applyDamage } from "./combat";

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
