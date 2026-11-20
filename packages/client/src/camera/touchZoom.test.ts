import { describe, expect, it } from "vitest";
import { TOUCH_MIN_ZOOM, touchZoom } from "./touchZoom";

describe("zoom inicial no toque", () => {
  it("celular deitado afasta a câmera", () => {
    expect(touchZoom(375)).toBeCloseTo(0.72, 2); // iPhone SE / 8 deitado
    expect(touchZoom(412)).toBeCloseTo(0.79, 2);
  });

  it("não afasta demais nem aproxima em tela grande", () => {
    expect(touchZoom(200)).toBe(TOUCH_MIN_ZOOM);
    expect(touchZoom(800)).toBe(1);
  });
});
