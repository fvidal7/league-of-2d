// Esquema de controle escolhido nas Configurações: mouse (clique direito para andar, o padrão) ou
// teclado (WASD para andar). Guardado com o resto em `settings.ts`; no toque vale só para um teclado
// físico ligado junto.

import type { SkillSlot } from "@moba/shared";
import { getSettings, isControlScheme, updateSettings, type ControlScheme } from "../settings";

export { isControlScheme, type ControlScheme };

export const CONTROL_SCHEME_LABEL: Record<ControlScheme, string> = {
  mouse: "Mouse (clique)",
  wasd: "Teclado (WASD)",
};

export function loadControlScheme(): ControlScheme {
  return getSettings().controlScheme;
}

/**
 * Ataque rápido (só no esquema de mouse): apertar A já dá o ataque-movimento até o cursor, sem
 * precisar clicar. Desligado (o padrão), o A arma a mira e o clique esquerdo dá a ordem.
 */
export function loadQuickAttack(): boolean {
  return getSettings().quickAttack;
}

/** Evento do jogo (`game.events`) quando o Y liga/desliga a câmera presa; o HUD mostra o aviso. */
export const CAMERA_LOCK_EVENT = "camera:lock";

/**
 * Câmera presa no herói no esquema de mouse (no WASD e no toque ela sempre começa presa). Arrastar
 * (o mapa ou o minimapa) espia e, ao soltar, ela volta; Y liga/desliga na partida. Desligada (o padrão), Espaço só centraliza.
 */
export function loadCameraLock(): boolean {
  return getSettings().cameraLock;
}

export function saveCameraLock(on: boolean): void {
  updateSettings({ cameraLock: on });
}

/** No WASD o W anda, então a habilidade W vai para o E. */
const WASD_SKILL_KEYS: Record<SkillSlot, string> = { Q: "Q", W: "E", R: "R" };

/** Tecla que usa a habilidade no esquema escolhido (é o que o HUD mostra). */
export function skillKey(slot: SkillSlot, scheme: ControlScheme = loadControlScheme()): string {
  return scheme === "wasd" ? WASD_SKILL_KEYS[slot] : slot;
}

/** Direção das teclas apertadas (cada eixo -1, 0 ou 1), normalizada na diagonal. */
export function keyDirection(up: boolean, down: boolean, left: boolean, right: boolean): { x: number; y: number } {
  const x = (right ? 1 : 0) - (left ? 1 : 0);
  const y = (down ? 1 : 0) - (up ? 1 : 0);
  if (x !== 0 && y !== 0) return { x: x * Math.SQRT1_2, y: y * Math.SQRT1_2 };
  return { x, y };
}
