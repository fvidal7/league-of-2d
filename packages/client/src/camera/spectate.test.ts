import { describe, expect, it } from "vitest";
import { livingAllies, nextSpectateTarget } from "./spectate";

const heroes = [
  { id: "eu", team: "blue", dead: true },
  { id: "ana", team: "blue", dead: false },
  { id: "inimigo", team: "red", dead: false },
  { id: "bia", team: "blue", dead: true },
  { id: "caio", team: "blue", dead: false },
];

describe("câmera de quem está morto", () => {
  it("só aliados vivos, sem o próprio herói nem inimigos", () => {
    expect(livingAllies(heroes, "eu", "blue")).toEqual(["ana", "caio"]);
  });

  it("Espaço passa de um aliado vivo ao próximo e dá a volta", () => {
    expect(nextSpectateTarget(heroes, "eu", "blue", "")).toBe("ana");
    expect(nextSpectateTarget(heroes, "eu", "blue", "ana")).toBe("caio");
    expect(nextSpectateTarget(heroes, "eu", "blue", "caio")).toBe("ana");
    // O que estava sendo visto morreu: começa do primeiro vivo.
    expect(nextSpectateTarget(heroes, "eu", "blue", "bia")).toBe("ana");
  });

  it("sem aliado vivo não há para onde ir", () => {
    expect(nextSpectateTarget(heroes, "inimigo", "red", "")).toBeUndefined();
  });
});
