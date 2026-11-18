import { HEROES, MINION, type HeroType, type Vec2 } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";

/** Caminho que cada unidade móvel (herói ou minion) está seguindo. Só no servidor. */
export type PathTable = Map<string, Vec2[]>;

/**
 * Anda até `maxDist` ao longo do caminho, consumindo os pontos alcançados.
 * Altera `pos` e `path`. Devolve true quando o caminho acabou.
 */
export function advanceAlongPath(pos: Vec2, path: Vec2[], maxDist: number): boolean {
  let remaining = maxDist;
  while (path.length > 0 && remaining > 0) {
    const target = path[0]!;
    const dx = target.x - pos.x;
    const dy = target.y - pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= remaining) {
      pos.x = target.x;
      pos.y = target.y;
      remaining -= dist;
      path.shift();
    } else {
      pos.x += (dx / dist) * remaining;
      pos.y += (dy / dist) * remaining;
      remaining = 0;
    }
  }
  return path.length === 0;
}

export function heroSpeed(heroType: string): number {
  return HEROES[heroType as HeroType]?.speed ?? 0;
}

export function minionSpeed(kind: string): number {
  return kind === "ranged" ? MINION.ranged.speed : MINION.melee.speed;
}

/** Move todas as unidades vivas que têm caminho. `dt` em segundos. */
export function updateMovement(state: MatchState, paths: PathTable, dt: number): void {
  for (const [id, path] of paths) {
    const hero = state.players.get(id);
    const minion = hero ? undefined : state.minions.get(id);
    const unit = hero ?? minion;
    if (!unit || unit.dead) {
      paths.delete(id);
      continue;
    }
    const speed = hero ? heroSpeed(hero.heroType) : minionSpeed(minion!.kind);
    // Trabalha numa cópia e grava uma vez só, para gerar um único patch de x/y.
    const pos = { x: unit.x, y: unit.y };
    const done = advanceAlongPath(pos, path, speed * dt);
    unit.x = pos.x;
    unit.y = pos.y;
    if (done) paths.delete(id);
  }
}
