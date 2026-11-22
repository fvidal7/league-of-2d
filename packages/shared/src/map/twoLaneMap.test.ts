import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TILE_SIZE, TOWER, isCampMonsterKind } from "../balance";
import { CollisionGrid } from "./collision";
import { formatTiledJson } from "./formatTiledJson";
import { BushMap } from "./bushes";
import { MAPS } from "./gameMap";
import { TWO_LANE_HEIGHT_TILES, TWO_LANE_LAYOUT as L, TWO_LANE_WIDTH_TILES, generateTwoLaneMap } from "./generateTwoLaneMap";
import { getMonsterSpawns, getObjectLayer, getProperty, getRuneSpawns, getSpawnPoint, getTileLayer } from "./index";
import { Tile } from "./tiles";

const map = generateTwoLaneMap();
const grid = CollisionGrid.fromMap(map);
const ground = getTileLayer(map, "ground").data;
const at = ([c, r]: [number, number]) => ground[r * map.width + c];
const mirror = (c: number) => TWO_LANE_WIDTH_TILES - 1 - c;
const TEAMS = ["blue", "red"] as const;

function toTile(p: { x: number; y: number }): [number, number] {
  return [Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE)];
}

/** Busca em largura no grid: existe caminho andável entre os dois tiles? */
function reachable(from: [number, number], to: [number, number]): boolean {
  const seen = new Uint8Array(grid.width * grid.height);
  const queue: [number, number][] = [from];
  seen[from[1] * grid.width + from[0]] = 1;
  for (let i = 0; i < queue.length; i++) {
    const [c, r] = queue[i]!;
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

describe("mapa de 2 lanes", () => {
  it("tem 100×50 tiles e o arquivo maps/twolanes.json está igual ao gerador (rode pnpm gen:map)", () => {
    expect(map.width).toBe(TWO_LANE_WIDTH_TILES);
    expect(map.height).toBe(TWO_LANE_HEIGHT_TILES);
    const file = readFileSync(new URL("../../maps/twolanes.json", import.meta.url), "utf8");
    expect(file.replace(/\r\n/g, "\n")).toBe(formatTiledJson(map));
    expect(MAPS.lane2.tiled).toEqual(map);
  });

  it("a colisão é espelhada entre os lados e a borda é bloqueada", () => {
    for (let r = 0; r < grid.height; r++) {
      for (let c = 0; c < grid.width; c++) {
        expect(grid.isBlocked(c, r), `tile ${c},${r}`).toBe(grid.isBlocked(mirror(c), r));
      }
    }
    for (let c = 0; c < grid.width; c++) {
      expect(grid.isBlocked(c, 0)).toBe(true);
      expect(grid.isBlocked(c, grid.height - 1)).toBe(true);
    }
  });

  it("por time: nexus e torre interna e externa em cada lane, em tiles livres", () => {
    const towers = getObjectLayer(map, "objects").objects.filter((o) => o.type === "tower");
    for (const team of TEAMS) {
      const mine = towers.filter((t) => getProperty(t, "team") === team);
      const keys = mine.map((t) => `${getProperty(t, "tier")}:${getProperty(t, "lane")}`).sort();
      expect(keys).toEqual(["inner:bot", "inner:top", "nexus:", "outer:bot", "outer:top"]);
    }
    for (const obj of getObjectLayer(map, "objects").objects) {
      if (obj.point) expect(grid.isBlockedAt(obj.x, obj.y), obj.name).toBe(false);
    }
  });

  it("as duas lanes são andáveis de ponta a ponta, pela pedra, e a base chega nelas", () => {
    expect(MAPS.lane2.lanes.map((l) => l.id).sort()).toEqual(["bot", "top"]);
    for (const lane of MAPS.lane2.lanes) {
      const pts = lane.points;
      for (let i = 1; i < pts.length; i++) {
        // Cada trecho é reto (horizontal ou vertical) e todo de chão livre.
        const [a, b] = [toTile(pts[i - 1]!), toTile(pts[i]!)];
        expect(a[0] === b[0] || a[1] === b[1], `${lane.id} trecho ${i}`).toBe(true);
        const steps = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        for (let s = 0; s <= steps; s++) {
          const c = a[0] + Math.sign(b[0] - a[0]) * s;
          const r = a[1] + Math.sign(b[1] - a[1]) * s;
          expect(grid.isBlocked(c, r), `${lane.id} em ${c},${r}`).toBe(false);
        }
      }
      for (const team of TEAMS) {
        expect(reachable(toTile(getSpawnPoint(map, team)), toTile(pts[0]!))).toBe(true);
        expect(reachable(toTile(getSpawnPoint(map, team)), toTile(pts[pts.length - 1]!))).toBe(true);
      }
    }
    // A lane (fora da base) é de pedra ou ponte.
    for (const lane of Object.values(L.lanes)) {
      for (let c = L.laneStartCol; c < TWO_LANE_WIDTH_TILES - L.laneStartCol; c++) {
        expect([Tile.STONE, Tile.BRIDGE], `lane em ${c},${lane.top}`).toContain(at([c, lane.top]));
      }
    }
  });

  it("covil e runa: ilhas no eixo do espelho, alcançáveis dos dois lados", () => {
    const ciclope = getMonsterSpawns(map).find((m) => m.kind === "ciclope")!;
    const runa = getRuneSpawns(map)[0]!;
    for (const p of [ciclope, runa]) {
      expect(p.x).toBe((TWO_LANE_WIDTH_TILES / 2) * TILE_SIZE);
      expect(at(toTile(p))).toBe(Tile.LAIR);
      for (const team of TEAMS) expect(reachable(toTile(getSpawnPoint(map, team)), toTile(p))).toBe(true);
    }
    expect(ciclope.y).toBeLessThan(runa.y);
  });

  it("acampamentos: 3 por lado, espelhados, fora do alcance das torres e alcançáveis da base", () => {
    const camps = getMonsterSpawns(map).filter((m) => m.camp);
    const ids = [...new Set(camps.map((m) => m.camp))].sort();
    expect(ids).toEqual(["cogumelos_azul", "cogumelos_vermelho", "slime_azul", "slime_vermelho", "urso_azul", "urso_vermelho"]);
    const towers = getObjectLayer(map, "objects").objects.filter((o) => o.type === "tower");
    for (const m of camps) {
      expect(isCampMonsterKind(m.kind), m.id).toBe(true);
      expect(at(toTile(m)), m.id).toBe(Tile.TRAIL);
      for (const t of towers) {
        expect(Math.hypot(t.x - m.x, t.y - m.y), `${m.id} × ${t.name}`).toBeGreaterThan(TOWER.range);
      }
      for (const team of TEAMS) expect(reachable(toTile(getSpawnPoint(map, team)), toTile(m)), m.id).toBe(true);
      const twin = camps.find((o) => o.kind === m.kind && o.x === TWO_LANE_WIDTH_TILES * TILE_SIZE - m.x && o.y === m.y);
      expect(twin, m.id).toBeDefined();
    }
  });

  it("nenhum arbusto tem o centro no alcance de uma torre (ela revelaria quem se esconde)", () => {
    const towers = getObjectLayer(map, "objects").objects.filter((o) => o.type === "tower" && getProperty(o, "tier") !== "nexus");
    for (const b of L.bushes) {
      for (const left of [b.left, mirror(b.right)]) {
        const center = { x: (left + (b.right - b.left + 1) / 2) * TILE_SIZE, y: ((b.top + b.bottom + 1) / 2) * TILE_SIZE };
        for (const t of towers) {
          const d = Math.hypot(center.x - t.x, center.y - t.y);
          expect(d, `arbusto em ${left},${b.top} e ${t.name}`).toBeGreaterThan(TOWER.range);
        }
      }
    }
  });

  it("arbustos: um por retângulo do layout em cada lado; trilhas andáveis", () => {
    const bushes = BushMap.fromMap(map);
    expect(bushes.count).toBe(L.bushes.length * 2);
    for (const b of L.bushes) {
      const region = bushes.regionAtTile(b.left, b.top);
      expect(region).toBeGreaterThanOrEqual(0);
      expect(bushes.regionAtTile(b.right, b.bottom)).toBe(region);
      expect(bushes.regionAtTile(mirror(b.left), b.top)).not.toBe(region);
      expect(reachable(toTile(getSpawnPoint(map, "blue")), [b.left, b.top]), `arbusto em ${b.left},${b.top}`).toBe(true);
    }
    for (const t of L.trails) {
      for (let r = t.top; r <= t.bottom; r++) {
        for (let c = t.left; c <= t.right; c++) expect(grid.isBlocked(c, r), `trilha em ${c},${r}`).toBe(false);
      }
    }
  });

  it("a loja é o retângulo da base de cada time", () => {
    const shop = MAPS.lane2.shops.blue;
    const spawn = MAPS.lane2.spawns.blue;
    expect(spawn.x).toBeGreaterThan(shop.x);
    expect(spawn.x).toBeLessThan(shop.x + shop.width);
    expect(spawn.y).toBeGreaterThan(shop.y);
    expect(spawn.y).toBeLessThan(shop.y + shop.height);
    expect(MAPS.lane2.shops.red.x).toBe(TWO_LANE_WIDTH_TILES * TILE_SIZE - shop.x - shop.width);
  });
});
