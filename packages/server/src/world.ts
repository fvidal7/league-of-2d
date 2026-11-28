// Tudo o que a simulação precisa: o estado sincronizado e os dados que ficam só no servidor.
// Os sistemas recebem o World e o tick; a room só liga os sistemas na ordem certa.

import {
  DEFAULT_MAP_ID,
  HERO_RADIUS,
  MAPS,
  WAVE,
  minionRadius,
  monsterRadius,
  towerRadius,
  type BotTakeoverReason,
  type BushMap,
  type CollisionGrid,
  type DamageTag,
  type DamageType,
  type DeathRecapEntry,
  type GameMap,
  type MatchEndReason,
  type Role,
  type ServerEvents,
  type SkillEffect,
  type SkillSlot,
  type Team,
  type Vec2,
} from "@moba/shared";
import type { Decoy, Hero, MatchState, Minion, Monster, Tower, Unit } from "@moba/shared/schema";
import { mapBushes, mapGrid } from "./grid";
import type { Burn } from "./systems/itemPassives";
import type { HeroStatsRuntime } from "./systems/matchStats";

/** Dados de combate de cada herói que o cliente não precisa ver. */
export interface HeroRuntime {
  nextAttackAt: number; // MatchState.time em que pode atacar de novo
  repathAt: number; // MatchState.time em que pode recalcular o caminho até o alvo
  /** Bônus de velocidade de ataque do Passo ágil até este MatchState.time. */
  hasteUntil: number;
  /** Bomba de fumaça: o próximo ataque básico até este MatchState.time causa `empoweredDamage` a mais. */
  empoweredUntil: number;
  empoweredDamage: number;
  /** Troca de pele: camuflado (invisível mesmo de perto) até este MatchState.time. */
  camoUntil: number;
  /** Quando a camuflagem começou: atacar ou usar habilidade depois disso a desfaz. */
  camoFrom: number;
  /** Parado depois do último auto-ataque até este MatchState.time (`HERO_ATTACK.moveLock*`). */
  attackLockUntil: number;
  /** Ataque pedido andando pelo joystick/WASD: vale até este MatchState.time. */
  steerAttackUntil: number;
  /** Abates seguidos (KILL_STREAK.multiKillWindowMs entre um e outro) e quando foi o último. */
  multiKill: number;
  lastKillAt: number;
  // Passivas de item (systems/itemPassives.ts); horários em MatchState.time.
  /** Martelo trovejante: o próximo auto-ataque até aqui causa a Pancada. */
  pancadaUntil: number;
  /** Manto da emboscada: o próximo auto-ataque até aqui causa a Emboscada. */
  ambushUntil: number;
  /** Lâmina crepuscular: auto-ataque neste herói até `comboUntil` causa o Combo. */
  comboTargetId: string;
  comboUntil: number;
  /** Arco das três penas: auto-ataques dados (o Tiro triplo sai a cada N). */
  attackCount: number;
  /** Flauta da harmonia (de um aliado): Inspirado até aqui. */
  inspiredUntil: number;
  /** Relicário do guardião: o Sacrifício fica pronto de novo aqui. */
  relicReadyAt: number;
  /** Último dano causado ou levado (Andarilho das Botas aladas). */
  lastCombatAt: number;
  /** Último ataque ou habilidade (com ou sem acertar; a cura fora de combate da arena espera). */
  lastActionAt: number;
  // Heróis (systems/malabarista.ts e systems/coruja.ts); horários em MatchState.time.
  /** Malabarista: auto-ataques que podiam ricochetear (a passiva sai a cada SKILLS.ricocheteEvery). */
  ricocheteCount: number;
  /** Malabarista: o próximo auto-ataque até aqui tem o alcance a mais da Pirueta. */
  piruetaUntil: number;
  /** Malabarista: Leque de lâminas ligado até aqui. */
  lequeUntil: number;
  /** Coruja: unidade marcada pelo Rasante e até quando. */
  markId: string;
  markUntil: number;
  /** Coruja: voando (Voo) e o último chão livre por onde passou (pouso de reserva). */
  flying: boolean;
  groundX: number;
  groundY: number;
}

