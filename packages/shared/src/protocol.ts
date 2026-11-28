// Contrato entre cliente e servidor: nome da room, porta padrão, comandos e eventos.

import type { DamageType, SkillSlot } from "./balance";
import type { MatchSummary } from "./matchSummary";

export const ROOM_NAME = "match";
export const DEFAULT_SERVER_PORT = 2567;

export type Team = "blue" | "red";
/** Time dos monstros neutros: inimigo de todo mundo. */
export const NEUTRAL_TEAM = "neutral";
export type Phase = "lobby" | "playing" | "ended";

/**
 * Modo da sala, escolhido ao criar: "amigos" (times livres) ou "bots" (contra bots: os humanos
 * ficam todos no azul, o vermelho é só de bots e dá para começar sozinho).
 */
export type RoomMode = "amigos" | "bots";

export function isRoomMode(v: unknown): v is RoomMode {
  return v === "amigos" || v === "bots";
}

/**
 * Modo de jogo: "moba" (lanes, torres e nexus), "arena" (mata-mata curto; ver ARENA no balance),
 * "zona" (dominação no mapa da arena; ver ZONE) ou "gemas" (juntar as gemas da mina; ver GEMS).
 */
export const GAME_MODES = ["moba", "arena", "zona", "gemas"] as const;
export type GameMode = (typeof GAME_MODES)[number];

export function isGameMode(v: unknown): v is GameMode {
  return typeof v === "string" && (GAME_MODES as readonly string[]).includes(v);
}

/** Nome do modo no lobby. */
export const GAME_MODE_LABEL: Record<GameMode, string> = { moba: "MOBA", arena: "Arena", zona: "Zona", gemas: "Gemas" };

/** Opções enviadas pelo cliente ao criar ou entrar numa sala (`mode` só vale ao criar). */
export interface JoinOptions {
  name: string;
  mode?: RoomMode;
}

export function isTeam(v: unknown): v is Team {
  return v === "blue" || v === "red";
}

/** Regras do lobby. */
export const LOBBY = {
  /** Maior formato possível (4v4). O formato da sala (`MatchState.teamSize`) vai de 1 a isto. */
  maxPerTeam: 4,
  /** Formato com que a sala nasce (2 = 2v2). Quem criou a sala pode mudar no lobby. */
  defaultTeamSize: 2,
  /** Mínimo para começar na sala de amigos (contra bots, ou com DEV_SOLO, basta 1). Também precisa de 1 por time. */
  minPlayers: 2,
  /** No lobby: quanto tempo (s) a sala espera o jogador voltar depois de cair (na partida, LEAVER). */
  reconnectSeconds: 20,
  maxNameLength: 16,
  /** Chat do lobby: tamanho máximo de uma mensagem. */
  chatMaxLength: 120,
  /** Cada jogador manda no máximo `chatBurst` mensagens a cada `chatWindowSeconds` (as outras são descartadas). */
  chatBurst: 5,
  chatWindowSeconds: 10,
  /** Últimas mensagens guardadas pela sala, para quem entra depois. */
  chatHistory: 30,
} as const;

