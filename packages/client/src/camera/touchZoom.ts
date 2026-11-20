// Zoom inicial no celular: a tela deitada tem pouca altura, e no zoom 1 aparecia só um pedaço
// pequeno do mapa em volta do herói. Afasta a câmera até mostrar uns TOUCH_VIEW_HEIGHT px do mundo
// na vertical, sem passar de TOUCH_MIN_ZOOM (longe demais o pixel art fica miúdo) nem aproximar
// além do 1× (tela grande, como tablet, fica como no PC). A pinça continua mudando à vontade.

/** Altura do mundo (px) que o celular deitado mostra ao começar. */
export const TOUCH_VIEW_HEIGHT = 520;
export const TOUCH_MIN_ZOOM = 0.6;

export function touchZoom(viewHeight: number): number {
  const zoom = Math.min(1, Math.max(TOUCH_MIN_ZOOM, viewHeight / TOUCH_VIEW_HEIGHT));
  return Math.round(zoom * 100) / 100;
}
