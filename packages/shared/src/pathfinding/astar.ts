// A* no grid de tiles, com 8 direções (sem cortar quina de parede).
// Se o destino for inalcançável, devolve o caminho até o tile mais próximo dele que foi alcançado.
// Opcionalmente, cada tile pode ter um custo extra para entrar (ex.: perto de uma torre inimiga),
// e o caminho contorna essas áreas quando o desvio sai mais barato.

import type { CollisionGrid } from "../map/collision";

export interface TilePos {
  col: number;
  row: number;
}

const SQRT2 = Math.SQRT2;

export const DIRS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

/** Distância octil: custo exato num grid de 8 direções sem obstáculos. */
function octile(dc: number, dr: number): number {
  const a = Math.abs(dc);
  const b = Math.abs(dr);
  return Math.max(a, b) + (SQRT2 - 1) * Math.min(a, b);
}

/** Pode ir do tile (col, row) para o vizinho (col + dc, row + dr)? Diagonal não corta quina de parede. */
export function canStep(grid: CollisionGrid, col: number, row: number, dc: number, dr: number): boolean {
  if (grid.isBlocked(col + dc, row + dr)) return false;
  return dc === 0 || dr === 0 || (!grid.isBlocked(col + dc, row) && !grid.isBlocked(col, row + dr));
}

/** Heap binário mínimo de índices de tile, ordenado por f. */
export class MinHeap {
  private readonly items: number[] = [];
  constructor(private readonly f: Float64Array) {}

  get size(): number {
    return this.items.length;
  }

  push(i: number): void {
    const items = this.items;
    items.push(i);
    let n = items.length - 1;
    while (n > 0) {
      const parent = (n - 1) >> 1;
      if (this.f[items[parent]!]! <= this.f[i]!) break;
      items[n] = items[parent]!;
      n = parent;
    }
    items[n] = i;
  }

  pop(): number {
    const items = this.items;
    const top = items[0]!;
    const last = items.pop()!;
    const len = items.length;
    if (len === 0) return top;
    // Desce o último elemento a partir da raiz até achar o lugar dele.
    const fLast = this.f[last]!;
    let n = 0;
    for (;;) {
      const l = 2 * n + 1;
      if (l >= len) break;
      const r = l + 1;
      const child = r < len && this.f[items[r]!]! < this.f[items[l]!]! ? r : l;
      if (this.f[items[child]!]! >= fLast) break;
      items[n] = items[child]!;
      n = child;
    }
    items[n] = last;
    return top;
  }
}

/**
 * Caminho de `start` até `goal` (inclusive os dois). `null` se o início estiver fora do mapa.
 * O tile inicial pode estar bloqueado (unidade encostada numa parede); os demais não.
 * `extraCost[row * width + col]` (≥ 0, em tiles) soma ao custo de entrar no tile.
 */
export function findTilePath(
  grid: CollisionGrid,
  start: TilePos,
  goal: TilePos,
  extraCost?: ArrayLike<number>,
): TilePos[] | null {
  const { width, height } = grid;
  if (!grid.inBounds(start.col, start.row)) return null;
  const size = width * height;
  const g = new Float64Array(size).fill(Infinity);
  const f = new Float64Array(size).fill(Infinity);
  const parent = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const open = new MinHeap(f);

  const startIdx = start.row * width + start.col;
  const goalIdx = goal.row * width + goal.col;
  g[startIdx] = 0;
  f[startIdx] = octile(goal.col - start.col, goal.row - start.row);
  open.push(startIdx);

  let best = startIdx;
  let bestH = f[startIdx]!;

  while (open.size > 0) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goalIdx) {
      best = cur;
      break;
    }
    const col = cur % width;
    const row = (cur - col) / width;
    const h = octile(goal.col - col, goal.row - row);
    if (h < bestH) {
      bestH = h;
      best = cur;
    }

    for (const [dc, dr, cost] of DIRS) {
      if (!canStep(grid, col, row, dc, dr)) continue;
      const nc = col + dc;
      const nr = row + dr;
      const ni = nr * width + nc;
      if (closed[ni]) continue;
      const ng = g[cur]! + cost + (extraCost ? extraCost[ni]! : 0);
      if (ng < g[ni]!) {
        g[ni] = ng;
        parent[ni] = cur;
        f[ni] = ng + octile(goal.col - nc, goal.row - nr);
        open.push(ni);
      }
    }
  }

  const path: TilePos[] = [];
  for (let i = best; i !== -1; i = parent[i]!) {
    const col = i % width;
    path.push({ col, row: (i - col) / width });
  }
  return path.reverse();
}