/** Uma mensagem do chat do lobby. `id` cresce a cada mensagem da sala. */
export interface ChatLine {
  id: number;
  heroId: string;
  name: string;
  team: Team;
  text: string;
}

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
  | "marcaAviso" // Marca da morte lançada: o alvo (targetId) está marcado; o golpe sai em SKILLS.marcaWindupSeconds (fromX, fromY = Ninja)
  | "marca" // Marca da morte: o Ninja apareceu atrás do alvo (x, y = alvo)
  | "marcaFalha" // a Marca da morte não saiu (Ninja atordoado ou alvo morto; targetId)
  | "corte" // Corte em arco do Samurai (x, y = ponta da mira; radius = alcance)
  | "sede" // Sede de batalha do Samurai ligou (x, y = ele)
  | "milCortes" // Mil cortes: o Samurai saiu (x, y = ponto mais longe; volta depois)
  | "raio" // um salto do Raio em cadeia (fromX, fromY → x, y)
  | "raizes" // Raízes do Xamã (área no ponto)
  | "tempestade" // Tempestade do Xamã começou (fica no chão SKILLS.tempestadeSeconds)
  | "trovao" // um raio da Tempestade caiu (área inteira)
  | "brado" // Brado real da Princesa (em volta dela; radius = área)
  | "chamado" // Chamado da coroa acertou um herói: a Princesa avança (x, y = ponto final)
  | "decretoAviso" // marca do Decreto real no chão (radius = área; o centro que atordoa é SKILLS.decretoCenterRadius)
  | "decreto" // o Decreto real caiu
  | "troca" // Troca de pele: o Envenenador avança e some (fromX, fromY = onde ficou a casca; x, y = ponto final)
  | "casca" // a casca estourou numa nuvem de veneno (radius = área; fica SKILLS.cascaCloudSeconds)
  | "erupcao" // Erupção detonou o veneno de um inimigo (fromX, fromY = Envenenador; x, y = alvo)
  | "salto" // Salto brutal do Berserker começou (x, y = onde vai cair)
  | "saltoImpacto" // o Berserker caiu (radius = área)
  | "grito" // Grito aterrorizante (em volta dele; radius = área)
  | "imortal" // Fúria imortal ligou (x, y = ele)
  | "golpeAviso" // Ciclope vai bater no chão (x, y = ele; radius = área)
  | "golpe" // Ciclope bateu no chão
  | "retorno" // o herói chegou na base pelo retorno (fromX, fromY = de onde saiu; x, y = onde chegou)
  | "bumerangue" // a faca bumerangue do Malabarista voltou como crítico num herói (x, y = ele)
  | "pirueta" // Pirueta do Malabarista (x, y = ponto final)
  | "leque" // Leque de lâminas do Malabarista ligou (x, y = ele)
  | "rasante" // Rasante da Coruja começou (x, y = ponto mais longe)
  | "marcaCoruja" // o Rasante marcou um inimigo (targetId; dura SKILLS.rasanteMarkSeconds)
  | "marcaGasta" // a marca do Rasante foi gasta (targetId; x, y = ele)
  | "voo" // a Coruja levantou voo (x, y = ela; voa SKILLS.vooSeconds)
  | "pouso" // o Voo da Coruja acabou e ela pousou (x, y = onde)
  | "mergulhoAviso" // a Coruja subiu: sombra onde ela vai cair (radius = área; o centro que atordoa é SKILLS.mergulhoCenterRadius)
  | "mergulho" // a Coruja caiu (radius = área)
  | "acoite" // Açoite do Carcereiro (fromX, fromY = ele; x, y = ponta da mira; radius = alcance)
  | "grilhao" // passiva Grilhões: o herói ganhou um grilhão (targetId; stacks = quantos tem agora)
  | "grilhaoPreso" // o 3º grilhão prendeu o herói (targetId; x, y = ele)
  | "elo" // Elo de ferro: corrente entre o Carcereiro (heroId) e o herói (targetId); dura SKILLS.eloSeconds
  | "eloFim" // o Elo de ferro do Carcereiro (heroId) acabou sem esticar
  | "eloPuxao" // a corrente esticou: o herói (targetId) é puxado até o Carcereiro (x, y = onde ele para)
  | "sentenca" // Sentença no herói (targetId); dura SKILLS.sentencaSeconds
  | "sentencaCumprida" // o herói sentenciado morreu (targetId; x, y = ele): o Carcereiro se cura
  | "bolha" // Bolha da Guardiã no aliado (targetId); dura até estourar (no máximo SKILLS.bolhaSeconds)
  | "bolhaEstoura" // a bolha estourou (targetId; x, y = ele; radius = área do empurrão, 0 = sem empurrão)
  | "ressaca"; // passiva Ressaca: um inimigo empurrado bateu em parede, água ou torre (x, y = onde)

