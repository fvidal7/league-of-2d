// Contas do modo arena usadas pelo servidor e pelo cliente (o relógio da partida conta para baixo).

import { ARENA } from "./balance";

/** Quanto tempo falta na arena (ms; 0 quando acabou, inclusive na morte súbita). */
export function arenaTimeLeftMs(timeMs: number): number {
  return Math.max(0, ARENA.durationSeconds * 1000 - timeMs);
}
