import { describe, expect, it } from "vitest";
import { bodyHit, type Targetable } from "./hitArea";

// Herói em (100, 100): corpo de 24 px de largura, da cabeça (-18) aos pés (+12).
const hero: Targetable = { x: 100, y: 100, body: { left: -12, right: 12, top: -18, bottom: 12 } };

describe("bodyHit", () => {
  it("pega a cabeça, o meio e os pés do boneco", () => {
    expect(bodyHit(hero, 100, 84, 0)).toBeDefined(); // cabeça
    expect(bodyHit(hero, 100, 97, 0)).toBeDefined(); // meio
    expect(bodyHit(hero, 100, 111, 0)).toBeDefined(); // pés
  });

  it("a folga amplia a área só um pouco", () => {
    expect(bodyHit(hero, 100, 78, 0)).toBeUndefined();
    expect(bodyHit(hero, 100, 78, 8)).toBeDefined();
    expect(bodyHit(hero, 100, 70, 8)).toBeUndefined();
    expect(bodyHit(hero, 125, 100, 0)).toBeUndefined();
  });

  it("mais perto do centro do corpo dá distância menor (desempate)", () => {
    const center = bodyHit(hero, 100, 97, 0)!;
    const edge = bodyHit(hero, 110, 110, 0)!;
    expect(center).toBeLessThan(edge);
  });
});
