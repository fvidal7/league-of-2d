/** Margens da tela que o aparelho reserva (entalhe do iPhone deitado, barra de gestos). */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

let probe: HTMLDivElement | undefined;

/**
 * Lê `env(safe-area-inset-*)` por um elemento invisível (o `viewport-fit=cover` do index.html
 * faz o jogo ocupar a tela inteira, inclusive atrás do entalhe). Fora do navegador, tudo 0.
 */
export function safeAreaInsets(): Insets {
  if (typeof document === "undefined") return { top: 0, right: 0, bottom: 0, left: 0 };
  if (!probe) {
    probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
      "padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.appendChild(probe);
  }
  const style = getComputedStyle(probe);
  const px = (v: string) => parseFloat(v) || 0;
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
}
