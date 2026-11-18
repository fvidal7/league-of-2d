// Contrato entre cliente e servidor: nome da room, porta padrão e comandos.

export const ROOM_NAME = "match";
export const DEFAULT_SERVER_PORT = 2567;

export type Team = "blue" | "red";
export type Phase = "lobby" | "playing" | "ended";

/** Opções enviadas pelo cliente ao entrar na sala. */
export interface JoinOptions {
  name: string;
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
