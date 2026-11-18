import type { TiledMap } from "./tiled";
import { getTileLayer } from "./tiled";

/** Grid de colisão em tiles, gerado a partir da camada "collision" do mapa. */
export class CollisionGrid {
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  private readonly blocked: Uint8Array;

  constructor(width: number, height: number, tileSize: number, blocked: Uint8Array) {
    this.width = width;
    this.height = height;
    this.tileSize = tileSize;
    this.blocked = blocked;
  }

  static fromMap(map: TiledMap): CollisionGrid {
    const layer = getTileLayer(map, "collision");
    const blocked = new Uint8Array(layer.data.length);
    layer.data.forEach((gid, i) => (blocked[i] = gid !== 0 ? 1 : 0));
    return new CollisionGrid(map.width, map.height, map.tilewidth, blocked);
  }

  /**
   * Cópia do grid com círculos marcados como bloqueados (estruturas fixas, como torres).
   * Um tile entra quando o círculo avança mais que `slack` px dentro dele.
   */
  withBlockedCircles(circles: readonly { x: number; y: number; r: number }[], slack = 4): CollisionGrid {
    const blocked = new Uint8Array(this.blocked);
    const s = this.tileSize;
    for (const c of circles) {
      const minCol = Math.floor((c.x - c.r) / s);
      const maxCol = Math.floor((c.x + c.r) / s);
      const minRow = Math.floor((c.y - c.r) / s);
      const maxRow = Math.floor((c.y + c.r) / s);
      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          if (!this.inBounds(col, row)) continue;
          // Ponto do tile mais perto do centro do círculo.
          const nx = Math.max(col * s, Math.min(c.x, (col + 1) * s));
          const ny = Math.max(row * s, Math.min(c.y, (row + 1) * s));
          if (Math.hypot(nx - c.x, ny - c.y) < c.r - slack) blocked[row * this.width + col] = 1;
        }
      }
    }
    return new CollisionGrid(this.width, this.height, this.tileSize, blocked);
  }

  inBounds(col: number, row: number): boolean {
    return col >= 0 && row >= 0 && col < this.width && row < this.height;
  }

  /** Fora do mapa conta como bloqueado. */
  isBlocked(col: number, row: number): boolean {
    if (!this.inBounds(col, row)) return true;
    return this.blocked[row * this.width + col] === 1;
  }

  isBlockedAt(x: number, y: number): boolean {
    return this.isBlocked(Math.floor(x / this.tileSize), Math.floor(y / this.tileSize));
  }

  get widthPx(): number {
    return this.width * this.tileSize;
  }

  get heightPx(): number {
    return this.height * this.tileSize;
  }
}
