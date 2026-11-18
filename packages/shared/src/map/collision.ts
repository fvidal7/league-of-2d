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
