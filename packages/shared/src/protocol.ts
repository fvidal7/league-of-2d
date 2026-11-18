// Contrato entre cliente e servidor: nome da room, porta padrão, comandos e eventos.

export const ROOM_NAME = "match";
export const DEFAULT_SERVER_PORT = 2567;

export type Team = "blue" | "red";
/** Time dos monstros neutros: inimigo de todo mundo. */
export const NEUTRAL_TEAM = "neutral";
export type Phase = "lobby" | "playing" | "ended";

/** Opções enviadas pelo cliente ao criar ou entrar numa sala. */
export interface JoinOptions {
  name: string;
}

export function isTeam(v: unknown): v is Team {
  return v === "blue" || v === "red";
}

/** Regras do lobby. */
export const LOBBY = {
  /** Maior formato possível (5v5). O formato da sala (`MatchState.teamSize`) vai de 1 a isto. */
  maxPerTeam: 5,
  /** Formato com que a sala nasce (2 = 2v2). Quem criou a sala pode mudar no lobby. */
  defaultTeamSize: 2,
  /** Mínimo para começar (o modo DEV_SOLO permite 1). Também precisa de 1 por time. */
  minPlayers: 2,
  /** Quanto tempo (s) o herói espera o jogador voltar depois de cair a conexão. */
  reconnectSeconds: 20,
  maxNameLength: 16,
} as const;

/** Efeitos de habilidade que o cliente desenha. */
export type SkillEffect =
  | "fireball" // explosão da bola de fogo
  | "investida" // início da investida (x, y = ponto final)
  | "passo" // salto do Passo ágil (x, y = ponto final)
  | "escudo" // escudo do Cavaleiro ligou
  | "sismo" // Golpe sísmico em volta do Cavaleiro
  | "geada" // área de gelo da Maga
  | "meteoroAviso" // marca no chão onde o meteoro vai cair
  | "meteoro" // queda do meteoro
  | "cacador" // Flecha do caçador acertou um herói
  | "palma" // Palma curativa do Monge (área no ponto)
  | "bencao" // Bênção do Monge (em volta dele; radius = alcance)
  | "santuario" // Santuário do Monge começou (fica no chão SKILLS.santuarioSeconds)
  | "fumaca" // Bomba de fumaça do Ninja (x, y = onde ele aparece)
  | "marca" // Marca da morte: o Ninja apareceu atrás do alvo (x, y = alvo)
  | "golpeAviso" // Ciclope vai bater no chão (x, y = ele; radius = área)
  | "golpe"; // Ciclope bateu no chão

/** Eventos que o servidor manda para todos (efeitos visuais; o estado continua no schema). */
export interface ServerEvents {
  /** Uma unidade levou dano. */
  hit: { targetId: string; sourceId: string; amount: number };
  /** Herói recuperou HP por habilidade (mostrado como "+N" verde). */
  heal: { targetId: string; sourceId: string; amount: number };
  /** Um herói ganhou ouro por last hit, abate ou torre (mostrado como "+20" no lugar). */
  reward: { heroId: string; gold: number; x: number; y: number };
  /** Efeito visual de habilidade (explosão, investida, aviso do meteoro...). */
  skill: { kind: SkillEffect; heroId: string; x: number; y: number; radius: number };
  /** Herói abatido (killerId pode ser torre ou minion). Vai para o feed de abates. */
  kill: { killerId: string; victimId: string };
  /** Estrutura destruída. */
  towerDown: { towerId: string; team: Team; tier: string };
  /** Herói subiu de nível. */
  levelUp: { heroId: string; level: number };
  /** Runa apareceu na ilha do rio de baixo ou um herói a pegou (heroId vazio quando apareceu). */
  rune: { action: "spawn" | "taken"; kind: string; heroId: string; x: number; y: number };
  /** Monstro épico apareceu no covil ou foi derrotado (team = time de quem deu o último golpe). */
  monster: { kind: "spawn" | "slain"; monsterId: string; team: Team | ""; killerId: string };
}

/** Comandos (intenções) que o cliente pode enviar. O servidor valida tudo. */
export interface Commands {
  move: { x: number; y: number };
  attack: { targetId: string };
  cast: { slot: "Q" | "W" | "R"; x?: number; y?: number; targetId?: string };
  /** Loja (na própria base ou morto). */
  buy: { itemId: string };
  sell: { slot: number };
  stop: Record<string, never>;
  /** Lobby: trocar de time, escolher herói e marcar pronto. */
  "lobby:team": { team: Team };
  "lobby:hero": { heroType: string };
  "lobby:ready": { ready: boolean };
  /** Só o dono da sala: muda o formato (1 = 1v1 ... 5 = 5v5). */
  "lobby:format": { teamSize: number };
}

export type CommandName = keyof Commands;

/** Caracteres do código da sala, sem os que se confundem (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 4;

/** Normaliza o que o jogador digitou como código (minúsculas, espaços). */
export function normalizeRoomCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}
