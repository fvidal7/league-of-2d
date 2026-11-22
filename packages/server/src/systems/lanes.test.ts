import { describe, expect, it } from "vitest";
import { isTowerInvulnerable, type Vec2 } from "@moba/shared";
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
