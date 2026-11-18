import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAP_HEIGHT_TILES, MAP_WIDTH_TILES, TILE_SIZE, TOWER } from "../balance";
import { CollisionGrid } from "./collision";
import { formatTiledJson } from "./formatTiledJson";
import { BushMap } from "./bushes";
import { LANE_CENTER_Y, LAYOUT, generateLaneMap, mirrorCol } from "./generateLaneMap";
import { getMonsterSpawns, getObjectLayer, getProperty, getRuneSpawns, getSpawnPoint, getTileLayer, laneMap } from "./index";
import { Tile } from "./tiles";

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

  it("arbustos: um por retângulo do layout em cada lado, todos alcançáveis do spawn", () => {
    const bushes = BushMap.fromMap(map);
    expect(bushes.count).toBe(LAYOUT.bushes.length * 2);
    const spawn = toTile(getSpawnPoint(map, "blue"));
    const ground = getTileLayer(map, "ground").data;
    for (const b of LAYOUT.bushes) {
      // Cada retângulo é um arbusto só, e o espelhado é outro.
      const region = bushes.regionAtTile(b.left, b.top);
      expect(region).toBeGreaterThanOrEqual(0);
      expect(bushes.regionAtTile(b.right, b.bottom)).toBe(region);
      expect(bushes.regionAtTile(mirrorCol(b.left), b.top)).not.toBe(region);
      expect(ground[b.top * map.width + b.left]).toBe(Tile.BUSH);
      expect(grid.isBlocked(b.left, b.top)).toBe(false);
      expect(reachable(spawn, [b.left, b.top]), `arbusto em ${b.left},${b.top}`).toBe(true);
    }
    expect(bushes.regionAt(0, 0)).toBe(-1);
  });

  it("arbustos da zona neutra têm o centro fora do alcance da torre externa", () => {
    // A torre externa azul revela os vermelhos escondidos perto dela; o arbusto ainda precisa servir.
    const outer = LAYOUT.towers.outer;
    const tower = { x: (outer + 0.5) * TILE_SIZE, y: LANE_CENTER_Y };
    for (const b of LAYOUT.bushes.filter((b) => b.left > outer)) {
      const center = { x: ((b.left + b.right + 1) / 2) * TILE_SIZE, y: ((b.top + b.bottom + 1) / 2) * TILE_SIZE };
      const d = Math.hypot(center.x - tower.x, center.y - tower.y);
      expect(d, `arbusto em ${b.left},${b.top}`).toBeGreaterThan(TOWER.range);
    }
  });

  it("covil: ilha no centro do rio, com o monstro no meio e passarela dos dois lados", () => {
    const monsters = getMonsterSpawns(map);
    expect(monsters).toHaveLength(1);
    const ciclope = monsters[0]!;
    expect(ciclope.x).toBe((MAP_WIDTH_TILES / 2) * TILE_SIZE);
    const ground = getTileLayer(map, "ground").data;
    const at = ([c, r]: [number, number]) => ground[r * map.width + c];
    expect(at(toTile(ciclope))).toBe(Tile.LAIR);
    const w = LAYOUT.walkway;
    for (const team of ["blue", "red"] as const) {
      const spawn = toTile(getSpawnPoint(map, team));
      expect(reachable(spawn, toTile(ciclope)), `covil a partir do ${team}`).toBe(true);
      const col = team === "blue" ? w.left : mirrorCol(w.left);
      expect(at([col, w.top])).toBe(Tile.WALKWAY);
    }
    // Ilha: em volta do chão do covil só há água, passarela ou o próprio covil.
    const l = LAYOUT.lair;
    for (let r = l.top - 1; r <= l.bottom + 1; r++) {
      for (const c of [l.left - 1, mirrorCol(l.left - 1)]) {
        expect([Tile.WATER, Tile.WALKWAY]).toContain(at([c, r]));
      }
    }
  });

  it("runa: ilha no rio de baixo, no centro, alcançável pelos dois lados", () => {
    const runes = getRuneSpawns(map);
    expect(runes).toHaveLength(1);
    const runa = runes[0]!;
    expect(runa.x).toBe((MAP_WIDTH_TILES / 2) * TILE_SIZE);
    expect(runa.y).toBeGreaterThan(LANE_CENTER_Y);
    const ground = getTileLayer(map, "ground").data;
    expect(ground[toTile(runa)[1] * map.width + toTile(runa)[0]]).toBe(Tile.LAIR);
    for (const team of ["blue", "red"] as const) {
      expect(reachable(toTile(getSpawnPoint(map, team)), toTile(runa)), `runa a partir do ${team}`).toBe(true);
    }
  });

  it("a borda do mapa é bloqueada", () => {
    for (let c = 0; c < grid.width; c++) {
      expect(grid.isBlocked(c, 0)).toBe(true);
      expect(grid.isBlocked(c, grid.height - 1)).toBe(true);
    }
  });
});
