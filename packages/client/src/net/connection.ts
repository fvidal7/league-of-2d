import { Client, type Room } from "@colyseus/sdk";
import {
  DEFAULT_SERVER_PORT,
  REPORT,
  ROOM_NAME,
  normalizeRoomCode,
  type CommandName,
  type Commands,
  type JoinOptions,
  type ReportRequest,
} from "@moba/shared";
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

/** Token para voltar à mesma sala depois de recarregar a página (por aba). */
const TOKEN_KEY = "moba:reconnect";

function saveToken(room: MatchRoom): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, room.reconnectionToken);
  } catch {
    // Sem storage (aba privada etc.): só não dá para voltar depois de recarregar.
  }
}

export function forgetRoom(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // idem
  }
}

/** Liga o salvamento do token: logo após entrar e de novo a cada reconexão automática. */
function track(room: MatchRoom): MatchRoom {
  saveToken(room);
  room.onReconnect(() => saveToken(room));
  // Só no `pnpm dev`: a sala fica no console do navegador para os atalhos de dev
  // (ex.: `__room.send("dev:level")`, `__room.send("dev:damage", { targetId })`).
  if (import.meta.env.DEV) (globalThis as { __room?: MatchRoom }).__room = room;
  return room;
}

export async function createRoom(options: JoinOptions): Promise<MatchRoom> {
  return track(await client.create<MatchState>(ROOM_NAME, options));
}

export async function joinRoom(code: string, options: JoinOptions): Promise<MatchRoom> {
  return track(await client.joinById<MatchState>(normalizeRoomCode(code), options));
}

/** Tenta voltar à sala desta aba (após recarregar a página). */
export async function reconnectSaved(): Promise<MatchRoom | null> {
  let token: string | null = null;
  try {
    token = sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    return track(await client.reconnect<MatchState>(token));
  } catch {
    forgetRoom();
    return null;
  }
}

/** Mensagem de erro em português para falhas ao criar/entrar. */
export function describeJoinError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/locked|already started|já começou/i.test(text)) return "Essa partida já começou.";
  if (/not found|no rooms|invalid/i.test(text)) return "Sala não encontrada. Confira o código.";
  if (/full|cheia|maxClients/i.test(text)) return "A sala está cheia.";
  if (/fetch|network|ECONNREFUSED/i.test(text)) return "Servidor fora do ar. Ele está rodando?";
  return `Não foi possível entrar: ${text}`;
}

/** Manda um relato de problema ao servidor do jogo (HTTP: o print não cabe numa mensagem do WebSocket). */
export async function sendReport(report: ReportRequest): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${serverUrl()}${REPORT.path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return res.ok && data.ok ? { ok: true } : { ok: false, error: data.error ?? `erro ${res.status}` };
  } catch {
    return { ok: false, error: "sem conexão com o servidor" };
  }
}

/** Envia um comando (intenção) ao servidor, com o formato checado em tempo de compilação. */
export function sendCommand<K extends CommandName>(room: MatchRoom, name: K, payload: Commands[K]): void {
  room.send(name, payload);
}
