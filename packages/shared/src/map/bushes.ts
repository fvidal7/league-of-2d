import { Tile } from "./tiles";
import { getTileLayer, type TiledMap } from "./tiled";

/**
 * Arbustos do mapa, agrupados em regiões: tiles de arbusto vizinhos (em cruz) formam o mesmo
 * arbusto. Serve para saber se duas unidades estão "no mesmo arbusto".
 */
export class BushMap {
  /** Quantos arbustos (regiões) o mapa tem. */
  readonly count: number;

  constructor(
    readonly width: number,
    readonly height: number,
    readonly tileSize: number,
    /** Região de cada tile (-1 = não é arbusto). */
    private readonly regions: Int16Array,
  ) {
    let max = -1;
    for (const r of regions) if (r > max) max = r;
    this.count = max + 1;
  }

  static fromMap(map: TiledMap): BushMap {
    const ground = getTileLayer(map, "ground").data;
    const { width, height } = map;
    const regions = new Int16Array(width * height).fill(-1);
    let next = 0;
    for (let start = 0; start < regions.length; start++) {
      if (ground[start] !== Tile.BUSH || regions[start] !== -1) continue;
      // Preenche a região inteira a partir deste tile.
      const id = next++;
      const stack = [start];
      regions[start] = id;
      while (stack.length > 0) {
        const i = stack.pop()!;
        const col = i % width;
        const row = (i - col) / width;
        const neighbors = [
          col > 0 ? i - 1 : -1,
          col < width - 1 ? i + 1 : -1,
          row > 0 ? i - width : -1,
          row < height - 1 ? i + width : -1,
        ];
        for (const n of neighbors) {
          if (n < 0 || ground[n] !== Tile.BUSH || regions[n] !== -1) continue;
          regions[n] = id;
          stack.push(n);
        }
      }
    }
    return new BushMap(width, height, map.tilewidth, regions);
  }

  private centers?: { x: number; y: number; region: number }[];

  /** Centro (em px) de cada tile de arbusto, com o arbusto a que pertence. */
  tileCenters(): readonly { x: number; y: number; region: number }[] {
    if (!this.centers) {
      this.centers = [];
      for (let i = 0; i < this.regions.length; i++) {
        const region = this.regions[i]!;
        if (region < 0) continue;
        const col = i % this.width;
        const row = (i - col) / this.width;
        this.centers.push({ x: (col + 0.5) * this.tileSize, y: (row + 0.5) * this.tileSize, region });
      }
    }
    return this.centers;
  }

  /** Arbusto no tile (col, row), ou -1. */
  regionAtTile(col: number, row: number): number {
    if (col < 0 || row < 0 || col >= this.width || row >= this.height) return -1;
    return this.regions[row * this.width + col]!;
  }

  /** Arbusto no ponto (em px), ou -1. */
  regionAt(x: number, y: number): number {
    return this.regionAtTile(Math.floor(x / this.tileSize), Math.floor(y / this.tileSize));
  }
}