export interface MinionRuntime {
  nextAttackAt: number;
  repathAt: number;
  /** Deslocamento lateral em relação ao centro da lane, para a onda não andar em fila única. */
  laneOffset: number;
  /** Próximo ponto da rota da lane (systems/lanes.ts) para onde está andando. Sem ele, 1. */
  waypoint?: number;
  /** O que estava fazendo no tick anterior; ao trocar, o caminho é recalculado na hora. */
  mode: "lane" | "chase";
  /** Onde começou a perseguir o herói atual (limite de perseguição). */
  chaseFrom?: { x: number; y: number };
  /** Herói de quem desistiu e até quando ele é ignorado. */
  ignoreHero?: { id: string; until: number };
  /** Multiplicador de dano de quando nasceu (minions ficam mais fortes com o tempo). Sem ele, 1. */
  power?: number;
}

/** Estado de um bot entre um "pensamento" e outro. */
export interface BotRuntime {
  nextThinkAt: number;
  /** Recuando para a base até recuperar vida. */
  retreating: boolean;
  /** Último destino de movimento pedido (evita recalcular o A* à toa). */
  moveTo?: Vec2;
  /** Rota que desvia de heróis inimigos: recalcula a partir deste MatchState.time (eles andam). */
  repathAt?: number;
  /** Onde viu cada herói inimigo pela última vez (chave = id). Ver botMap.ts. */
  seen?: Map<string, { x: number; y: number; at: number }>;
  /** Fugindo: arbusto (região e ponto) onde vai se esconder para despistar, e até quando espera nele. */
  juke?: { region: number; spot: Vec2; holdUntil?: number };
  /** Já despistou (ou tentou) nesta fuga: segue direto para a base. */
  jukeDone?: boolean;
  /** Lane que o bot acompanha ("mid", "top", "bot"); ver assignBotLanes em heroBot.ts. */
  lane?: string;
  /** Papel no mapa de 2 lanes (top, selva, dano ou suporte no bot); sem papel no mapa de 1 lane. */
  role?: Role;
  /** Na briga do Ciclope até este MatchState.time (vale também saindo do alcance para revezar). */
  epicUntil?: number;
  /** Fechando a partida: espera o aliado para ir junto no nexus até este MatchState.time. */
  closeOutWaitUntil?: number;
  /** O herói é de um jogador e o bot só o assumiu (caiu, saiu ou ficou parado); ver leaver.ts. */
  takeover?: BotTakeoverReason;
  /** Fácil: não pensa nesta habilidade até este MatchState.time (deixou passar; BOT_DIFFICULTY). */
  skillHold?: Partial<Record<SkillSlot, number>>;
  /** Difícil: última posição e velocidade de cada herói inimigo à vista (mira antecipada). */
  motion?: Map<string, { x: number; y: number; at: number; velocity: Vec2 }>;
}

/** Votação aberta para o time se render (surrender.ts). */
export interface SurrenderVote {
  /** MatchState.time em que acaba sem resposta. */
  endsAt: number;
  /** Voto de cada humano que já votou (true = sim). */
  votes: Map<string, boolean>;
}

/** Jogador humano na partida: conexão e comandos, para o bot assumir quem caiu ou ficou parado (leaver.ts). */
export interface HumanRuntime {
  /** Tempo (ms) sem mandar comando, contando só com o herói vivo e conectado. */
  idleMs: number;
  /** Já recebeu o aviso de que vai virar bot (desde o último comando). */
  warned: boolean;
  /** MatchState.time em que a conexão caiu (undefined = conectado). */
  droppedAt?: number;
  /** Quantas vezes a conexão caiu. */
  disconnects: number;
  /** Saiu da sala de vez: o herói fica com o bot até o fim. */
  left: boolean;
  /** MatchState.time em que o bot assumiu (undefined = o jogador está no controle). */
  botSince?: number;
  /** Tempo (ms) com o bot no controle nas vezes anteriores. */
  botMs: number;
  /** O bot já assumiu alguma vez. */
  everBot: boolean;
}

