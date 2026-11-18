// Colisão suave entre unidades: quem está sobreposto é empurrado para fora aos poucos.
// Não entra no A*; só evita que heróis e minions fiquem empilhados no mesmo ponto.
// Torres e nexus não se mexem, mas empurram quem estiver em cima deles.

import { HERO_RADIUS, SEPARATION_STRENGTH, isCampMonsterKind, minionRadius, monsterRadius, towerRadius } from "@moba/shared";
import type { Unit } from "@moba/shared/schema";
import type { World } from "../world";

interface Body {
  unit: Unit;
  r: number;
  dx: number;
  dy: number;
}

/** Direção estável para separar duas unidades exatamente no mesmo ponto. */
function fallbackAngle(a: string, b: string): number {
  let h = 0;
  for (const ch of a + b) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((h >>> 0) % 360) * (Math.PI / 180);
}

export function updateSeparation(world: World): void {
  const { state, grid } = world;
  const bodies: Body[] = [];
  state.players.forEach((h) => {
    if (!h.dead) bodies.push({ unit: h, r: HERO_RADIUS, dx: 0, dy: 0 });
  });
  state.minions.forEach((m) => {
    if (!m.dead) bodies.push({ unit: m, r: minionRadius(m.kind), dx: 0, dy: 0 });
  });
  // Monstros de acampamento andam; o Ciclope não (ele já bloqueia o grid).
  state.monsters.forEach((m) => {
    if (!m.dead && isCampMonsterKind(m.kind)) bodies.push({ unit: m, r: monsterRadius(m.kind), dx: 0, dy: 0 });
  });

  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i]!;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j]!;
      let nx = b.unit.x - a.unit.x;
      let ny = b.unit.y - a.unit.y;
      const minDist = a.r + b.r;
      if (Math.abs(nx) >= minDist || Math.abs(ny) >= minDist) continue;
      const d = Math.hypot(nx, ny);
      if (d >= minDist) continue;
      if (d > 0.001) {
        nx /= d;
        ny /= d;
      } else {
        const ang = fallbackAngle(a.unit.id, b.unit.id);
        nx = Math.cos(ang);
        ny = Math.sin(ang);
      }
      const push = ((minDist - d) * SEPARATION_STRENGTH) / 2;
      a.dx -= nx * push;
      a.dy -= ny * push;
      b.dx += nx * push;
      b.dy += ny * push;
    }

    state.towers.forEach((t) => {
      if (t.dead) return;
      const minDist = a.r + towerRadius(t.tier);
      const nx = a.unit.x - t.x;
      const ny = a.unit.y - t.y;
      const d = Math.hypot(nx, ny);
      if (d >= minDist || d < 0.001) return;
      const push = (minDist - d) * SEPARATION_STRENGTH;
      a.dx += (nx / d) * push;
      a.dy += (ny / d) * push;
    });
  }

  for (const body of bodies) {
    if (body.dx === 0 && body.dy === 0) continue;
    const x = body.unit.x + body.dx;
    const y = body.unit.y + body.dy;
    // Nunca empurra para dentro de parede ou água; tenta cada eixo separado antes de desistir.
    if (!grid.isBlockedAt(x, y)) {
      body.unit.x = x;
      body.unit.y = y;
    } else if (!grid.isBlockedAt(x, body.unit.y)) {
      body.unit.x = x;
    } else if (!grid.isBlockedAt(body.unit.x, y)) {
      body.unit.y = y;
    }
  }
}
