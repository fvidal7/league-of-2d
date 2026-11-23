import { describe, expect, it } from "vitest";
import { LEAD_MAX_MS, aimLatencyMs, leadTarget } from "./aim";
import { TICK_MS } from "./balance";

describe("antecipar quem anda", () => {
  const from = { x: 0, y: 0 };

  it("alvo parado: mira nele", () => {
    expect(leadTarget(from, { x: 300, y: 0 }, { x: 0, y: 0 }, { speed: 1000, delayMs: 0 })).toEqual({ x: 300, y: 0 });
  });

  it("área que cai depois de um tempo: onde ele vai estar quando cair", () => {
    const at = leadTarget(from, { x: 300, y: 0 }, { x: 0, y: 140 }, { speed: 0, delayMs: 1000 });
    expect(at.x).toBeCloseTo(300);
    expect(at.y).toBeCloseTo(140);
  });

  it("projétil: o tempo de voo até o ponto bate com o tempo que o alvo leva para chegar lá", () => {
    const target = { x: 400, y: 0 };
    const v = { x: 0, y: 145 };
    const speed = 650;
    const at = leadTarget(from, target, v, { speed, delayMs: 0 }, 50);
    const flight = Math.hypot(at.x, at.y) / speed + 0.05;
    expect(at.y).toBeCloseTo(v.y * flight, 0);
    expect(at.y).toBeGreaterThan(80);
  });

  it("não antecipa mais que LEAD_MAX_MS", () => {
    const at = leadTarget(from, { x: 0, y: 0 }, { x: 100, y: 0 }, { speed: 0, delayMs: 5000 });
    expect(at.x).toBeCloseTo((100 * LEAD_MAX_MS) / 1000);
  });
});

describe("aimLatencyMs", () => {
  it("soma o atraso de ida e volta a um tick", () => {
    expect(aimLatencyMs(0)).toBe(TICK_MS);
    expect(aimLatencyMs(80)).toBe(80 + TICK_MS);
    expect(aimLatencyMs(-3)).toBe(TICK_MS);
  });
});