export interface TowerRuntime {
  nextAttackAt: number;
}

/** Último ataque de um herói contra outro herói (usado pelas torres para defender aliados). */
export interface HeroAggression {
  victimId: string;
  at: number;
}

/** Detalhes do golpe que mudam o que acontece além do dano (ver `applyDamage`). */
export interface HitInfo {
  /** Físico (armadura), mágico (RM) ou verdadeiro (passa inteiro). */
  type: DamageType;
  /** Auto-ataque de herói (vale o roubo de vida dos itens). */
  basicAttack?: boolean;
  /** Dano de habilidade (direto; veneno e queimadura não contam). Ativa passivas de item. */
  skill?: boolean;
  /** Acerto crítico (o número aparece maior no cliente). */
  crit?: boolean;
  /** Faca que pulou ou extra do Malabarista: não ricocheteia de novo e não aciona os Espinhos. */
  ricochet?: boolean;
  /**
   * De onde veio, para o resumo da morte (habilidade, veneno, item...). Sem isto, auto-ataque vale
   * como "auto". `skillHit` põe a habilidade sendo resolvida (`World.castSlot`).
   */
  tag?: DamageTag;
}

/**
 * Habilidade que lançou um efeito que age depois (projétil, avanço, queda com atraso, área no chão):
 * marcada em `castSkill` e posta de volta em `World.castSlot` quando ele age (resumo da morte).
 */
interface CastOrigin {
  slot?: SkillSlot;
}

/** Dano que um herói levou (resumo da morte; ver systems/deathRecap.ts). */
export interface DamageTaken {
  at: number; // MatchState.time
  /** Agrupa os golpes da mesma fonte (herói + habilidade, torre, tipo de minion...). */
  key: string;
  entry: Omit<DeathRecapEntry, "amount" | "hits">;
  amount: number;
}

export interface ProjectileRuntime extends CastOrigin {
  damage: number;
  sourceId: string;
  /** Auto-ataque de herói: roubo de vida e crítico chegam junto com o projétil. */
  hit?: HitInfo;
  /** Skillshots que atravessam: quem já foi atingido não leva dano de novo. */
  hitIds?: Set<string>;
  /** Chamado da coroa: último herói inimigo atingido (a Princesa avança até ele no fim). */
  lastHeroId?: string;
  /** Cuspe venenoso: veneno por segundo em quem ele acertar. */
  poisonDps?: number;
  /** Auto-ataque do Malabarista que ricocheteia ao chegar: dano da faca que pula. */
  bounce?: number;
  /** Faca bumerangue: já está voltando; heróis acertados na ida (a volta neles é crítica). */
  boomerang?: { returning: boolean; outHeroIds: Set<string> };
  /** Jato d'água da Guardiã: cura nos heróis aliados que ele atravessa e quem já foi curado. */
  heal?: number;
  healedIds?: Set<string>;
}

/** Habilidade pedida um pouco antes de poder sair (ver systems/castBuffer.ts). */
export interface BufferedCast {
  slot: SkillSlot;
  aim: Vec2;
  /** MatchState.time em que o pedido vence. */
  until: number;
}

/** Deslocamento rápido em andamento (Investida do Cavaleiro, Passo ágil do Arqueiro, Mil cortes do Samurai...). */
export interface Dash extends CastOrigin {
  end: Vec2;
  speed: number;
  /** 0 = não fere ninguém no caminho. */
  damage: number;
  hitIds: Set<string>;
  /** Ao chegar em `end`, volta até aqui (Mil cortes), ferindo de novo quem estiver no caminho. */
  returnTo?: Vec2;
  /**
   * Ao chegar, fere em volta e deixa lento (Salto brutal). Mergulho da Coruja: quem está a até
   * `stunRadius` do centro fica atordoado em vez de lento; `effect` é o efeito mandado ao cair.
   */
  landing?: { radius: number; damage: number; slowSeconds: number; stunRadius?: number; stunSeconds?: number; effect?: SkillEffect };
  /** Rasante da Coruja: para no primeiro inimigo do caminho, fere e marca. */
  strike?: boolean;
  /** Só termina neste MatchState.time, mesmo que chegue antes (Mergulho: o tempo no ar). */
  arriveAt?: number;
  /**
   * Marca da morte: o Ninja fica parado até `arriveAt` e então aparece atrás do herói marcado e
   * fere (`damage` + a fração do HP que falta a ele).
   */
  mark?: { targetId: string; damage: number };
}

