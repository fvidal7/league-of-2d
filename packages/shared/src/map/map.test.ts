import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAP_HEIGHT_TILES, MAP_WIDTH_TILES, TILE_SIZE } from "../balance";
import { CollisionGrid } from "./collision";
import { formatTiledJson } from "./formatTiledJson";
import { generateLaneMap, mirrorCol } from "./generateLaneMap";
import { getObjectLayer, getProperty, getSpawnPoint, getTileLayer, laneMap } from "./index";

const map = generateLaneMap();
const grid = CollisionGrid.fromMap(map);

function toTile(p: { x: number; y: number }): [number, number] {
  return [Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE)];
}

/** Busca em largura no grid: existe caminho andável entre os dois tiles? */
function reachable(from: [number, number], to: [number, number]): boolean {
  const seen = new Uint8Array(grid.width * grid.height);
  const queue: [number, number][] = [from];
  seen[from[1] * grid.width + from[0]] = 1;
  while (queue.length > 0) {
    const [c, r] = queue.shift()!;
    if (c === to[0] && r === to[1]) return true;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nc = c + dc;
      const nr = r + dr;
      if (grid.isBlocked(nc, nr) || seen[nr * grid.width + nc]) continue;
      seen[nr * grid.width + nc] = 1;
      queue.push([nc, nr]);
    }
  }
  return false;
}

describe("mapa da lane", () => {
  it("tem o tamanho definido em balance.ts", () => {
    expect(map.width).toBe(MAP_WIDTH_TILES);
    expect(map.height).toBe(MAP_HEIGHT_TILES);
    expect(getTileLayer(map, "ground").data).toHaveLength(MAP_WIDTH_TILES * MAP_HEIGHT_TILES);
  });

  it("o arquivo maps/lane.json está igual ao gerador (rode pnpm gen:map)", () => {
    const file = readFileSync(new URL("../../maps/lane.json", import.meta.url), "utf8");
    expect(file.replace(/\r\n/g, "\n")).toBe(formatTiledJson(map));
    expect(laneMap).toEqual(map);
  });

  it("a colisão é espelhada entre os lados", () => {
    for (let r = 0; r < grid.height; r++) {
      for (let c = 0; c < grid.width; c++) {
        expect(grid.isBlocked(c, r), `tile ${c},${r}`).toBe(grid.isBlocked(mirrorCol(c), r));
      }
    }
  });

  it("spawns e torres ficam em tiles livres", () => {
    for (const obj of getObjectLayer(map, "objects").objects) {
      if (obj.point) expect(grid.isBlockedAt(obj.x, obj.y), obj.name).toBe(false);
    }
  });

  it("tem 2 torres e 1 nexus por time", () => {
    const towers = getObjectLayer(map, "objects").objects.filter((o) => o.type === "tower");
    for (const team of ["blue", "red"]) {
      const tiers = towers.filter((t) => getProperty(t, "team") === team).map((t) => getProperty(t, "tier"));
      expect(tiers.sort()).toEqual(["inner", "nexus", "outer"]);
    }
  });

  it("dá para andar do spawn azul ao vermelho", () => {
    expect(reachable(toTile(getSpawnPoint(map, "blue")), toTile(getSpawnPoint(map, "red")))).toBe(true);
  });

  it("a borda do mapa é bloqueada", () => {
    for (let c = 0; c < grid.width; c++) {
      expect(grid.isBlocked(c, 0)).toBe(true);
      expect(grid.isBlocked(c, grid.height - 1)).toBe(true);
    }
  });
});
