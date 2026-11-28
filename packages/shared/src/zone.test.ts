import { describe, expect, it } from "vitest";
import { ZONE } from "./balance";
import { zoneControl, zoneScore } from "./zone";

const center = { x: 500, y: 300 };
const hero = (team: string, dx: number, dead = false) => ({ team, x: center.x + dx, y: center.y, dead });

describe("zona", () => {
  it("domina quem está sozinho no círculo; os dois juntos disputam; mortos e quem está fora não contam", () => {
    expect(zoneControl([], center)).toBe("");
    expect(zoneControl([hero("blue", 0)], center)).toBe("blue");
    expect(zoneControl([hero("blue", 0), hero("red", ZONE.radius + 1)], center)).toBe("blue");
    expect(zoneControl([hero("blue", 0), hero("red", ZONE.radius)], center)).toBe("contested");
    expect(zoneControl([hero("blue", 0, true), hero("red", 10)], center)).toBe("red");
  });

  it("os pontos somam só para quem domina, a partir de zoneAt, até ZONE.pointsToWin", () => {
    const s = { zoneBlue: 10, zoneRed: 5, zoneAt: 1000, zoneTeam: "blue" };
    expect(zoneScore(s, "blue", 11_000)).toBeCloseTo(10 + 10 * ZONE.pointsPerSecond);
    expect(zoneScore(s, "red", 11_000)).toBe(5);
    expect(zoneScore(s, "blue", 1e9)).toBe(ZONE.pointsToWin);
    expect(zoneScore({ ...s, zoneTeam: "contested" }, "blue", 11_000)).toBe(10);
  });
});