/** Veneno ativo numa unidade (chave = id dela). O fim também vai para o estado (`poisonUntil`). */
export interface Poison {
  sourceId: string;
  /** Dano por segundo. */
  dps: number;
  until: number;
  nextTickAt: number;
}

/**
 * Deslocamento em andamento (empurrão ou puxão; ver systems/displacement.ts). Chave = id da unidade.
 * Ao parar (chegou ou bateu), aplica `stunSeconds`/`slowSeconds`; `slam` = Ressaca da Guardiã: bater
 * em parede, água ou torre atordoa.
 */
export interface Displacement {
  end: Vec2;
  speed: number;
  sourceId: string;
  slam: boolean;
  stunSeconds?: number;
  slowSeconds?: number;
}

/** Grilhões do Carcereiro num herói (chave = id do herói). */
export interface Shackles {
  sourceId: string;
  stacks: number;
  /** Os grilhões somem neste MatchState.time (renova a cada novo). */
  until: number;
  /** Depois de prender, não ganha grilhão até aqui. */
  immuneUntil: number;
}

/** Elo de ferro (chave = id do Carcereiro). */
export interface Tether {
  targetId: string;
  until: number;
}

/** Sentença (chave = id do herói sentenciado). */
export interface Sentence {
  sourceId: string;
  team: string;
  until: number;
}

/** Bolha da Guardiã (chave = id do herói aliado que está com ela). */
export interface Bubble {
  sourceId: string;
  team: string;
  until: number;
}

/** De quem a unidade com medo foge (o ponto vale se quem gritou morreu). */
export interface FearSource extends Vec2 {
  sourceId: string;
}

/** Monstro neutro: ritmo de ataque, golpe no chão e quem bateu nele. */
export interface MonsterRuntime {
  nextAttackAt: number;
  /** Próximo golpe no chão do Ciclope (0 = ainda não está em combate). */
  nextSlamAt: number;
  /** Último MatchState.time em que cada herói o feriu (chave = id do herói). */
  hits: Map<string, number>;
  /** Acampamento: quando pode recalcular o caminho atrás do alvo. */
  repathAt: number;
  /** Acampamento: voltando para casa (sem ninguém para brigar). */
  returning: boolean;
}

/** Efeito que acontece depois de um tempo (queda do Meteoro, golpe do Ciclope). */
export interface DelayedBlast extends CastOrigin {
  /** Efeito mandado aos clientes quando acontece (padrão: meteoro). */
  effect?: SkillEffect;
  at: number; // MatchState.time
  sourceId: string;
  team: string;
  x: number;
  y: number;
  radius: number;
  damage: number;
  /** Decreto real: quem estiver a até `stunRadius` do centro fica atordoado; o resto da área, lento. */
  stunRadius?: number;
  stunSeconds?: number;
  slowSeconds?: number;
}

/**
 * Área que fica no chão e age em pulsos: Santuário do Monge (cura aliados e deixa inimigos lentos),
 * Tempestade do Xamã (um raio que fere os inimigos dentro) ou nuvem da casca do Envenenador (envenena).
 */
export interface Zone extends CastOrigin {
  kind: "santuario" | "tempestade" | "nuvem";
  sourceId: string;
  team: string;
  x: number;
  y: number;
  radius: number;
  until: number; // MatchState.time
  nextPulseAt: number;
  pulseMs: number;
  /** Cura em cada pulso nos heróis aliados dentro da área. */
  healPerPulse: number;
  /** Dano em cada pulso nos inimigos dentro da área. */
  damagePerPulse: number;
  /** Nuvem: veneno (por segundo) em quem está dentro a cada pulso. */
  poisonDps?: number;
}

