import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TILE_SIZE } from "../balance";
import { BushMap } from "./bushes";
import { CollisionGrid } from "./collision";
import { formatTiledJson } from "./formatTiledJson";
import { MAPS, lanePicks, mapForMatch } from "./gameMap";
import { ARENA_LAYOUT, generateArenaMap } from "./generateArenaMap";
import { getObjectLayer, getSpawnPoint } from "./index";

const map = generateArenaMap();
const grid = CollisionGrid.fromMap(map);

/** Todos os tiles andáveis alcançáveis a partir de um tile (busca em largura). */
function walkableFrom(c0: number, r0: number): Set<number> {
  const seen = new Set<number>([r0 * grid.width + c0]);
  const queue: [number, number][] = [[c0, r0]];
  for (let i = 0; i < queue.length; i++) {
    const [c, r] = queue[i]!;
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nc = c + dc;
      const nr = r + dr;
      const key = nr * grid.width + nc;
      if (grid.isBlocked(nc, nr) || seen.has(key)) continue;
      seen.add(key);
      queue.push([nc, nr]);
    }
  }
  return seen;
}

describe("mapa da arena", () => {
  it("o JSON salvo é o que o gerador produz (rode pnpm gen:map)", () => {
    const saved = readFileSync(new URL("../../maps/arena.json", import.meta.url), "utf8");
    expect(saved).toBe(formatTiledJson(map));
  });

  it("tem o tamanho do layout e só bases, nascimentos e a zona (sem lane, torre, monstro nem runa)", () => {
    expect([map.width, map.height]).toEqual([ARENA_LAYOUT.width, ARENA_LAYOUT.height]);
    const types = new Set(getObjectLayer(map, "objects").objects.map((o) => o.type));
    expect([...types].sort()).toEqual(["shop", "spawn", "zone"]);
    // A zona fica no centro, igual para os dois times.
    expect(MAPS.arena.zones).toEqual([{ x: (map.width * TILE_SIZE) / 2, y: (map.height * TILE_SIZE) / 2 }]);
    expect(MAPS.arena.arena).toBe(true);
    expect(MAPS.arena.lanes).toEqual([]);
    expect(lanePicks(MAPS.arena)).toEqual([""]);
  });

  it("os nascimentos são espelhados e todo chão andável se alcança da base azul", () => {
    const blue = getSpawnPoint(map, "blue");
    const red = getSpawnPoint(map, "red");
    expect(red.x).toBe(map.width * TILE_SIZE - blue.x);
    expect(red.y).toBe(blue.y);
    const reach = walkableFrom(Math.floor(blue.x / TILE_SIZE), Math.floor(blue.y / TILE_SIZE));
    let walkable = 0;
    for (let r = 0; r < grid.height; r++) for (let c = 0; c < grid.width; c++) if (!grid.isBlocked(c, r)) walkable++;
    expect(reach.size).toBe(walkable);
    expect(reach.has(Math.floor(red.y / TILE_SIZE) * grid.width + Math.floor(red.x / TILE_SIZE))).toBe(true);
  });

  it("tem arbustos dos dois lados e no meio", () => {
    expect(BushMap.fromMap(map).count).toBeGreaterThanOrEqual(8);
  });

  it("os modos arena e zona usam a arena em qualquer formato", () => {
    for (const size of [1, 2, 3, 4]) {
      expect(mapForMatch("arena", size)).toBe("arena");
      expect(mapForMatch("zona", size)).toBe("arena");
      expect(mapForMatch("moba", size)).toBe(size >= 3 ? "lane2" : "lane1");
    }
  });
});
