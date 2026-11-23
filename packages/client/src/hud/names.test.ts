import { describe, expect, it } from "vitest";
import { pingColor, towersTaken } from "./names";

describe("placar", () => {
  it("conta as torres que cada time derrubou, sem o nexus", () => {
    const towers = [
      { team: "red", tier: "outer", dead: true },
      { team: "red", tier: "inner", dead: false },
      { team: "red", tier: "nexus", dead: true },
      { team: "blue", tier: "outer", dead: true },
      { team: "blue", tier: "inner", dead: true },
    ];
    expect(towersTaken(towers, "blue")).toBe(1);
    expect(towersTaken(towers, "red")).toBe(2);
  });

  it("cor do ping por faixa", () => {
    expect(pingColor(30)).toBe(pingColor(80));
    expect(pingColor(120)).not.toBe(pingColor(30));
    expect(pingColor(300)).not.toBe(pingColor(120));
  });
});