/** Eventos que o servidor manda para todos (efeitos visuais; o estado continua no schema). */
export interface ServerEvents {
  /** Uma unidade levou dano. */
  hit: {
    targetId: string;
    sourceId: string;
    amount: number;
    /** Acerto crítico de auto-ataque (o número aparece maior). */
    crit?: boolean;
  };
  /** Herói recuperou HP por habilidade (mostrado como "+N" verde). */
  heal: { targetId: string; sourceId: string; amount: number };
  /** Um herói ganhou ouro por last hit, abate ou torre (mostrado como "+20" no lugar). */
  reward: { heroId: string; gold: number; x: number; y: number };
  /** Efeito visual de habilidade (explosão, investida, aviso do meteoro...). */
  skill: {
    kind: SkillEffect;
    heroId: string;
    x: number;
    y: number;
    radius: number;
    fromX?: number;
    fromY?: number;
    /** Unidade em que o efeito fica (marca do Rasante, grilhão, elo, sentença, bolha). */
    targetId?: string;
    /** Grilhões: quantos o herói tem agora. */
    stacks?: number;
  };
  /**
   * Herói abatido (killerId pode ser torre, minion ou monstro, quando nenhum herói inimigo bateu na
   * vítima nos últimos ASSIST.windowSeconds: senão o abate é do último que bateu). Vai para o feed de abates. Quando quem abateu
   * é herói: `multi` = abates seguidos dele (1 = só este, 2 = abate duplo...), `streak` = a sequência
   * dele agora e `bounty` = ouro a mais pago por encerrar a sequência da vítima (`victimStreak`).
   */
  kill: {
    killerId: string;
    victimId: string;
    multi: number;
    streak: number;
    bounty: number;
    victimStreak: number;
    /** Quem ajudou (ASSIST) e o ouro de cada um. */
    assistIds: string[];
    assistGold: number;
  };
  /** Estrutura destruída. */
  /** `lane`: "mid", "top" ou "bot" ("" no nexus). */
  towerDown: { towerId: string; team: Team; tier: string; lane: string };
  /** Herói subiu de nível. */
  levelUp: { heroId: string; level: number };
  /**
   * Runa apareceu na ilha do rio de baixo, um time começou a capturar (uma vez por time a cada runa)
   * ou um time a capturou (team vazio quando apareceu).
   */
  rune: { action: "spawn" | "capturing" | "taken"; kind: string; team: Team | ""; x: number; y: number };
  /** Monstro épico apareceu no covil ou foi derrotado (team = time de quem deu o último golpe). */
  monster: { kind: "spawn" | "slain"; monsterId: string; team: Team | ""; killerId: string };
  /** Virada (WAVE.superForAllMinutes): a partir de agora as ondas dos dois times trazem super minions. */
  lateWaves: Record<string, never>;
  /** O time `team` ficou sem nenhuma torre de pé: o nexus dele está exposto (NEXUS.exposed*). */
  baseExposed: { team: Team };
  /** Só para o jogador parado: o bot assume o herói dele em `seconds` se ele não mandar nenhum comando. */
  afkWarning: { heroId: string; seconds: number };
  /**
   * Um bot assumiu o herói (`active`) porque o jogador caiu, saiu da sala ou ficou parado, ou o
   * jogador voltou e retomou o controle (`active` = false).
   */
  botTakeover: { heroId: string; reason: BotTakeoverReason; active: boolean };
  /**
   * Votação para se render (só para o time que vota): abriu (`start`, `heroId` = quem pediu), alguém
   * votou (`vote`), passou (`passed`, a partida acaba) ou falhou (`failed`: alguém disse não ou o
   * tempo acabou; outra só a partir de `cooldownUntil`). `yesIds` = quem já votou sim; `needed` =
   * quantos precisam (os humanos conectados do time); `endsAt` = MatchState.time em que acaba.
   */
  surrender: {
    action: "start" | "vote" | "passed" | "failed";
    team: Team;
    heroId: string;
    yesIds: string[];
    no: number;
    needed: number;
    endsAt: number;
    cooldownUntil: number;
  };
  /** Arena: o tempo acabou empatado e o próximo abate decide a partida. */
  suddenDeath: Record<string, never>;
  /**
   * Sinal de um aliado (só para o time de quem sinalizou; ver `shared/src/pings.ts`). `kind` é um
   * PingKind; `targetId`, a unidade marcada ("" = só o ponto).
   */
  ping: { kind: string; heroId: string; x: number; y: number; targetId: string };
  /** Resumo da morte: vai só para quem morreu (ver `DeathRecap`). */
  deathRecap: DeathRecap;
  /** Resposta ao `rtt` do cliente, só para ele, com o mesmo `t` (ver RTT). */
  rtt: { t: number };
  /**
   * Fim da partida: duração, motivo, números de cada jogador e itens, para a tela de fim. Vai para
   * todos quando acaba e, de novo, para quem pede (`matchEnd:get`, quem voltou depois do fim).
   */
  matchEnd: MatchSummary;
  /** Chat do lobby: uma mensagem nova (para todos na sala). */
  chat: ChatLine;
  /** Resposta ao `lobby:chatHistory`: as últimas mensagens, da mais velha para a mais nova. */
  chatHistory: { lines: ChatLine[] };
  /** Só para quem o dono tirou da sala, logo antes de desconectar. */
  kicked: Record<string, never>;
}

