import { describe, expect, it } from "vitest";
import { skillName, type DeathRecap } from "@moba/shared";
import { MatchState, Tower } from "@moba/shared/schema";
import { recapRows } from "./deathRecapRows";

function state(): MatchState {
  const s = new MatchState();
  const t = new Tower();
  t.id = "outer_mid_red";
  t.team = "red";
  t.tier = "outer";
  t.lane = "mid";
  s.towers.set(t.id, t);
  return s;
}

const recap: DeathRecap = {
  victimId: "eu",
  killerId: "sonya",
  total: 600,
  entries: [
    { source: "hero", id: "sonya", name: "Fê", heroType: "maga", tag: "R", type: "magico", amount: 300, hits: 1 },
    { source: "tower", id: "outer_mid_red", type: "fisico", amount: 150, hits: 1 },
    { source: "hero", id: "sonya", name: "Fê", heroType: "maga", tag: "auto", type: "fisico", amount: 75, hits: 3 },
    { source: "minion", id: "ranged", type: "fisico", amount: 40, hits: 2 },
    { source: "monster", id: "urso", type: "fisico", amount: 20, hits: 1 },
    { source: "hero", id: "rocco", name: "Bia", heroType: "malabarista", tag: "passiva", type: "fisico", amount: 15, hits: 1 },
  ],
};

describe("resumo da morte (linhas)", () => {
  it("dá nome a cada fonte, com a barra proporcional ao maior dano", () => {
    const rows = recapRows(recap, state(), "blue");
    expect(rows.map((r) => r.title)).toEqual([
      `${skillName("maga", "R")} (R)`,
      "Torre externa vermelha",
      "Auto-ataque",
      "Minions à distância",
      "Urso",
      "Ricochete",
    ]);
    expect(rows[0]!.subtitle).toBe("Fê · Sonya");
    expect(rows[0]!.share).toBe(1);
    expect(rows[1]!.share).toBe(0.5);
    // Sem o jogador no estado, o herói conta como do time inimigo.
    expect(rows[0]!.team).toBe("red");
    expect(rows[3]!.team).toBe("red");
    expect(rows[4]!.team).toBe("neutral");
    expect(rows[0]!.icon).toEqual({ image: "assets/ninja/ui/skills/maga_R.png" });
    expect("sprite" in rows[1]!.icon && rows[1]!.icon.sprite.x).toBe((21 % 12) * 32);
  });
});
