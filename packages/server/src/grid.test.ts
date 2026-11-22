import { describe, expect, it } from "vitest";
import { HEROES, MAPS, findPath, getSpawnPoint, hasLineOfSight, laneMap, towerRadius } from "@moba/shared";
import { gameGrid, mapGrid } from "./grid";
import { destroyTower } from "./systems/structures";
import { createHero } from "./systems/heroLifecycle";
import { startMatch } from "./systems/lobby";
import { newWorld, run } from "./testing/world";

describe("estruturas no grid", () => {
  it("os tiles das torres e nexus ficam bloqueados, mas os spawns não", () => {
    const world = newWorld({ towers: true });
    world.state.towers.forEach((t) => expect(gameGrid.isBlockedAt(t.x, t.y), t.id).toBe(true));
    for (const team of ["blue", "red"] as const) {
      const s = getSpawnPoint(laneMap, team);
      expect(gameGrid.isBlockedAt(s.x, s.y)).toBe(false);
    }
  });

  it("torre destruída para de bloquear o caminho", () => {
    const world = newWorld({ towers: true });
    const tower = world.state.towers.get("outer_blue")!;
    expect(world.grid.isBlockedAt(tower.x, tower.y)).toBe(true);
    destroyTower(world, tower);
    expect(world.grid.isBlockedAt(tower.x, tower.y)).toBe(false);
    // As outras continuam bloqueando.
    const inner = world.state.towers.get("inner_blue")!;
    expect(world.grid.isBlockedAt(inner.x, inner.y)).toBe(true);
  });

  it("torre de pé ocupa só a coluna dela no grid", () => {
    const world = newWorld({ towers: true });
    const tower = world.state.towers.get("inner_blue")!;
    expect(world.grid.isBlockedAt(tower.x, tower.y)).toBe(true);
    expect(world.grid.isBlockedAt(tower.x - 24, tower.y)).toBe(false);
    expect(world.grid.isBlockedAt(tower.x + 24, tower.y)).toBe(false);
  });

  it("herói passa ao lado de uma torre de pé sem ficar preso", () => {
    const world = newWorld({ towers: true });
    world.nextWaveAt = Infinity;
    const tower = world.state.towers.get("inner_blue")!;
    const hero = createHero("h", "H", "blue", "maga", tower.x - 150, tower.y);
    world.state.players.set("h", hero);
    world.paths.set("h", findPath(world.grid, hero, { x: tower.x + 150, y: tower.y }));
    run(world, 4000);
    expect(hero.x).toBeGreaterThan(tower.x + 140);
  });

  it("nasce na frente do nexus: a linha reta até a saída da base não passa por ele", () => {
    for (const id of ["lane1", "lane2"] as const) {
      const map = MAPS[id];
      const grid = mapGrid(map);
      for (const team of ["blue", "red"] as const) {
        const s = getSpawnPoint(map.tiled, team);
        const exitX = team === "blue" ? 12 * 32 : map.widthPx - 12 * 32;
        expect(hasLineOfSight(grid, s, { x: exitX, y: s.y }), `${id} ${team}`).toBe(true);
      }
    }
  });

  it("todo herói sai da base pela lane na velocidade dele, sem ficar preso no nexus", () => {
    const world = newWorld({ towers: true });
    world.state.phase = "lobby";
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const id = `h${i}`;
      world.state.players.set(id, createHero(id, id, i % 2 ? "red" : "blue", "maga", 0, 0));
      ids.push(id);
    }
    startMatch(world); // 5 por time, nas posições de spawn
    world.nextWaveAt = Infinity;
    const start = new Map(ids.map((id) => [id, world.state.players.get(id)!.x]));
    for (const id of ids) {
      const h = world.state.players.get(id)!;
      const goalX = h.team === "blue" ? 700 : 2500; // fora da base, na lane
      world.paths.set(id, findPath(gameGrid, h, { x: goalX, y: MAPS.lane1.lanes[0]!.points[0]!.y }));
    }
    run(world, 2000);
    for (const id of ids) {
      const h = world.state.players.get(id)!;
      const walked = Math.abs(h.x - start.get(id)!);
      // Contornar o nexus custa um pouco; preso, andaria quase nada.
      expect(walked, `${id} (${h.team})`).toBeGreaterThan(HEROES.maga.speed * 2 * 0.7);
      world.state.towers.forEach((t) => {
        expect(Math.hypot(h.x - t.x, h.y - t.y), `${id} dentro de ${t.id}`).toBeGreaterThan(towerRadius(t.tier));
      });
    }
  });
});
