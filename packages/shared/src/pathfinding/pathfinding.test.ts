import { describe, expect, it } from "vitest";
import { CollisionGrid } from "../map/collision";
import { getSpawnPoint, laneMap } from "../map";
import type { Vec2 } from "../math";
import { findTilePath } from "./astar";
import { findPath, hasLineOfSight, nearestWalkable } from "./findPath";
import { DistanceField } from "./distanceField";

const T = 32;

/** Grid a partir de um desenho: "#" bloqueado, "." livre. */
function gridFrom(rows: string[]): CollisionGrid {
  const height = rows.length;
  const width = rows[0]!.length;
  const blocked = new Uint8Array(width * height);
  rows.forEach((row, r) => [...row].forEach((ch, c) => (blocked[r * width + c] = ch === "#" ? 1 : 0)));
  return new CollisionGrid(width, height, T, blocked);
}

const center = (col: number, row: number): Vec2 => ({ x: (col + 0.5) * T, y: (row + 0.5) * T });

function pathLength(from: Vec2, path: Vec2[]): number {
  let len = 0;
  let prev = from;
  for (const p of path) {
    len += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return len;
}

/** Todo segmento do caminho passa só por tiles livres. */
function walkable(grid: CollisionGrid, from: Vec2, path: Vec2[]): boolean {
  let prev = from;
  for (const p of path) {
    if (!hasLineOfSight(grid, prev, p, 0)) return false;
    prev = p;
  }
  return true;
}

describe("A* em tiles", () => {
  it("contorna uma parede", () => {
    const grid = gridFrom([
      ".......", //
      "...#...",
      "...#...",
      "...#...",
      ".......",
    ]);
    const path = findTilePath(grid, { col: 0, row: 2 }, { col: 6, row: 2 })!;
    expect(path[0]).toEqual({ col: 0, row: 2 });
    expect(path.at(-1)).toEqual({ col: 6, row: 2 });
    for (const t of path) expect(grid.isBlocked(t.col, t.row)).toBe(false);
  });

  it("não corta quina na diagonal", () => {
    const grid = gridFrom([
      ".#", //
      "#.",
    ]);
    // Único jeito seria pela diagonal entre duas paredes: deve parar no início.
    const path = findTilePath(grid, { col: 0, row: 0 }, { col: 1, row: 1 })!;
    expect(path).toEqual([{ col: 0, row: 0 }]);
  });

  it("destino fechado: chega no tile alcançável mais perto", () => {
    const grid = gridFrom([
      "......", //
      "...###",
      "...#..",
      "...###",
    ]);
    const path = findTilePath(grid, { col: 0, row: 0 }, { col: 5, row: 2 })!;
    const last = path.at(-1)!;
    expect(grid.isBlocked(last.col, last.row)).toBe(false);
    expect(last.col).toBeLessThanOrEqual(5);
    expect(last).not.toEqual({ col: 5, row: 2 });
  });
});

describe("findPath em pixels", () => {
  it("em campo aberto vai em linha reta até o ponto exato", () => {
    const grid = gridFrom([".........", ".........", "........."]);
    const from = { x: 20, y: 20 };
    const to = { x: 270, y: 75 };
    expect(findPath(grid, from, to)).toEqual([to]);
  });

  it("suaviza o caminho: bem menos pontos que tiles e perto do ótimo", () => {
    const grid = gridFrom([
      "..........", //
      "....#.....",
      "....#.....",
      "....#.....",
      "..........",
    ]);
    const from = center(1, 2);
    const to = center(8, 2);
    const path = findPath(grid, from, to);
    expect(path.at(-1)).toEqual(to);
    expect(path.length).toBeLessThanOrEqual(3);
    expect(walkable(grid, from, path)).toBe(true);
    // Contornar por cima ou por baixo: ~2 tiles de desvio vertical em cada lado.
    expect(pathLength(from, path)).toBeLessThan(9.5 * T);
  });

  it("destino dentro de parede vira o tile livre mais próximo", () => {
    const grid = gridFrom(["....", ".##.", "...."]);
    const target = nearestWalkable(grid, center(1, 1))!;
    expect(grid.isBlockedAt(target.x, target.y)).toBe(false);
    const path = findPath(grid, center(0, 0), center(1, 1));
    expect(grid.isBlockedAt(path.at(-1)!.x, path.at(-1)!.y)).toBe(false);
  });

  it("clique na própria posição não gera caminho", () => {
    const grid = gridFrom(["...", "..."]);
    expect(findPath(grid, { x: 40, y: 40 }, { x: 40, y: 40 })).toEqual([]);
  });

  it("no mapa real, atravessa de uma base à outra pela ponte", () => {
    const grid = CollisionGrid.fromMap(laneMap);
    const from = getSpawnPoint(laneMap, "blue");
    const to = getSpawnPoint(laneMap, "red");
    const path = findPath(grid, from, to);
    expect(path.at(-1)).toEqual(to);
    expect(walkable(grid, from, path)).toBe(true);
    // Lane reta: o caminho deve ser praticamente a distância direta.
    expect(pathLength(from, path)).toBeLessThan(Math.hypot(to.x - from.x, to.y - from.y) * 1.02);
  });

  it("no mapa real, sai da base e contorna para o lado de cima", () => {
    const grid = CollisionGrid.fromMap(laneMap);
    const from = getSpawnPoint(laneMap, "blue");
    const to = { x: 5 * T, y: 3 * T }; // acima da base, atrás da parede
    const path = findPath(grid, from, to);
    expect(path.at(-1)).toEqual(to);
    expect(walkable(grid, from, path)).toBe(true);
  });
});

describe("custo extra no caminho", () => {
  // Sala aberta: o caminho reto passa pelo meio, onde fica a área cara.
  const grid = gridFrom([
    "..........",
    "..........",
    "..........",
    "..........",
    "..........",
  ]);
  const cost = new Float64Array(grid.width * grid.height);
  for (let row = 1; row <= 3; row++) for (let col = 3; col <= 6; col++) cost[row * grid.width + col] = 10;

  it("sem custo vai reto; com custo contorna a área cara", () => {
    const from = center(0, 2);
    const to = center(9, 2);
    expect(findPath(grid, from, to)).toEqual([to]);
    const path = findPath(grid, from, to, { extraCost: cost });
    expect(path.length).toBeGreaterThan(1);
    // Nenhum trecho cruza tile caro.
    let prev = from;
    for (const p of path) {
      for (let t = 0; t <= 1; t += 0.05) {
        const col = Math.floor((prev.x + (p.x - prev.x) * t) / T);
        const row = Math.floor((prev.y + (p.y - prev.y) * t) / T);
        expect(cost[row * grid.width + col]).toBe(0);
      }
      prev = p;
    }
  });
});

describe("campo de distância a pé", () => {
  const grid = gridFrom([
    "..........",
    "#########.",
    "..........",
  ]);

  it("mede a distância contornando a parede e desce o caminho até o objetivo", () => {
    const field = new DistanceField(grid, center(0, 2));
    expect(field.at(center(0, 2))).toBe(0);
    // Do outro lado da parede: precisa dar a volta pela ponta direita.
    expect(field.at(center(1, 0))).toBeGreaterThan(9 * T);
    const route = field.route(center(1, 0), Infinity);
    expect(route[route.length - 1]).toEqual(center(0, 2));
    // Passo curto: em linha reta e sem atravessar a parede.
    const step = field.stepToward(center(1, 0), 3 * T);
    expect(hasLineOfSight(grid, center(1, 0), step, 0)).toBe(true);
  });

  it("no mapa da partida, de qualquer ponto da lane dá para chegar à base", () => {
    const real = CollisionGrid.fromMap(laneMap);
    const spawn = getSpawnPoint(laneMap, "blue");
    const field = new DistanceField(real, spawn);
    const far = getSpawnPoint(laneMap, "red");
    expect(field.at(far)).toBeGreaterThanOrEqual(Math.abs(far.x - spawn.x) - T);
    expect(field.at(far)).toBeLessThan(Infinity);
  });
});