export interface AttackMove extends Vec2 {
  /** Precisa (re)calcular o caminho até o destino: acabou de começar ou largou um alvo. */
  needsPath: boolean;
}

export type GameEvent = { [K in keyof ServerEvents]: { type: K; payload: ServerEvents[K] } }[keyof ServerEvents];

export interface World {
  state: MatchState;
  /** Mapa da partida (o mesmo de `state.mapId`), com o grid e os arbustos dele. */
  map: GameMap;
  grid: CollisionGrid;
  bushes: BushMap;
  /** Sorteio da partida (acerto crítico), número em [0, 1). Os testes trocam por um fixo. */
  random: () => number;
  /** Modo gemas: contador para o id das gemas (`gema_N`). */
  gemSeq: number;
  /** Caminho atual de cada herói ou minion (chave = id da unidade). */
  paths: Map<string, Vec2[]>;
  /** Heróis andando pelo teclado: direção unitária (chave = id do herói). Substitui o caminho. */
  steer: Map<string, Vec2>;
  /** Ataque-movimento em andamento: destino (chave = id do herói). Ver systems/attackMove.ts. */
  attackMoves: Map<string, AttackMove>;
  heroes: Map<string, HeroRuntime>;
  minions: Map<string, MinionRuntime>;
  towers: Map<string, TowerRuntime>;
  monsters: Map<string, MonsterRuntime>;
  /** Heróis controlados pelo servidor (bots que completam os times). Chave = id do herói. */
  bots: Map<string, BotRuntime>;
  /** Jogadores humanos da partida (registrados quando ela começa). Chave = id do herói. */
  humans: Map<string, HumanRuntime>;
  /** Votação para se render aberta em cada time. */
  surrenders: Map<Team, SurrenderVote>;
  /** A partir de quando (MatchState.time) o time pode abrir outra votação. */
  surrenderCooldown: Map<Team, number>;
  /** Chave = id do herói agressor. */
  aggression: Map<string, HeroAggression>;
  /** Até quando (MatchState.time) o herói fica visível mesmo num arbusto, por ter atacado ou usado habilidade. */
  revealedUntil: Map<string, number>;
  projectiles: Map<string, ProjectileRuntime>;
  /** Chave = id do herói que está avançando. */
  dashes: Map<string, Dash>;
  /** Habilidade pedida um pouco antes de poder sair, esperando para sair (chave = id do herói). Ver systems/castBuffer.ts. */
  castBuffer: Map<string, BufferedCast>;
  /** Horários (MatchState.time) dos últimos sinais aceitos de cada herói, para o limite de frequência. */
  pingTimes: Map<string, number[]>;
  delayed: DelayedBlast[];
  zones: Zone[];
  /** Chave = id da unidade envenenada. */
  poisons: Map<string, Poison>;
  /** Queimadura do Pergaminho do feiticeiro (chave = id da unidade). Ver systems/itemPassives.ts. */
  burns: Map<string, Burn>;
  /** Próximo pulso da Imolação do Coração do colosso (MatchState.time). */
  nextImolacaoAt: number;
  /** Chave = id da unidade com medo. */
  fears: Map<string, FearSource>;
  /** Casca da Troca de pele (chave = id da casca): veneno da nuvem que ela solta. */
  decoys: Map<string, { cloudDps: number }>;
  /** Empurrões e puxões em andamento (chave = id da unidade). */
  displacements: Map<string, Displacement>;
  /** Carcereiro: grilhões (chave = herói), elos (chave = Carcereiro) e sentenças (chave = herói). */
  shackles: Map<string, Shackles>;
  tethers: Map<string, Tether>;
  sentences: Map<string, Sentence>;
  /** Guardiã: bolhas ativas (chave = herói aliado). */
  bubbles: Map<string, Bubble>;
  /** Habilidade sendo resolvida agora (Q/W/R); `skillHit` marca o golpe com ela. Ver `withCastSlot`. */
  castSlot?: SkillSlot;
  /** Dano recebido por cada herói nos últimos segundos (chave = id do herói). Ver systems/deathRecap.ts. */
  damageTaken: Map<string, DamageTaken[]>;
  /**
   * Última cura ou escudo que cada herói recebeu de cada aliado (chave = quem recebeu, depois quem
   * deu; valor = MatchState.time). Ver systems/assists.ts.
   */
  recentSupport: Map<string, Map<string, number>>;
  /** Estatísticas de cada herói na partida (chave = id do herói). Ver systems/matchStats.ts. */
  stats: Map<string, HeroStatsRuntime>;
  /** Eventos gerados neste tick, enviados aos clientes no fim dele. */
  events: GameEvent[];
  nextRegenAt: number;
  nextWaveAt: number;
  /** Fração de ouro passivo que ainda não virou moeda inteira. */
  passiveGoldCarry: number;
  /** Quando os bots são divididos entre as lanes de novo (MatchState.time). */
  botLanesAt: number;
  /** O aviso da virada (super minions para os dois times) já saiu. */
  lateWavesAnnounced: boolean;
  /** Por que a partida acabou (vai para o registro da partida); "" enquanto não acabou. */
  endReason: MatchEndReason | "";
  /** Arena: o aviso de morte súbita (tempo acabou empatado) já saiu. */
  suddenDeathAnnounced: boolean;
  idCounter: number;
}

