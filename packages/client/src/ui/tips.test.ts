import { describe, expect, it } from "vitest";
import { randomTip, TIPS } from "./tips";

describe("randomTip", () => {
  it("no toque não sorteia dica só de PC, e vice-versa", () => {
    const pcOnly = new Set(TIPS.filter((t) => t.only === "pc").map((t) => t.text));
    const touchOnly = new Set(TIPS.filter((t) => t.only === "touch").map((t) => t.text));
    for (let i = 0; i < 100; i++) {
      expect(pcOnly.has(randomTip(true, i / 100))).toBe(false);
      expect(touchOnly.has(randomTip(false, i / 100))).toBe(false);
    }
  });

  it("aguenta o sorteio no limite (1)", () => {
    expect(randomTip(false, 1)).toBeTruthy();
    expect(randomTip(true, 0.999999)).toBeTruthy();
  });
});
