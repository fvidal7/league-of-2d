// Sinais rápidos no PC: Alt ou G segurado + botão esquerdo. Clique = sinal rápido (no inimigo vira
// "Atacar"); arrastar abre a roda e o lado escolhido decide o tipo. Sem Phaser, para testar no Node.

import type { PingKind } from "@moba/shared";

/** Partida → HUD (`game.events`): chegou um sinal de aliado. Arg: o ServerEvents["ping"]. */
export const PING_EVENT = "ping:received";

/** A tecla G está apertada (fora de campos de texto). Alt vem do próprio evento do mouse. */
let gHeld = false;

if (typeof window !== "undefined") {
  const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyG" && !typing(e)) gHeld = true;
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "KeyG") gHeld = false;
  });
  window.addEventListener("blur", () => (gHeld = false));
}

/** O clique é um sinal? (Alt ou G segurado). */
export function isPingModifier(event: { altKey?: boolean } | undefined): boolean {
  return gHeld || !!event?.altKey;
}

/** Até quantos px de tela o arraste ainda conta como clique (sinal rápido). */
export const PING_WHEEL_DEAD_ZONE = 22;
/** Raio da roda desenhada (px de tela). */
export const PING_WHEEL_RADIUS = 64;

/** Os 4 lados da roda: cima, direita, baixo e esquerda. */
export const PING_WHEEL: readonly { kind: PingKind; angle: number }[] = [
  { kind: "atacar", angle: -Math.PI / 2 },
  { kind: "caminho", angle: 0 },
  { kind: "recuar", angle: Math.PI / 2 },
  { kind: "cuidado", angle: Math.PI },
];

/**
 * Tipo escolhido pelo arraste (px de tela, a partir de onde apertou). Dentro da zona morta é o sinal
 * rápido: "atacar" em cima de um inimigo, senão "sinal".
 */
export function pingFromDrag(dx: number, dy: number, onEnemy: boolean): PingKind {
  if (Math.hypot(dx, dy) < PING_WHEEL_DEAD_ZONE) return onEnemy ? "atacar" : "sinal";
  const angle = Math.atan2(dy, dx);
  let best = PING_WHEEL[0]!;
  let bestDiff = Infinity;
  for (const option of PING_WHEEL) {
    const diff = Math.abs(Math.atan2(Math.sin(angle - option.angle), Math.cos(angle - option.angle)));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = option;
    }
  }
  return best.kind;
}
