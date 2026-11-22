import { describe, expect, it } from "vitest";
import { HERO_TYPES } from "./balance";
import { ROLE_HEROES, roleFit, rolesLeftForBots, teamRoles, type Role } from "./roles";

describe("papéis", () => {
  it("1 lane não tem papéis; 3v3 é top, dano e selva; 4v4 tem o suporte no bot", () => {
    expect(teamRoles(1)).toEqual([]);
    expect(teamRoles(2)).toEqual([]);
    expect(teamRoles(3).sort()).toEqual(["carry", "jungle", "top"]);
    expect(teamRoles(4).sort()).toEqual(["carry", "jungle", "support", "top"]);
  });

  it("todo herói é comum em algum papel", () => {
    for (const hero of HERO_TYPES) {
      expect((Object.keys(ROLE_HEROES) as Role[]).some((r) => roleFit(hero, r) === 0), hero).toBe(true);
    }
  });

  it("os humanos ficam com o lugar que escolheram; quem não escolheu, com o papel do herói", () => {
    const roles = teamRoles(4);
    expect(rolesLeftForBots(roles, [{ heroType: "monge", lanePick: "bot" }]).sort()).toEqual(["carry", "jungle", "top"]);
    expect(rolesLeftForBots(roles, [{ heroType: "arqueiro", lanePick: "bot" }]).sort()).toEqual(["jungle", "support", "top"]);
    expect(rolesLeftForBots(roles, [{ heroType: "ninja", lanePick: "" }]).sort()).toEqual(["carry", "support", "top"]);
    // Quem escolheu primeiro fica com o top; o que sobra de "tanto faz" vai para o que combina.
    expect(
      rolesLeftForBots(roles, [
        { heroType: "samurai", lanePick: "top" },
        { heroType: "cavaleiro", lanePick: "top" },
        { heroType: "maga", lanePick: "" },
      ]),
    ).toEqual(["jungle", "support"]);
  });
});
