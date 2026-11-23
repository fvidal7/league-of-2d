// Mira antecipada: onde mirar para acertar quem anda. Usada pelo toque (cliente) e pelos bots
// na dificuldade difícil (servidor).

import type { Vec2 } from "./math";

/** Antecipação máxima (ms): mais que isso o alvo já mudou de ideia, não adianta prever. */
export const LEAD_MAX_MS = 1200;

/**
 * Onde mirar para acertar quem anda: o ponto em que o alvo, seguindo reto em `velocity` (px/s),
 * estará quando o golpe chegar. O golpe sai de `from` a `timing.speed` px/s (0 = chega na hora) e
 * cai `timing.delayMs` depois; `extraMs` soma o atraso até o servidor receber o pedido. A conta é
 * refeita algumas vezes (o tempo de voo depende do ponto), e a antecipação não passa de `LEAD_MAX_MS`.
 */
export function leadTarget(
  from: Vec2,
  target: Vec2,
  velocity: Vec2,
  timing: { speed: number; delayMs: number },
  extraMs = 0,
): Vec2 {
  if (Math.hypot(velocity.x, velocity.y) < 1) return { x: target.x, y: target.y };
  let t = 0;
  let at = { x: target.x, y: target.y };
  for (let i = 0; i < 6; i++) {
    const flightMs = timing.speed > 0 ? (Math.hypot(at.x - from.x, at.y - from.y) / timing.speed) * 1000 : 0;
    t = Math.min(LEAD_MAX_MS, extraMs + timing.delayMs + flightMs);
    at = { x: target.x + (velocity.x * t) / 1000, y: target.y + (velocity.y * t) / 1000 };
  }
  return at;
}
