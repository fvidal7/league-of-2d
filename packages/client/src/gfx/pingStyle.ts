import type Phaser from "phaser";
import type { PingKind } from "@moba/shared";

/** Cor de cada sinal (mapa, minimapa, roda e botões do toque). */
export const PING_COLOR: Record<PingKind, number> = {
  sinal: 0x6ad1ff,
  atacar: 0xff4d4d,
  recuar: 0xffd84a,
  cuidado: 0xff9a3c,
  caminho: 0x6dff8a,
};

/**
 * Ícone do sinal desenhado com formas (a fonte pixelada não tem símbolos), centrado em (x, y) num
 * quadrado de lado `size`: sinal = alvo, atacar = espadas cruzadas, recuar = triângulo com "!",
 * cuidado = "?" num losango, caminho = seta para baixo.
 */
export function drawPingIcon(g: Phaser.GameObjects.Graphics, kind: PingKind, x: number, y: number, size: number, color = PING_COLOR[kind], alpha = 1): void {
  const r = size / 2;
  const w = Math.max(2, size / 7);
  const ink = 0x0b1020;
  switch (kind) {
    case "sinal":
      g.lineStyle(w + 2, ink, alpha).strokeCircle(x, y, r * 0.7);
      g.lineStyle(w, color, alpha).strokeCircle(x, y, r * 0.7);
      g.fillStyle(ink, alpha).fillCircle(x, y, r * 0.3 + 1);
      g.fillStyle(color, alpha).fillCircle(x, y, r * 0.3);
      return;
    case "atacar":
      for (const [width, c] of [[w + 3, ink], [w, color]] as const) {
        g.lineStyle(width, c, alpha);
        g.lineBetween(x - r * 0.75, y - r * 0.75, x + r * 0.75, y + r * 0.75);
        g.lineBetween(x + r * 0.75, y - r * 0.75, x - r * 0.75, y + r * 0.75);
      }
      // Guardas das espadas.
      g.fillStyle(color, alpha).fillRect(x - r * 0.75 - w, y + r * 0.45, w * 2, w * 2).fillRect(x + r * 0.75 - w, y + r * 0.45, w * 2, w * 2);
      return;
    case "recuar":
      g.fillStyle(ink, alpha).fillTriangle(x, y - r - 2, x - r - 2, y + r * 0.85 + 1, x + r + 2, y + r * 0.85 + 1);
      g.fillStyle(color, alpha).fillTriangle(x, y - r, x - r, y + r * 0.85, x + r, y + r * 0.85);
      g.fillStyle(ink, alpha).fillRect(x - w / 2, y - r * 0.35, w, r * 0.65).fillRect(x - w / 2, y + r * 0.45, w, w);
      return;
    case "cuidado": {
      // Losango: dois triângulos (borda escura e o miolo na cor).
      for (const [d, c] of [[r + 2, ink], [r, color]] as const) {
        g.fillStyle(c, alpha).fillTriangle(x - d, y, x + d, y, x, y - d).fillTriangle(x - d, y, x + d, y, x, y + d);
      }
      // "?" em blocos: arco de cima, haste e ponto.
      const s = w;
      g.fillStyle(ink, alpha);
      g.fillRect(x - s * 1.5, y - r * 0.5, s * 3, s);
      g.fillRect(x + s * 0.5, y - r * 0.5, s, s * 2);
      g.fillRect(x - s * 0.5, y - r * 0.5 + s * 1.5, s * 1.5, s);
      g.fillRect(x - s * 0.5, y - r * 0.5 + s * 2, s, s);
      g.fillRect(x - s * 0.5, y + r * 0.4, s, s);
      return;
    }
    case "caminho":
      g.fillStyle(ink, alpha).fillTriangle(x - r - 2, y - r * 0.2 - 1, x + r + 2, y - r * 0.2 - 1, x, y + r + 2);
      g.fillStyle(ink, alpha).fillRect(x - r * 0.4 - 1, y - r - 1, r * 0.8 + 2, r * 0.9);
      g.fillStyle(color, alpha).fillTriangle(x - r, y - r * 0.2, x + r, y - r * 0.2, x, y + r);
      g.fillStyle(color, alpha).fillRect(x - r * 0.4, y - r, r * 0.8, r * 0.85);
      return;
  }
}
