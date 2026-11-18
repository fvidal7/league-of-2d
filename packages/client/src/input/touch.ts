/**
 * Modo toque: liga sozinho em aparelhos de ponteiro "grosso" (celular, tablet) ou no primeiro
 * toque na tela (notebook com tela sensível). Uma vez ligado, fica ligado até recarregar a página.
 */
const listeners = new Set<() => void>();

let touchMode = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

if (!touchMode && typeof window !== "undefined") {
  window.addEventListener(
    "touchstart",
    () => {
      if (touchMode) return;
      touchMode = true;
      listeners.forEach((fn) => fn());
    },
    { capture: true, passive: true, once: true },
  );
}

export function isTouchMode(): boolean {
  return touchMode;
}

/** Avisa quando o modo toque ligar. Devolve a função para cancelar o aviso. */
export function onTouchMode(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Eventos entre os botões de toque (HUD) e a cena da partida, via `game.events`. */
export const TOUCH_EVENTS = {
  /** HUD → partida: botão da Q (liga/desliga a mira). */
  q: "touch:q",
  /** HUD → partida: botão de parar. */
  stop: "touch:stop",
  /** HUD → partida: centralizar e seguir o herói. */
  center: "touch:center",
  /** Partida → HUD: a mira da Q ligou/desligou. Arg: boolean. */
  aiming: "touch:aiming",
} as const;
