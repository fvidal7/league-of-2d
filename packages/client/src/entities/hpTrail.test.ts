import { describe, expect, it } from "vitest";
import { HP_TICK, MIN_TICK_GAP, TRAIL_MS, TrailState, hpTicks } from "./hpTrail";

describe("rastro do dano", () => {
  it("começa onde a barra estava e encolhe até a parte cheia em TRAIL_MS", () => {
    const t = new TrailState();
    t.set(1, 0);
    t.set(0.6, 1000);
    expect(t.value(1000)).toBeCloseTo(1);
    expect(t.value(1000 + TRAIL_MS / 2)).toBeCloseTo(0.8);
    expect(t.value(1000 + TRAIL_MS)).toBeCloseTo(0.6);
    expect(t.active(1000 + TRAIL_MS / 2)).toBe(true);
    expect(t.active(1000 + TRAIL_MS)).toBe(false);
  });

  it("golpe no meio recomeça do ponto em que o rastro estava", () => {
    const t = new TrailState();
    t.set(1, 0);
    t.set(0.6, 0);
    t.set(0.4, TRAIL_MS / 2);
    expect(t.value(TRAIL_MS / 2)).toBeCloseTo(0.8);
    expect(t.value(TRAIL_MS * 1.5)).toBeCloseTo(0.4);
  });

  it("primeira medida e cura não deixam rastro", () => {
    const t = new TrailState();
    t.set(0.5, 0);
    expect(t.active(0)).toBe(false);
    t.set(0.9, 100);
    expect(t.value(100)).toBeCloseTo(0.9);
    expect(t.active(100)).toBe(false);
  });

  it("cura acima do rastro o apaga", () => {
    const t = new TrailState();
    t.set(1, 0);
    t.set(0.5, 0);
    t.set(0.95, TRAIL_MS / 2);
    expect(t.active(TRAIL_MS / 2)).toBe(false);
  });
});

describe("marcas de HP", () => {
  it("uma a cada 100, grossa a cada 500", () => {
    const ticks = hpTicks(800, 44);
    expect(ticks).toHaveLength(7);
    expect(ticks.filter((t) => t.major).map((t) => t.x)).toEqual([(44 * 500) / 800]);
  });

  it("muito juntas, ficam só as grossas", () => {
    const maxHp = Math.ceil((44 * HP_TICK) / (MIN_TICK_GAP - 0.5));
    const ticks = hpTicks(maxHp, 44);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.every((t) => t.major)).toBe(true);
  });

  it("sem marcas com 100 de HP ou menos", () => {
    expect(hpTicks(100, 44)).toEqual([]);
  });
});
