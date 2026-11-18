// Validação do formato dos comandos vindos do cliente. Mensagem fora do formato é descartada.
import type { Commands } from "@moba/shared";

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export function parseMove(msg: unknown): Commands["move"] | null {
  if (!isObject(msg) || !isFiniteNumber(msg.x) || !isFiniteNumber(msg.y)) return null;
  return { x: msg.x, y: msg.y };
}
