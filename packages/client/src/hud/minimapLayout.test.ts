import { describe, expect, it } from "vitest";
import { TILE_COUNT, Tile } from "@moba/shared";
import { MINIMAP_MAX_WIDTH, MINIMAP_TILE_COLOR, minimapRect, minimapToWorld, worldToMinimap } from "./minimapLayout";

const WORLD = { width: 3200, height: 960 };

describe("minimapa", () => {
  it("no mouse fica no canto inferior direito, com a proporção do mapa", () => {
    const r = minimapRect({ width: 1280, height: 720 }, WORLD, { touch: false, panelWidth: 470 });
    expect(r.corner).toBe("bottom");
    expect(r.width).toBe(MINIMAP_MAX_WIDTH);
    expect(r.height).toBe(90);
    expect(r.x + r.width).toBe(1280 - 12);
    expect(r.y + r.height).toBe(720 - 12);
  });

  it("encolhe para caber ao lado do painel e sobe quando não cabe", () => {
    const narrow = minimapRect({ width: 760, height: 600 }, WORLD, { touch: false, panelWidth: 470 });
    expect(narrow.corner).toBe("bottom");
    expect(narrow.x).toBeGreaterThanOrEqual(12 + 470 + 12);
    const tiny = minimapRect({ width: 600, height: 400 }, WORLD, { touch: false, panelWidth: 470 });
    expect(tiny.corner).toBe("top");
  });

  it("no toque fica em cima à esquerda, depois do entalhe", () => {
    const r = minimapRect({ width: 844, height: 390 }, WORLD, { touch: true, panelWidth: 0, insetLeft: 44 });
    expect(r.corner).toBe("topLeft");
    expect(r.x).toBe(12 + 44);
    expect(r.y).toBe(12);
    expect(r.width).toBeGreaterThanOrEqual(130);
    expect(r.width).toBeLessThanOrEqual(200);
  });

  it("converte entre mundo e minimapa nos dois sentidos, preso dentro do mapa", () => {
    const rect = { x: 100, y: 50, width: 300, height: 90 };
    const p = { x: 1600, y: 480 };
    const m = worldToMinimap(p, rect, WORLD);
    expect(m).toEqual({ x: 250, y: 95 });
    expect(minimapToWorld(m, rect, WORLD)).toEqual(p);
    expect(minimapToWorld({ x: 0, y: 1000 }, rect, WORLD)).toEqual({ x: 0, y: 960 });
  });

  it("todo tile do mapa tem cor", () => {
    for (const id of Object.values(Tile)) {
      if (id === Tile.COLLISION) continue;
      expect(MINIMAP_TILE_COLOR[id], `tile ${id}`).toBeDefined();
    }
    expect(Object.keys(MINIMAP_TILE_COLOR)).toHaveLength(TILE_COUNT - 1);
  });
});
