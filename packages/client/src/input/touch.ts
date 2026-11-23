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

/** Eventos entre os controles de toque (HUD) e a cena da partida, via `game.events`. */
export const TOUCH_EVENTS = {
  /** HUD → partida: direção do joystick, vetor unitário ({ x: 0, y: 0 } = soltou). */
  move: "touch:move",
  /**
   * HUD → partida: botão de ataque apertado (repete enquanto segurado). Args: "any" | "minion", se é
   * repetição e, quando soltou depois de arrastar, a mira (arraste dividido pelo máximo, de 0 a 1).
   */
  attack: "touch:attack",
  /**
   * HUD → partida: mira arrastada do botão de ataque. Args: o arraste (como em `aim`) e se o dedo
   * está em cima de Cancelar; arraste null quando a mira some.
   */
  attackAim: "touch:attackAim",
  /**
   * HUD → partida: mira arrastada da habilidade. Args: slot e o arraste dividido pelo máximo
   * (tamanho de 0 a 1), ou slot null quando a mira some (lançou ou cancelou).
   */
  aim: "touch:aim",
  /** HUD → partida: soltou a habilidade. Args: slot e o arraste (como em `aim`) ou null = tocou sem mirar. */
  cast: "touch:cast",
  /** HUD → HUD: abrir/fechar a loja. */
  shop: "touch:shop",
  /** HUD → HUD: abrir/fechar o relato de problema. */
  report: "touch:report",
  /** HUD (menu "···") → HUD: abre o menu da partida (render-se, sair). */
  menu: "touch:menu",
  /** HUD → partida: prender a câmera no herói de novo (depois de espiar pelo minimapa). */
  center: "touch:center",
  /** HUD → partida: voltar para a base (botão do painel ou do toque; o mesmo da tecla B). */
  recall: "touch:recall",
  /** HUD → partida: usar consumível. Arg: id (ConsumableId). O mesmo das teclas numéricas. */
  consumable: "touch:consumable",
  /** HUD → partida: sinal escolhido no botão de sinais. Arg: PingKind. */
  ping: "touch:ping",
} as const;

export type TouchAttackKind = "any" | "minion";
