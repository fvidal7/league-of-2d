// Todos os números de balanceamento do jogo ficam aqui e só aqui.
// Distâncias em pixels, tempos em segundos, velocidades em px/s.

export const TICK_RATE = 20; // simulação e patch do servidor (Hz)
export const TICK_MS = 1000 / TICK_RATE;

export const TILE_SIZE = 32;
export const MAP_WIDTH_TILES = 100;
export const MAP_HEIGHT_TILES = 30;

export const TOWER = {
  hp: 2000,
  damage: 120,
  range: 220,
  attacksPerSecond: 1.0,
} as const;

export const NEXUS = {
  hp: 3000,
} as const;

/** Por quanto tempo (ms) um herói que atacou outro herói continua "marcado" para as torres. */
export const CALL_FOR_HELP_MS = 2000;

export const MINION = {
  melee: { hp: 300, damage: 15, range: 40, attacksPerSecond: 1.0, speed: 90 },
  ranged: { hp: 200, damage: 20, range: 160, attacksPerSecond: 0.8, speed: 90 },
  aggroRadius: 200,
  /** Distância do alvo a partir da qual o minion desiste e volta para a lane. */
  leashRadius: 280,
  /** Quanto o minion anda atrás de um herói, a partir de onde começou a persegui-lo, antes de desistir. */
  heroChaseDistance: 160,
  /** Depois de desistir de um herói, ignora esse herói por este tempo (volta para a lane sem tremer). */
  heroGiveUpMs: 3000,
  /** Recalcula o caminho no máximo a cada X ms (perseguindo / seguindo a lane). */
  chaseRepathMs: 300,
  laneRepathMs: 1000,
  /** Cada minion anda um pouco acima ou abaixo do centro da lane, até esta distância. */
  laneSpread: 36,
} as const;

export const WAVE = {
  firstWaveSeconds: 5,
  intervalSeconds: 30,
  melee: 3,
  ranged: 2,
  /** Distância entre minions da mesma onda na hora do spawn. */
  spacing: 28,
} as const;

/** Colisão suave: fração da sobreposição resolvida por tick. */
export const SEPARATION_STRENGTH = 0.5;

export const GOLD = {
  minionLastHit: 20,
  heroKill: 300,
  towerPerTeamMember: 150,
} as const;

export const XP = {
  perLevel: 100,
  maxLevel: 6,
  minionMelee: 30,
  minionRanged: 25,
  shareRadius: 600,
  heroKillBase: 60,
  heroKillPerVictimLevel: 20,
} as const;

export const LEVEL_SCALING = 0.08; // +8% de HP e dano por nível

/** Multiplicador de HP e dano para um nível (nível 1 = 1.0). */
export function levelMultiplier(level: number): number {
  return 1 + LEVEL_SCALING * (Math.max(1, level) - 1);
}

/** Velocidade dos projéteis de auto-ataque (px/s). */
export const PROJECTILE_SPEED = {
  hero: 700,
  minion: 600,
  tower: 800,
} as const;

/** Alcance mínimo para o ataque virar projétil (abaixo disso o dano é instantâneo, corpo a corpo). */
export const RANGED_THRESHOLD = 100;

/** Com o alvo fora de alcance, o caminho até ele é recalculado no máximo a cada X ms. */
export const CHASE_REPATH_MS = 250;

/** Bot de desenvolvimento (DEV_SOLO): limites das decisões dele. */
export const BOT = {
  /** Repensa o que fazer a cada X ms (não precisa ser a cada tick). */
  thinkMs: 250,
  /** Abaixo desta fração de HP vai para a base; só volta para a lane acima de `resumeHp`. */
  fleeHp: 0.15,
  resumeHp: 0.35,
  /** Abaixo desta fração de HP fica na defensiva: só farma, longe do herói inimigo, e não empurra torre. */
  cautiousHp: 0.45,
  /** Na defensiva, mantém esta folga além do alcance de ataque do herói inimigo. */
  cautiousMargin: 80,
  /** Recua quando esta quantidade de minions inimigos está batendo nele (1 basta se estiver machucado). */
  minionAggroLimit: 2,
  /** Menos minions aliados que isto dentro do alcance da torre inimiga: não fica debaixo dela. */
  minTankers: 2,
  /** Raio em que procura minions inimigos para farmar. */
  farmRadius: 450,
  /** Raio em que topa briga com o herói inimigo. */
  fightRadius: 320,
  /** Com HP abaixo disto só briga se o inimigo estiver pior. */
  fightMinHp: 0.5,
  /** HP do inimigo abaixo do qual o bot vai para cima mesmo machucado. */
  finishHp: 0.3,
  /** Fica esta distância atrás do minion aliado mais à frente. */
  followBehind: 90,
  /** Folga somada ao alcance da torre inimiga para considerar "debaixo da torre". */
  towerDangerMargin: 40,
  /** A Maga usa a Q em minions só com pelo menos esta quantidade na área e esta fração de mana. */
  fireballFarmMinions: 3,
  fireballFarmMana: 0.6,
} as const;

export const RESPAWN = {
  baseSeconds: 5,
  perLevelSeconds: 2,
} as const;

export const REGEN = {
  hpPerSecond: 2,
  manaPerSecond: 4,
} as const;

export type HeroType = "cavaleiro" | "maga" | "arqueiro";

export const HERO_TYPES: readonly HeroType[] = ["cavaleiro", "maga", "arqueiro"];

export function isHeroType(v: unknown): v is HeroType {
  return typeof v === "string" && (HERO_TYPES as readonly string[]).includes(v);
}

export interface HeroStats {
  displayName: string;
  hp: number;
  mana: number;
  damage: number;
  attacksPerSecond: number;
  range: number;
  speed: number;
  q: {
    cooldownSeconds: number;
    manaCost: number;
    damage: number;
  };
}

export const HEROES: Record<HeroType, HeroStats> = {
  cavaleiro: {
    displayName: "Cavaleiro",
    hp: 650,
    mana: 200,
    damage: 45,
    attacksPerSecond: 0.9,
    range: 50,
    speed: 140,
    q: { cooldownSeconds: 8, manaCost: 40, damage: 80 }, // Investida: 150 px
  },
  maga: {
    displayName: "Maga",
    hp: 450,
    mana: 400,
    damage: 35,
    attacksPerSecond: 0.8,
    range: 180,
    speed: 135,
    q: { cooldownSeconds: 6, manaCost: 80, damage: 120 }, // Bola de fogo: raio 60
  },
  arqueiro: {
    displayName: "Arqueiro",
    hp: 480,
    mana: 300,
    damage: 40,
    attacksPerSecond: 1.0,
    range: 200,
    speed: 145,
    q: { cooldownSeconds: 7, manaCost: 60, damage: 90 }, // Flecha perfurante: 300 px
  },
};

export const SKILLS = {
  /** Cavaleiro: avança na direção do cursor, para ao bater em obstáculo. */
  investidaDistance: 150,
  investidaSpeed: 900,
  /** Folga somada aos raios para contar quem foi atropelado. */
  investidaHitPadding: 6,
  /** Maga: projétil até o ponto (no máximo castRange) e explode em área. */
  fireballRadius: 60,
  fireballCastRange: 600,
  fireballSpeed: 650,
  /** Arqueiro: linha reta que atravessa todos no caminho. */
  arrowLength: 300,
  arrowSpeed: 1000,
  arrowWidth: 16,
} as const;
