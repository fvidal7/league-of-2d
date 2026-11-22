// Peças comuns aos geradores de mapa: sorteio determinístico, a metade azul em tiles, o espelho
// para o lado vermelho e a montagem do JSON no formato do Tiled.

import { TILE_SIZE } from "../balance";
import type { TiledMap, TiledObject, TiledProperty } from "./tiled";
import {
  BLOCKING_TILES,
  Tile,
  TILE_COUNT,
  TILESET_MARGIN,
  TILESET_NAME,
  TILESET_SPACING,
  type TileId,
} from "./tiles";

/** Retângulo de tiles (inclusive nas quatro bordas). */
export interface TileRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Centro de um tile em px. */
export function tileCenter(col: number, row: number): { x: number; y: number } {
  return { x: col * TILE_SIZE + TILE_SIZE / 2, y: row * TILE_SIZE + TILE_SIZE / 2 };
}

/** Metade azul do mapa (colunas 0..half-1), começando em grama com manchas de grama escura. */
export class HalfGrid {
  readonly rows: TileId[][] = [];

  constructor(
    readonly half: number,
    readonly height: number,
    rand: () => number,
  ) {
    for (let y = 0; y < height; y++) {
      const row: TileId[] = [];
      for (let x = 0; x < half; x++) row.push(rand() < 0.22 ? Tile.GRASS_DARK : Tile.GRASS);
      this.rows.push(row);
    }
  }

  set(x: number, y: number, tile: TileId): void {
    if (x >= 0 && x < this.half && y >= 0 && y < this.height) this.rows[y]![x] = tile;
  }

  get(x: number, y: number): TileId | undefined {
    return this.rows[y]?.[x];
  }

  fill(r: TileRect, tile: TileId | ((x: number, y: number) => TileId)): void {
    for (let y = r.top; y <= r.bottom; y++) {
      for (let x = r.left; x <= r.right; x++) this.set(x, y, typeof tile === "function" ? tile(x, y) : tile);
    }
  }
}

/** Objetos do mapa (pontos, retângulos e polylines), com ids em ordem. */
export class ObjectWriter {
  readonly objects: TiledObject[] = [];
  private nextId = 1;

  get nextObjectId(): number {
    return this.nextId;
  }

  point(name: string, type: string, x: number, y: number, properties: TiledProperty[]): void {
    this.objects.push({
      id: this.nextId++,
      name,
      type,
      x,
      y,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      point: true,
      properties,
    });
  }

  rect(name: string, type: string, x: number, y: number, width: number, height: number, properties: TiledProperty[]): void {
    this.objects.push({ id: this.nextId++, name, type, x, y, width, height, rotation: 0, visible: true, properties });
  }

  polyline(name: string, type: string, points: { x: number; y: number }[], properties: TiledProperty[]): void {
    this.objects.push({
      id: this.nextId++,
      name,
      type,
      properties,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      polyline: points,
    });
  }
}

export const stringProp = (name: string, value: string): TiledProperty => ({ name, type: "string", value });

/**
 * Monta o mapa inteiro: a metade azul, o espelho dela (a base azul vira vermelha) e os objetos.
 * `width` é a largura total em tiles (o dobro da metade).
 */
export function assembleTiledMap(left: HalfGrid, objects: ObjectWriter): TiledMap {
  const W = left.half * 2;
  const H = left.height;
  const ground: number[] = [];
  const collision: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const src = left.rows[y]![x < left.half ? x : W - 1 - x]!;
      const tile = x < left.half ? src : src === Tile.BASE_BLUE ? Tile.BASE_RED : src;
      ground.push(tile);
      collision.push(BLOCKING_TILES.has(tile) ? Tile.COLLISION : 0);
    }
  }
  const columns = TILE_COUNT;
  return {
    type: "map",
    version: "1.10",
    tiledversion: "1.11.0",
    orientation: "orthogonal",
    renderorder: "right-down",
    infinite: false,
    width: W,
    height: H,
    tilewidth: TILE_SIZE,
    tileheight: TILE_SIZE,
    nextlayerid: 4,
    nextobjectid: objects.nextObjectId,
    layers: [
      { type: "tilelayer", id: 1, name: "ground", width: W, height: H, x: 0, y: 0, opacity: 1, visible: true, data: ground },
      {
        type: "tilelayer",
        id: 2,
        name: "collision",
        width: W,
        height: H,
        x: 0,
        y: 0,
        opacity: 0.5,
        visible: false,
        data: collision,
      },
      {
        type: "objectgroup",
        id: 3,
        name: "objects",
        x: 0,
        y: 0,
        opacity: 1,
        visible: true,
        draworder: "topdown",
        objects: objects.objects,
      },
    ],
    tilesets: [
      {
        firstgid: 1,
        name: TILESET_NAME,
        image: "placeholder.png",
        imagewidth: TILESET_MARGIN * 2 + columns * TILE_SIZE + (columns - 1) * TILESET_SPACING,
        imageheight: TILESET_MARGIN * 2 + TILE_SIZE,
        tilewidth: TILE_SIZE,
        tileheight: TILE_SIZE,
        tilecount: TILE_COUNT,
        columns,
        margin: TILESET_MARGIN,
        spacing: TILESET_SPACING,
      },
    ],
  };
}