/** `grid` troca o grid do mapa por outro (testes de movimento). */
export function createWorld(state: MatchState, options: { map?: GameMap; grid?: CollisionGrid } = {}): World {
  const map = options.map ?? MAPS[DEFAULT_MAP_ID];
  state.mapId = map.id;
  return {
    state,
    map,
    random: Math.random,
    gemSeq: 0,
    grid: options.grid ?? mapGrid(map),
    bushes: mapBushes(map),
    paths: new Map(),
    steer: new Map(),
    attackMoves: new Map(),
    heroes: new Map(),
    minions: new Map(),
    towers: new Map(),
    monsters: new Map(),
    bots: new Map(),
    humans: new Map(),
    surrenders: new Map(),
    surrenderCooldown: new Map(),
    aggression: new Map(),
    revealedUntil: new Map(),
    projectiles: new Map(),
    dashes: new Map(),
    castBuffer: new Map(),
    pingTimes: new Map(),
    delayed: [],
    zones: [],
    poisons: new Map(),
    burns: new Map(),
    nextImolacaoAt: 0,
    fears: new Map(),
    decoys: new Map(),
    displacements: new Map(),
    shackles: new Map(),
    tethers: new Map(),
    sentences: new Map(),
    bubbles: new Map(),
    damageTaken: new Map(),
    recentSupport: new Map(),
    stats: new Map(),
    events: [],
    nextRegenAt: 0,
    nextWaveAt: WAVE.firstWaveSeconds * 1000,
    passiveGoldCarry: 0,
    lateWavesAnnounced: false,
    suddenDeathAnnounced: false,
    botLanesAt: 0,
    endReason: "",
    idCounter: 0,
  };
}

export function monsterRuntime(world: World, id: string): MonsterRuntime {
  let rt = world.monsters.get(id);
  if (!rt) {
    rt = { nextAttackAt: 0, nextSlamAt: 0, hits: new Map(), repathAt: 0, returning: false };
    world.monsters.set(id, rt);
  }
  return rt;
}

export function nextId(world: World, prefix: string): string {
  world.idCounter += 1;
  return `${prefix}${world.idCounter}`;
}

