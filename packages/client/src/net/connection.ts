import { Client, type Room } from "@colyseus/sdk";
import { DEFAULT_SERVER_PORT, ROOM_NAME, type CommandName, type Commands, type JoinOptions } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";

// `any` aqui é borda da lib: o primeiro parâmetro é o tipo da room do servidor, que o cliente não importa.
export type MatchRoom = Room<any, MatchState>;

/** Em dev, o servidor fica no mesmo host do Vite, na porta padrão. */
function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (fromEnv) return fromEnv;
  const protocol = window.location.protocol === "https:" ? "https" : "http";
  return `${protocol}://${window.location.hostname}:${DEFAULT_SERVER_PORT}`;
}

const client = new Client(serverUrl());

/** Provisório até o lobby (marco 8): entra em qualquer sala aberta ou cria uma. */
export function joinAnyMatch(options: JoinOptions): Promise<MatchRoom> {
  return client.joinOrCreate<MatchState>(ROOM_NAME, options);
}

/** Envia um comando (intenção) ao servidor, com o formato checado em tempo de compilação. */
export function sendCommand<K extends CommandName>(room: MatchRoom, name: K, payload: Commands[K]): void {
  room.send(name, payload);
}
