import { describe, expect, it } from "vitest";
import { Tile, getTileLayer, laneMap } from "@moba/shared";
import { VISUAL_TILES, decorationAt, edgePiece, groundVisual, type Grid } from "./terrainRules";

function grid(rows: string[]): Grid {
  // G = grama, S = lane, W = água, B = ponte
  const code: Record<string, number> = { G: Tile.GRASS, S: Tile.STONE, W: Tile.WATER, B: Tile.BRIDGE };
  return { width: rows[0]!.length, height: rows.length, data: rows.flatMap((r) => [...r].map((c) => code[c]!)) };
}

describe("edgePiece", () => {
  it("escolhe borda e canto do 3×3 conforme os vizinhos", () => {
    const set = { sheet: "floor" as const, nine: [0, 7] as [number, number], hStrip: [0, 10] as [number, number], vStrip: [3, 7] as [number, number], single: [3, 10] as [number, number] };
    expect(edgePiece(set, true, true, true, true)).toMatchObject({ col: 1, row: 8 }); // meio
    expect(edgePiece(set, false, true, true, true)).toMatchObject({ col: 1, row: 7 }); // borda de cima
    expect(edgePiece(set, true, false, false, true)).toMatchObject({ col: 0, row: 9 }); // canto inferior esquerdo
    expect(edgePiece(set, false, false, true, true)).toMatchObject({ col: 1, row: 10 }); // faixa horizontal
    expect(edgePiece(set, false, false, false, false)).toMatchObject({ col: 3, row: 10 }); // isolado
  });
});

describe("groundVisual", () => {
  it("a lane tem borda de grama em cima e embaixo e emenda com a ponte", () => {
    const g = grid(["GGGG", "SSBB", "SSBB", "GGWW"]);
    const at = (x: number, y: number) => VISUAL_TILES[groundVisual(g, x, y)]!;
    expect(at(1, 1)).toMatchObject({ sheet: "floor", row: 7 }); // topo da lane
    expect(at(1, 2)).toMatchObject({ sheet: "floor", row: 9 }); // base da lane
    expect(at(1, 1).col).toBe(1); // sem borda do lado da ponte
    expect(at(2, 1)).toMatchObject({ sheet: "water", col: 1, row: 12 }); // ponte: tábua de cima
    expect(at(2, 2)).toMatchObject({ sheet: "water", col: 1, row: 14 }); // ponte: tábua de baixo
  });

  it("cobre todas as células do mapa real sem erro", () => {
    const ground = getTileLayer(laneMap, "ground");
    const g: Grid = { width: ground.width, height: ground.height, data: ground.data };
    for (let y = 0; y < g.height; y++) {
      for (let x = 0; x < g.width; x++) {
        const i = groundVisual(g, x, y);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(VISUAL_TILES.length);
        decorationAt(g, x, y);
      }
    }
  });
});
