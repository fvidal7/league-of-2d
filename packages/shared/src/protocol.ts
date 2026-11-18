// Contrato entre cliente e servidor: nome da room, porta padrão e comandos.

export const ROOM_NAME = "match";
export const DEFAULT_SERVER_PORT = 2567;

export type Team = "blue" | "red";
export type Phase = "lobby" | "playing" | "ended";

/** Opções enviadas pelo cliente ao entrar na sala. */
export interface JoinOptions {
  name: string;
  /** Provisório até o lobby (marco 8): herói escolhido pela URL (?heroi=maga). */
  heroType?: string;
  /** Provisório até o lobby (marco 8): time escolhido pela URL (?time=azul). */
  team?: string;
}

export function isTeam(v: unknown): v is Team {
  return v === "blue" || v === "red";
}

/** Eventos que o servidor manda para todos (efeitos visuais; o estado continua no schema). */
export interface ServerEvents {
  /** Uma unidade levou dano. */
  hit: { targetId: string; sourceId: string; amount: number };
  /** Um herói ganhou ouro por last hit, abate ou torre (mostrado como "+20" no lugar). */
  reward: { heroId: string; gold: number; x: number; y: number };
  /** Efeito visual de skill (explosão da bola de fogo, investida). */
  skill: { kind: "fireball" | "investida"; heroId: string; x: number; y: number; radius: number };
}

/** Comandos (intenções) que o cliente pode enviar. O servidor valida tudo. */
export interface Commands {
  move: { x: number; y: number };
  attack: { targetId: string };
  cast: { slot: "Q"; x?: number; y?: number; targetId?: string };
  stop: Record<string, never>;
}

export type CommandName = keyof Commands;

/** Caracteres do código da sala, sem os que se confundem (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 4;
