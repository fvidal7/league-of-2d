// Contas do modo arena usadas pelo servidor e pelo cliente (o relógio da partida conta para baixo).

import { ARENA, GEMS } from "./balance";

/** Duração do modo (ms): o de gemas é mais longo, por causa da contagem. */
export function arenaDurationMs(mode: string): number {
  return (mode === "gemas" ? GEMS.durationSeconds : ARENA.durationSeconds) * 1000;
}

/** Quanto tempo falta na arena (ms; 0 quando acabou, inclusive na morte súbita). */
export function arenaTimeLeftMs(timeMs: number, mode: string): number {
  return Math.max(0, arenaDurationMs(mode) - timeMs);
}