export function heroRuntime(world: World, id: string): HeroRuntime {
  let rt = world.heroes.get(id);
  if (!rt) {
    rt = {
      nextAttackAt: 0,
      repathAt: 0,
      hasteUntil: 0,
      empoweredUntil: 0,
      empoweredDamage: 0,
      camoUntil: 0,
      camoFrom: 0,
      attackLockUntil: 0,
      steerAttackUntil: 0,
      multiKill: 0,
      lastKillAt: -Infinity,
      pancadaUntil: 0,
      ambushUntil: 0,
      comboTargetId: "",
      comboUntil: 0,
      attackCount: 0,
      inspiredUntil: 0,
      relicReadyAt: 0,
      lastCombatAt: -Infinity,
      lastActionAt: -Infinity,
      ricocheteCount: 0,
      piruetaUntil: 0,
      lequeUntil: 0,
      markId: "",
      markUntil: 0,
      flying: false,
      groundX: 0,
      groundY: 0,
    };
    world.heroes.set(id, rt);
  }
  return rt;
}

/** Qualquer unidade pelo id: herói, minion, torre, monstro ou casca da Troca de pele. */
export function findUnit(state: MatchState, id: string): Unit | undefined {
  if (!id) return undefined;
  return state.players.get(id) ?? state.minions.get(id) ?? state.towers.get(id) ?? state.monsters.get(id) ?? state.decoys.get(id);
}

export function isDecoy(state: MatchState, unit: Unit): unit is Decoy {
  return state.decoys.get(unit.id) === unit;
}

export function isMonster(state: MatchState, unit: Unit): unit is Monster {
  return state.monsters.get(unit.id) === unit;
}

export function isHero(state: MatchState, unit: Unit): unit is Hero {
  return state.players.get(unit.id) === unit;
}

export function isTower(state: MatchState, unit: Unit): unit is Tower {
  return state.towers.get(unit.id) === unit;
}

export function isMinion(state: MatchState, unit: Unit): unit is Minion {
  return state.minions.get(unit.id) === unit;
}

/** Distância até a unidade, medida até a borda quando ela é uma estrutura (torre/nexus). */
export function attackDistance(state: MatchState, from: Vec2, target: Unit): number {
  const d = Math.hypot(target.x - from.x, target.y - from.y);
  const tower = state.towers.get(target.id);
  if (tower === target) return d - towerRadius(tower.tier);
  const monster = state.monsters.get(target.id);
  return monster === target ? d - monsterRadius(monster.kind) : d;
}

/** Inimigos que skills podem atingir (heróis, minions e monstros vivos; estruturas não levam dano de skill; herói no ar não). */
export function skillTargets(state: MatchState, team: string): { unit: Unit; radius: number }[] {
  const out: { unit: Unit; radius: number }[] = [];
  state.players.forEach((h) => {
    // No ar (Mergulho da Coruja) nada acerta.
    if (!h.dead && h.team !== team && state.time >= h.airborneUntil) out.push({ unit: h, radius: HERO_RADIUS });
  });
  state.minions.forEach((m) => {
    if (!m.dead && m.team !== team) out.push({ unit: m, radius: minionRadius(m.kind) });
  });
  state.monsters.forEach((m) => {
    if (!m.dead && m.team !== team) out.push({ unit: m, radius: monsterRadius(m.kind) });
  });
  return out;
}

/** Heróis aliados vivos (inclusive quem usou) com o corpo dentro do círculo. */
export function alliedHeroes(state: MatchState, team: string, at: Vec2, radius: number): Hero[] {
  const out: Hero[] = [];
  state.players.forEach((h) => {
    if (!h.dead && h.team === team && Math.hypot(h.x - at.x, h.y - at.y) <= radius + HERO_RADIUS) out.push(h);
  });
  return out;
}

/**
 * Roda `fn` com `slot` como a habilidade sendo resolvida (`World.castSlot`): os golpes de `skillHit`
 * dentro dela vão para o resumo da morte com essa habilidade.
 */
export function withCastSlot<T>(world: World, slot: SkillSlot | undefined, fn: () => T): T {
  const previous = world.castSlot;
  world.castSlot = slot;
  try {
    return fn();
  } finally {
    world.castSlot = previous;
  }
}
