import { describe, expect, it } from "vitest";
import { MAPS, WAVE, isTowerInvulnerable, type Vec2 } from "@moba/shared";
import { newWorld, run } from "../testing/world";
import { spawnWave } from "./minionLifecycle";
import { nextWaypoint, waypointTarget } from "./lanes";

/** Lane em L: sai da base para cima e vira para a direita (como as do mapa de 2 lanes). */
const L_ROUTE: Vec2[] = [
  { x: 100, y: 500 },
  { x: 100, y: 100 },
  { x: 900, y: 100 },
];

describe("rota da lane", () => {
  it("o deslocamento lateral fica perpendicular ao trecho", () => {
    // Subindo: o deslocamento vai para o lado (x).
    expect(waypointTarget(L_ROUTE, 1, 20, "blue")).toEqual({ x: 120, y: 100 });
    // Andando para a direita: vai para baixo/cima (y), como na lane reta de hoje.
    expect(waypointTarget(L_ROUTE, 2, 20, "blue")).toEqual({ x: 900, y: 120 });
  });

  it("os dois times espalham para o mesmo lado da lane", () => {
    const red = [...L_ROUTE].reverse();
    // O vermelho anda de (900,100) para (100,100): o trecho é o mesmo, o lado também.
    expect(waypointTarget(red, 1, 20, "red").y).toBe(120);
  });

  it("voltando de uma perseguição, retoma pelo trecho mais perto, sem voltar atrás", () => {
    expect(nextWaypoint(L_ROUTE, { x: 110, y: 300 })).toBe(1); // no trecho que sobe
    expect(nextWaypoint(L_ROUTE, { x: 500, y: 140 })).toBe(2); // no trecho de cima
  });
});

describe("ordem das torres por lane", () => {
  const towers = [
    { team: "blue", tier: "outer", lane: "top", dead: false },
    { team: "blue", tier: "inner", lane: "top", dead: false },
    { team: "blue", tier: "outer", lane: "bot", dead: true },
    { team: "blue", tier: "inner", lane: "bot", dead: false },
    { team: "blue", tier: "nexus", lane: "", dead: false },
  ];
  const get = (tier: string, lane: string) => towers.find((t) => t.tier === tier && t.lane === lane)!;

  it("a interna espera só a externa da mesma lane", () => {
    expect(isTowerInvulnerable(towers, get("inner", "top"))).toBe(true);
    expect(isTowerInvulnerable(towers, get("inner", "bot"))).toBe(false);
  });

  it("o nexus abre quando cai a interna de qualquer lane", () => {
    const nexus = get("nexus", "");
    expect(isTowerInvulnerable(towers, nexus)).toBe(true);
    get("inner", "bot").dead = true;
    expect(isTowerInvulnerable(towers, nexus)).toBe(false);
  });
});

describe("mapa de 2 lanes", () => {
  it("cada time solta uma onda em cada lane, e ela vira na lane e anda até o meio", () => {
    const world = newWorld({ map: "lane2" });
    spawnWave(world, "blue");
    spawnWave(world, "red");
    const minions = [...world.state.minions.values()];
    const perWave = WAVE.melee + WAVE.ranged;
    for (const team of ["blue", "red"])
      for (const lane of ["top", "bot"]) {
        expect(minions.filter((m) => m.team === team && m.lane === lane)).toHaveLength(perWave);
      }
    run(world, 12_000);
    const laneY = (id: string) => MAPS.lane2.lanes.find((l) => l.id === id)!.points[1]!.y;
    for (const m of world.state.minions.values()) {
      // Já saiu da base e está andando na própria lane, a caminho do meio.
      expect(Math.abs(m.y - laneY(m.lane)), m.id).toBeLessThan(70);
      if (m.team === "blue") expect(m.x, m.id).toBeGreaterThan(600);
      else expect(m.x, m.id).toBeLessThan(3200 - 600);
    }
  });

  it("o super minion vem só na lane em que caiu a torre interna inimiga", () => {
    const world = newWorld({ map: "lane2", towers: true });
    world.state.towers.get("inner_top_red")!.dead = true;
    spawnWave(world, "blue");
    const supers = [...world.state.minions.values()].filter((m) => m.kind === "super");
    expect(supers.map((m) => m.lane)).toEqual(["top"]);
  });
});
