// Campo de distância a pé: Dijkstra a partir de um ponto fixo do mapa (base, runa, acampamento),
// feito uma vez só. Depois, a distância de qualquer lugar até esse ponto (contornando rio e paredes)
// e o caminho até ele saem de uma consulta à tabela, sem rodar A* de novo.

import type { CollisionGrid } from "../map/collision";
import type { Vec2 } from "../math";
import { canStep, DIRS, MinHeap } from "./astar";
import { hasLineOfSight, nearestWalkable } from "./findPath";

export class DistanceField {
  /** Distância a pé (em tiles) de cada tile até o objetivo; Infinity se não dá para chegar. */
  private readonly dist: Float64Array;

  constructor(
    private readonly grid: CollisionGrid,
    readonly goal: Vec2,
  ) {
    const { width, height } = grid;
    this.dist = new Float64Array(width * height).fill(Infinity);
    // O objetivo pode cair dentro de algo que bloqueia (o Ciclope no covil): parte do tile livre mais perto.
    const free = nearestWalkable(grid, goal);
    if (!free) return;
    const start = Math.floor(free.y / grid.tileSize) * width + Math.floor(free.x / grid.tileSize);
    const closed = new Uint8Array(width * height);
    const open = new MinHeap(this.dist);
    this.dist[start] = 0;
    open.push(start);
    while (open.size > 0) {
      const cur = open.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      const col = cur % width;
      const row = (cur - col) / width;
      for (const [dc, dr, cost] of DIRS) {
        // O campo é percorrido ao contrário (do objetivo para fora); como os passos são simétricos, dá na mesma.
        if (!canStep(grid, col, row, dc, dr)) continue;
        const ni = (row + dr) * width + col + dc;
        const nd = this.dist[cur]! + cost;
        if (nd < this.dist[ni]!) {
          this.dist[ni] = nd;
          open.push(ni);
        }
      }
    }
  }

  /** Tile livre do ponto (ou o vizinho livre mais perto do objetivo, se o ponto cair numa parede); -1 se nenhum. */
  private walkableTile(p: Vec2): number {
    const { grid } = this;
    const col = Math.floor(p.x / grid.tileSize);
    const row = Math.floor(p.y / grid.tileSize);
    if (!grid.isBlocked(col, row)) return row * grid.width + col;
    let best = -1;
    for (const [dc, dr] of DIRS) {
      if (grid.isBlocked(col + dc, row + dr)) continue;
      const i = (row + dr) * grid.width + col + dc;
      if (best < 0 || (this.dist[i] ?? Infinity) < (this.dist[best] ?? Infinity)) best = i;
    }
    return best;
  }

  private center(i: number): Vec2 {
    const { grid } = this;
    const col = i % grid.width;
    const row = (i - col) / grid.width;
    return { x: (col + 0.5) * grid.tileSize, y: (row + 0.5) * grid.tileSize };
  }

  /** Distância a pé (px) do ponto até o objetivo. Infinity se não dá para chegar. */
  at(p: Vec2): number {
    const i = this.walkableTile(p);
    return i < 0 ? Infinity : this.dist[i]! * this.grid.tileSize;
  }

  /**
   * Centros dos tiles do caminho de `from` até o objetivo, descendo o campo, até somar `maxPx` de
   * caminho (ou chegar). Não inclui o tile de `from`.
   */
  route(from: Vec2, maxPx: number): Vec2[] {
    const { grid } = this;
    const out: Vec2[] = [];
    let cur = this.walkableTile(from);
    if (cur < 0 || !Number.isFinite(this.dist[cur]!)) return out;
    let walked = 0;
    while (this.dist[cur]! > 0 && walked < maxPx) {
      const col = cur % grid.width;
      const row = (cur - col) / grid.width;
      let next = -1;
      let nextCost = 0;
      for (const [dc, dr, cost] of DIRS) {
        if (!canStep(grid, col, row, dc, dr)) continue;
        const ni = (row + dr) * grid.width + col + dc;
        if (this.dist[ni]! < this.dist[cur]! && (next < 0 || this.dist[ni]! < this.dist[next]!)) {
          next = ni;
          nextCost = cost;
        }
      }
      if (next < 0) break;
      cur = next;
      walked += nextCost * grid.tileSize;
      out.push(this.center(cur));
    }
    return out;
  }

  /**
   * Ponto até onde dá para ir em linha reta, a partir de `from`, seguindo o caminho até o objetivo
   * por até `maxPx`. Serve para mirar um salto ou dar uns passos "na direção da base" sem bater
   * na parede ou cair no rio. Sem caminho, devolve o próprio `from`.
   */
  stepToward(from: Vec2, maxPx: number): Vec2 {
    const route = this.route(from, maxPx);
    for (let i = route.length - 1; i >= 0; i--) {
      if (hasLineOfSight(this.grid, from, route[i]!)) return route[i]!;
    }
    return route[0] ?? { x: from.x, y: from.y };
  }
}
