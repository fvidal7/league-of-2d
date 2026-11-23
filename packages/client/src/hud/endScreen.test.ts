import { describe, expect, it } from "vitest";
import { endReasonText, shortNumber } from "./endScreenText";

describe("tela de fim", () => {
  it("diz o motivo do ponto de vista de quem vê", () => {
    expect(endReasonText({ endReason: "nexus" }, true)).toBe("O nexus inimigo caiu");
    expect(endReasonText({ endReason: "nexus" }, false)).toBe("Seu nexus caiu");
    expect(endReasonText({ endReason: "rendicao" }, true)).toBe("O time inimigo se rendeu");
    expect(endReasonText({ endReason: "rendicao" }, false)).toBe("Seu time se rendeu");
    expect(endReasonText({ endReason: "abandonada" }, true)).toBe("");
  });

  it("encurta números grandes", () => {
    expect(shortNumber(9999)).toBe("9999");
    expect(shortNumber(12_345)).toBe("12,3 mil");
  });
});