/**
 * Medida do atraso (ping): o cliente manda `rtt` a cada `intervalMs` com o próprio relógio (`t`) e o
 * último valor medido; o servidor devolve o `t` na hora e guarda o valor em `Hero.ping` (placar).
 * Não conta como comando (não tira ninguém de parado). O nome `ping` já é dos sinais.
 */
export const RTT = {
  intervalMs: 2000,
  /** Acima disso o valor é guardado como o máximo (cabe no uint16 do schema). */
  maxMs: 9999,
};

/** Por que um bot assumiu o herói de um jogador (ver LEAVER no balance.ts). */
export type BotTakeoverReason = "caiu" | "saiu" | "parado";

/** Resumo da morte: quanto dano o herói levou antes de morrer e de onde veio. */
export const DEATH_RECAP = {
  /** Conta o dano recebido nestes últimos segundos antes da morte. */
  windowSeconds: 15,
} as const;

/**
 * De onde veio um golpe de herói: Q/W/R, auto-ataque ou o que não é nenhum dos dois (veneno, a
 * queimadura do Pergaminho, os Espinhos e a Imolação dos itens, a passiva Ricochete do Malabarista).
 * Sem marca = outro (o `dev:damage`).
 */
export type DamageTag = SkillSlot | "auto" | "veneno" | "queimar" | "espinhos" | "imolacao" | "passiva";

/** Uma linha do resumo da morte: o dano somado de uma fonte. */
export interface DeathRecapEntry {
  /** Herói (uma linha por habilidade dele), torre/nexus, minions (por tipo) ou monstro neutro (por tipo). */
  source: "hero" | "tower" | "minion" | "monster" | "other";
  /** Herói: id (sessionId); torre: id; minion e monstro: o tipo (`kind`). */
  id: string;
  /** Herói: o nome do jogador e o herói (o jogador pode ter saído quando o cliente desenha). */
  name?: string;
  heroType?: string;
  /** Golpe de herói: qual habilidade, auto-ataque etc. */
  tag?: DamageTag;
  /** Tipo do dano (o do último golpe dessa linha). */
  type: DamageType;
  /** Dano que entrou (HP e escudo), já com armadura, RM e reduções. */
  amount: number;
  hits: number;
}

export interface DeathRecap {
  victimId: string;
  killerId: string;
  /** Soma de todas as linhas. */
  total: number;
  /** Do maior dano para o menor. */
  entries: DeathRecapEntry[];
}

