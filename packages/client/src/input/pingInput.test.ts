import { describe, expect, it } from "vitest";
import { PING_WHEEL_DEAD_ZONE, pingFromDrag } from "./pingInput";

describe("roda de sinais", () => {
  it("clique sem arrastar: sinal rápido, ou atacar em cima de inimigo", () => {
    expect(pingFromDrag(3, -4, false)).toBe("sinal");
    expect(pingFromDrag(0, 0, true)).toBe("atacar");
  });

  it("arrastar escolhe pelo lado (o y da tela cresce para baixo)", () => {
    const d = PING_WHEEL_DEAD_ZONE + 10;
    expect(pingFromDrag(0, -d, false)).toBe("atacar");
    expect(pingFromDrag(d, 0, false)).toBe("caminho");
    expect(pingFromDrag(0, d, true)).toBe("recuar");
    expect(pingFromDrag(-d, 0, false)).toBe("cuidado");
    // Na diagonal vale o mais perto do ângulo.
    expect(pingFromDrag(d, -d * 0.5, false)).toBe("caminho");
  });
});
