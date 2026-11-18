// Área de clique das unidades: o retângulo do corpo desenhado, não o círculo de colisão.
// O sprite fica em pé a partir dos pés, então a cabeça e o topo das torres ficam bem acima
// do centro da unidade; o clique precisa pegar onde o jogador está vendo o boneco.

/** Retângulo do corpo em relação ao centro da unidade (y cresce para baixo). */
export interface BodyRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Algo clicável/marcável na tela: posição desenhada e corpo. */
export interface Targetable {
  x: number;
  y: number;
  body: BodyRect;
}

/**
 * Se o ponto (px, py) cai no corpo (com `slop` de folga em volta), devolve a distância até o
 * centro do corpo, para desempatar unidades sobrepostas (a menor vence). Fora, devolve undefined.
 */
export function bodyHit(unit: Targetable, px: number, py: number, slop: number): number | undefined {
  const { x, y, body } = unit;
  if (px < x + body.left - slop || px > x + body.right + slop) return undefined;
  if (py < y + body.top - slop || py > y + body.bottom + slop) return undefined;
  const cx = x + (body.left + body.right) / 2;
  const cy = y + (body.top + body.bottom) / 2;
  return Math.hypot(px - cx, py - cy);
}
