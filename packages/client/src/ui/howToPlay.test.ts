import { describe, expect, it } from "vitest";
import { MONSTER, RUNE, SKILL_UNLOCK_LEVEL, WAVE } from "@moba/shared";
import { clock, howToPlaySections } from "./howToPlay";
import { TIPS } from "./tips";

const controls = { title: "Controles (mouse)", lines: [["Botão direito", "andar / atacar"]] as const };

describe("Como jogar", () => {
  it("tem as quatro abas na ordem", () => {
    expect(howToPlaySections(false, controls).map((s) => s.id)).toEqual(["objetivo", "mapa", "controles", "dicas"]);
  });

  it("usa os números do balanceamento", () => {
    const [objective, map] = howToPlaySections(false, controls);
    expect(map!.html).toContain(`aos ${clock(MONSTER.firstSpawnSeconds)}`);
    expect(map!.html).toContain(`aos ${clock(RUNE.firstSpawnSeconds)}`);
    expect(objective!.html).toContain(`${WAVE.intervalSeconds} s`);
    expect(objective!.html).toContain(`a partir do ${SKILL_UNLOCK_LEVEL.R}`);
  });

  it("mostra os controles recebidos e o aviso de trocar o esquema só no PC", () => {
    const pc = howToPlaySections(false, controls)[2]!.html;
    expect(pc).toContain("Controles (mouse)");
    expect(pc).toContain("Botão direito");
    expect(pc).toContain("Configurações");
    expect(howToPlaySections(true, controls)[2]!.html).not.toContain("Configurações");
  });

  it("mostra só as dicas do aparelho", () => {
    const touch = howToPlaySections(true, controls)[3]!.html;
    const pc = howToPlaySections(false, controls)[3]!.html;
    for (const tip of TIPS) {
      const text = tip.text.replace(/&/g, "&#38;");
      if (tip.only !== "pc") expect(touch).toContain(text);
      else expect(touch).not.toContain(text);
      if (tip.only !== "touch") expect(pc).toContain(text);
      else expect(pc).not.toContain(text);
    }
  });

  it("escreve os segundos como relógio", () => {
    expect(clock(60)).toBe("1:00");
    expect(clock(21)).toBe("0:21");
    expect(clock(180)).toBe("3:00");
  });
});
