// Validação do formato dos comandos vindos do cliente. Mensagem fora do formato é descartada.
import { isHeroType, isTeam, type Commands, type HeroType } from "@moba/shared";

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

export function parseAttack(msg: unknown): Commands["attack"] | null {
  if (!isObject(msg) || typeof msg.targetId !== "string" || msg.targetId.length > 64) return null;
  return { targetId: msg.targetId };
}

export function parseCast(msg: unknown): (Commands["cast"] & { x: number; y: number }) | null {
  if (!isObject(msg) || msg.slot !== "Q" || !isFiniteNumber(msg.x) || !isFiniteNumber(msg.y)) return null;
  return { slot: "Q", x: msg.x, y: msg.y };
}

export function parseLobbyTeam(msg: unknown): Commands["lobby:team"] | null {
  if (!isObject(msg) || !isTeam(msg.team)) return null;
  return { team: msg.team };
}

export function parseLobbyHero(msg: unknown): { heroType: HeroType } | null {
  if (!isObject(msg) || !isHeroType(msg.heroType)) return null;
  return { heroType: msg.heroType };
}

export function parseLobbyReady(msg: unknown): Commands["lobby:ready"] | null {
  if (!isObject(msg) || typeof msg.ready !== "boolean") return null;
  return { ready: msg.ready };
}