/** Comandos (intenções) que o cliente pode enviar. O servidor valida tudo. */
export interface Commands {
  move: { x: number; y: number };
  /**
   * Controle pelo teclado (WASD): direção em que o herói anda enquanto as teclas estiverem
   * apertadas. (0, 0) = soltou tudo. Mandado só quando a direção muda.
   */
  moveDir: { x: number; y: number };
  attack: { targetId: string };
  /** Tecla A + clique: anda até o ponto atacando o inimigo mais próximo que encontrar no caminho. */
  attackMove: { x: number; y: number };
  cast: { slot: "Q" | "W" | "R"; x?: number; y?: number; targetId?: string };
  /** Loja (na própria base ou morto). */
  buy: { itemId: string };
  sell: { slot: number };
  stop: Record<string, never>;
  /** Voltar para a base (canaliza RECALL.channelSeconds; qualquer outra ordem cancela). */
  recall: Record<string, never>;
  /** Consumíveis: comprar (na base ou morto) e usar (tecla numérica). */
  buyConsumable: { id: string };
  useConsumable: { id: string };
  /** Lobby: trocar de time, escolher herói e marcar pronto. */
  "lobby:team": { team: Team };
  "lobby:hero": { heroType: string };
  /** Botão "Aleatório": o servidor sorteia um herói entre os que nenhum aliado escolheu. */
  "lobby:randomHero": Record<string, never>;
  "lobby:ready": { ready: boolean };
  /** Onde o jogador pretende jogar: "" = tanto faz, "jungle" = selva ou o id de uma lane do mapa do formato. */
  "lobby:lane": { lane: string };
  /** Só o dono da sala: muda o formato (1 = 1v1 ... 4 = 4v4). */
  "lobby:format": { teamSize: number };
  /** Dificuldade dos bots (só o dono, no lobby). */
  "lobby:bots": { difficulty: string };
  /** Chat do lobby (até LOBBY.chatMaxLength, com limite de frequência). */
  "lobby:chat": { text: string };
  /** Pede as últimas mensagens do chat (quem acabou de entrar no lobby). */
  "lobby:chatHistory": Record<string, never>;
  /** Só o dono, no lobby: tira o jogador `id` da sala. */
  "lobby:kick": { id: string };
  /** Só o dono da sala: muda o modo de jogo (GameMode). */
  "lobby:gameMode": { gameMode: string };
  /** O jogador abriu o painel de relato: o servidor guarda como a partida está agora. */
  "report:mark": Record<string, never>;
  /** Sinal rápido para o time (vale morto também). `targetId` opcional: a unidade marcada. */
  ping: { kind: string; x: number; y: number; targetId?: string };
  /** Render-se: abre a votação do time (yes = true) ou vota nela (ver SURRENDER). */
  surrender: { yes: boolean };
  /** Medida do atraso (ver RTT): `t` = relógio do cliente; `ping` = último atraso medido em ms (0 = nenhum ainda). */
  rtt: { t: number; ping: number };
}

export type CommandName = keyof Commands;

/**
 * Relatos de problemas mandados de dentro do jogo. Vão por HTTP (POST em `REPORT.path` no servidor
 * do jogo), não pelo WebSocket, que só aceita mensagens pequenas e o print não caberia.
 */
export const REPORT = {
  path: "/report",
  maxTextLength: 1000,
  /** Tamanho máximo do print (data URL em JPEG, em caracteres). */
  maxScreenshotChars: 1_500_000,
  /** Tamanho máximo das informações do navegador (JSON, em caracteres). */
  maxClientInfoChars: 20_000,
  /** Intervalo mínimo entre dois relatos do mesmo jogador (s). */
  cooldownSeconds: 10,
  /** Máximo de relatos por jogador numa sala. */
  maxPerPlayer: 30,
} as const;

export const REPORT_CATEGORIES = {
  bug: "Bug",
  balanceamento: "Balanceamento",
  controles: "Controles",
  visual: "Visual ou som",
  outro: "Outro",
} as const;

export type ReportCategory = keyof typeof REPORT_CATEGORIES;

export function isReportCategory(v: unknown): v is ReportCategory {
  return typeof v === "string" && Object.hasOwn(REPORT_CATEGORIES, v);
}

/** Corpo do POST de um relato. */
export interface ReportRequest {
  roomId: string;
  sessionId: string;
  category: ReportCategory;
  text: string;
  /** Print da tela como data URL JPEG (opcional). */
  screenshot?: string;
  /** Navegador, tela, câmera, FPS e erros recentes do console. */
  client: Record<string, unknown>;
}

/** Caracteres do código da sala, sem os que se confundem (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 4;

/** Normaliza o que o jogador digitou como código (minúsculas, espaços). */
export function normalizeRoomCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}
