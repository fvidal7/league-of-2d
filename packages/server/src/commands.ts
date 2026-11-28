// Validação do formato dos comandos vindos do cliente. Mensagem fora do formato é descartada.
import { LOBBY, RTT, SHOP, isBotDifficulty, isGameMode, isHeroType, isPingKind, isSkillSlot, isTeam, type Commands, type GameMode, type HeroType, type PingKind, type SkillSlot } from "@moba/shared";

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

/** Direção do teclado, normalizada. Vetor quase nulo vira (0, 0) (= parou de apertar). */
export function parseMoveDir(msg: unknown): Commands["moveDir"] | null {
  if (!isObject(msg) || !isFiniteNumber(msg.x) || !isFiniteNumber(msg.y)) return null;
  const len = Math.hypot(msg.x, msg.y);
  if (len < 0.01) return { x: 0, y: 0 };
  return { x: msg.x / len, y: msg.y / len };
}

export function parseAttack(msg: unknown): Commands["attack"] | null {
  if (!isObject(msg) || typeof msg.targetId !== "string" || msg.targetId.length > 64) return null;
  return { targetId: msg.targetId };
}

export function parseCast(msg: unknown): { slot: SkillSlot; x: number; y: number } | null {
  if (!isObject(msg) || !isSkillSlot(msg.slot) || !isFiniteNumber(msg.x) || !isFiniteNumber(msg.y)) return null;
  return { slot: msg.slot, x: msg.x, y: msg.y };
}

export function parseBuy(msg: unknown): Commands["buy"] | null {
  if (!isObject(msg) || typeof msg.itemId !== "string" || msg.itemId.length > 32) return null;
  return { itemId: msg.itemId };
}

/** Consumível pelo id ({ id: "pocao" }); id desconhecido é recusado depois, nas regras. */
export function parseConsumable(msg: unknown): { id: string } | null {
  if (!isObject(msg) || typeof msg.id !== "string" || msg.id.length > 32) return null;
  return { id: msg.id };
}

export function parseSell(msg: unknown): Commands["sell"] | null {
  if (!isObject(msg) || !Number.isInteger(msg.slot)) return null;
  const slot = msg.slot as number;
  return slot >= 0 && slot < SHOP.slots ? { slot } : null;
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

export function parseSurrender(msg: unknown): Commands["surrender"] | null {
  if (!isObject(msg) || typeof msg.yes !== "boolean") return null;
  return { yes: msg.yes };
}

export function parseLobbyLane(msg: unknown): Commands["lobby:lane"] | null {
  if (!isObject(msg) || typeof msg.lane !== "string" || msg.lane.length > 16) return null;
  return { lane: msg.lane };
}

export function parseLobbyFormat(msg: unknown): Commands["lobby:format"] | null {
  if (!isObject(msg) || !Number.isInteger(msg.teamSize)) return null;
  const teamSize = msg.teamSize as number;
  return teamSize >= 1 && teamSize <= LOBBY.maxPerTeam ? { teamSize } : null;
}

export function parseLobbyBots(msg: unknown): Commands["lobby:bots"] | null {
  if (!isObject(msg) || !isBotDifficulty(msg.difficulty)) return null;
  return { difficulty: msg.difficulty };
}

export function parseLobbyKick(msg: unknown): Commands["lobby:kick"] | null {
  if (!isObject(msg) || typeof msg.id !== "string" || msg.id.length === 0 || msg.id.length > 64) return null;
  return { id: msg.id };
}

export function parseLobbyGameMode(msg: unknown): { gameMode: GameMode } | null {
  return isObject(msg) && isGameMode(msg.gameMode) ? { gameMode: msg.gameMode } : null;
}

/** Sinal rápido: tipo conhecido e ponto; `targetId` opcional (vazio = só o ponto). */
export function parsePing(msg: unknown): { kind: PingKind; x: number; y: number; targetId: string } | null {
  if (!isObject(msg) || !isPingKind(msg.kind) || !isFiniteNumber(msg.x) || !isFiniteNumber(msg.y)) return null;
  const targetId = typeof msg.targetId === "string" && msg.targetId.length <= 64 ? msg.targetId : "";
  return { kind: msg.kind, x: msg.x, y: msg.y, targetId };
}

/** Medida do atraso: `t` volta para o cliente como veio; o `ping` dele fica entre 0 e RTT.maxMs. */
export function parseRtt(msg: unknown): Commands["rtt"] | null {
  if (!isObject(msg) || !isFiniteNumber(msg.t)) return null;
  const ping = isFiniteNumber(msg.ping) ? Math.round(Math.min(RTT.maxMs, Math.max(0, msg.ping))) : 0;
  return { t: msg.t, ping };
}
