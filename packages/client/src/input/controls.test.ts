import { describe, expect, it } from "vitest";
import { keyDirection, skillKey } from "./controls";

describe("keyDirection", () => {
  it("nenhuma tecla ou teclas opostas: parado", () => {
    expect(keyDirection(false, false, false, false)).toEqual({ x: 0, y: 0 });
    expect(keyDirection(true, true, true, true)).toEqual({ x: 0, y: 0 });
  });

  it("uma tecla anda num eixo (y cresce para baixo)", () => {
    expect(keyDirection(true, false, false, false)).toEqual({ x: 0, y: -1 });
    expect(keyDirection(false, false, false, true)).toEqual({ x: 1, y: 0 });
  });

  it("diagonal tem o mesmo tamanho que reto", () => {
    const d = keyDirection(false, true, true, false);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
    expect(d.x).toBeLessThan(0);
    expect(d.y).toBeGreaterThan(0);
  });
});

describe("skillKey", () => {
  it("no WASD a habilidade W vai para o E", () => {
    expect(skillKey("W", "wasd")).toBe("E");
    expect(skillKey("Q", "wasd")).toBe("Q");
    expect(skillKey("W", "mouse")).toBe("W");
  });
});
