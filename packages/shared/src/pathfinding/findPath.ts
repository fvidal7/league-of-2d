// Caminho em pixels entre dois pontos do mapa: A* nos tiles e depois suavização por linha de visão,
// para a unidade andar em linha reta sempre que possível, em vez do zigue-zague do grid.

import type { CollisionGrid } from "../map/collision";
import type { Vec2 } from "../math";
import { findTilePath, type TilePos } from "./astar";

/** Folga lateral (px) exigida na linha de visão, para a unidade não raspar nas paredes. */
export const PATH_CLEARANCE = 10;
const SAMPLE_STEP = 4;
const MAX_GOAL_SEARCH_RADIUS = 6;

/** Segmento livre de obstáculos, considerando a folga para os lados. */
export function hasLineOfSight(grid: CollisionGrid, a: Vec2, b: Vec2, clearance = PATH_CLEARANCE): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(len / SAMPLE_STEP));
  // Vetor perpendicular unitário para checar as laterais.
  const px = len > 0 ? -dy / len : 0;
  const py = len > 0 ? dx / len : 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + dx * t;
    const y = a.y + dy * t;
    if (grid.isBlockedAt(x, y)) return false;
    if (clearance > 0) {
      if (grid.isBlockedAt(x + px * clearance, y + py * clearance)) return false;
      if (grid.isBlockedAt(x - px * clearance, y - py * clearance)) return false;
    }
  }
  return true;
}

function toTile(grid: CollisionGrid, p: Vec2): TilePos {
  return { col: Math.floor(p.x / grid.tileSize), row: Math.floor(p.y / grid.tileSize) };
}

function tileCenter(grid: CollisionGrid, t: TilePos): Vec2 {
  return { x: (t.col + 0.5) * grid.tileSize, y: (t.row + 0.5) * grid.tileSize };
}

/** Se o ponto cair num tile bloqueado, devolve o centro do tile livre mais próximo dele. */
export function nearestWalkable(grid: CollisionGrid, p: Vec2): Vec2 | null {
  const t = toTile(grid, p);
  if (!grid.isBlocked(t.col, t.row)) return p;
  let best: Vec2 | null = null;
  let bestDist = Infinity;
  for (let r = 1; r <= MAX_GOAL_SEARCH_RADIUS && !best; r++) {
    for (let row = t.row - r; row <= t.row + r; row++) {
      for (let col = t.col - r; col <= t.col + r; col++) {
        if (Math.max(Math.abs(col - t.col), Math.abs(row - t.row)) !== r) continue; // só o anel
        if (grid.isBlocked(col, row)) continue;
        const c = tileCenter(grid, { col, row });
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
    }
  }
  return best;
}

/** Custo extra do tile no ponto (0 sem mapa de custo ou fora dele). */
function costAt(grid: CollisionGrid, cost: ArrayLike<number> | undefined, p: Vec2): number {
  if (!cost) return 0;
  const t = toTile(grid, p);
  return grid.inBounds(t.col, t.row) ? cost[t.row * grid.width + t.col]! : 0;
}

/**
 * Dá para ir de `a` a `b` em linha reta? Além da linha de visão, com custo extra o atalho não pode
 * passar por tile mais caro que as duas pontas (senão cortaria a área que o A* contornou).
 */
function canShortcut(grid: CollisionGrid, a: Vec2, b: Vec2, cost?: ArrayLike<number>): boolean {
  if (!hasLineOfSight(grid, a, b)) return false;
  if (!cost) return true;
  const limit = Math.max(costAt(grid, cost, a), costAt(grid, cost, b));
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(len / (grid.tileSize / 2)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (costAt(grid, cost, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }) > limit) return false;
  }
  return true;
}

/** Remove pontos intermediários que dá para pular em linha reta. */
function smooth(grid: CollisionGrid, points: Vec2[], cost?: ArrayLike<number>): Vec2[] {
  if (points.length <= 2) return points;
  const out: Vec2[] = [points[0]!];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let next = anchor + 1;
    for (let i = points.length - 1; i > anchor + 1; i--) {
      if (canShortcut(grid, points[anchor]!, points[i]!, cost)) {
        next = i;
        break;
      }
    }
    out.push(points[next]!);
    anchor = next;
  }
  return out;
}

export interface PathOptions {
  /** Custo extra (em tiles) para entrar em cada tile, índice `row * width + col`. Ver findTilePath. */
  extraCost?: ArrayLike<number>;
}

/**
 * Pontos (px) a percorrer de `from` até `to`, sem incluir `from`.
 * Vazio se não houver para onde andar.
 */
export function findPath(grid: CollisionGrid, from: Vec2, to: Vec2, options: PathOptions = {}): Vec2[] {
  const { extraCost } = options;
  const goal = nearestWalkable(grid, to);
  if (!goal) return [];
  if (Math.hypot(goal.x - from.x, goal.y - from.y) <= 0.5) return [];

  // Caminho livre em linha reta: não precisa de A*.
  if (canShortcut(grid, from, goal, extraCost)) return [goal];

  const tiles = findTilePath(grid, toTile(grid, from), toTile(grid, goal), extraCost);
  if (!tiles || tiles.length === 0) return [];

  const lastTile = tiles[tiles.length - 1]!;
  const reachedGoalTile = toTile(grid, goal);
  const reached = lastTile.col === reachedGoalTile.col && lastTile.row === reachedGoalTile.row;

  // Pontos: posição atual, centros dos tiles intermediários e o destino exato (se alcançado).
  const points: Vec2[] = [from];
  for (let i = 1; i < tiles.length - 1; i++) points.push(tileCenter(grid, tiles[i]!));
  if (tiles.length > 1 || reached) points.push(reached ? goal : tileCenter(grid, lastTile));

  const smoothed = smooth(grid, points, extraCost);
  smoothed.shift();
  // Descarta passos minúsculos (clique em cima da própria unidade).
  return smoothed.filter((p, i) => i > 0 || Math.hypot(p.x - from.x, p.y - from.y) > 0.5);
}
