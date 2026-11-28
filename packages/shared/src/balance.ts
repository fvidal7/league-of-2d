// Todos os números de balanceamento do jogo ficam aqui e só aqui.
// Distâncias em pixels, tempos em segundos, velocidades em px/s.

export const TICK_RATE = 20; // simulação e patch do servidor (Hz)
export const TICK_MS = 1000 / TICK_RATE;

export const TILE_SIZE = 32;
export const MAP_WIDTH_TILES = 100;
export const MAP_HEIGHT_TILES = 30;

export const TOWER = {
  hp: 1600,
  damage: 120,
  range: 220,
  attacksPerSecond: 1.0,
} as const;

/** O nexus atira com as mesmas regras de alvo das torres, mas bate mais forte. */
export const NEXUS = {
  hp: 2000,
  damage: 180,
  /** Um pouco maior que o da torre porque o corpo do nexus é maior. */
  range: 230,
  attacksPerSecond: 1.0,
  /**
   * Base exposta: o time sem nenhuma torre de pé (só o nexus) tem o nexus causando esta fração do
   * dano, e os minions inimigos causam este múltiplo do dano deles no nexus. Destrava o fim de jogo.
   */
  exposedDamageMultiplier: 0.5,
  exposedMinionDamageMultiplier: 2,
} as const;

/** Por quanto tempo (ms) um herói que atacou outro herói continua "marcado" para as torres. */
export const CALL_FOR_HELP_MS = 2000;

export const MINION = {
  melee: { hp: 300, damage: 15, range: 40, attacksPerSecond: 1.0, speed: 90 },
  ranged: { hp: 200, damage: 20, range: 160, attacksPerSecond: 0.8, speed: 90 },
  /** Super minion: vem na frente da onda do time que derrubou a torre interna inimiga. */
  super: { hp: 900, damage: 45, range: 45, attacksPerSecond: 0.9, speed: 90 },
  aggroRadius: 200,
  /** Distância do alvo a partir da qual o minion desiste e volta para a lane. */
  leashRadius: 280,
  /** Quanto o minion anda atrás de um herói, a partir de onde começou a persegui-lo, antes de desistir. */
  heroChaseDistance: 160,
  /** Depois de desistir de um herói, ignora esse herói por este tempo (volta para a lane sem tremer). */
  heroGiveUpMs: 3000,
  /**
   * Herói a mais que isto (px) do centro da lane não é alvo de minion: sem isso, dava para puxar a
   * onda para dentro da selva aos poucos (a distância de perseguição conta de onde ela começou).
   */
  heroLaneLeash: 200,
  /** Recalcula o caminho no máximo a cada X ms (perseguindo / seguindo a lane). */
  chaseRepathMs: 300,
  laneRepathMs: 1000,
  /** Chegou a esta distância (px) de um ponto da lane: passa a andar para o próximo. */
  waypointReach: 48,
  /** Cada minion anda um pouco acima ou abaixo do centro da lane, até esta distância. */
  laneSpread: 36,
} as const;

export const WAVE = {
  firstWaveSeconds: 5,
  intervalSeconds: 30,
  melee: 3,
  ranged: 2,
  /** Super minions por onda, para o time que já derrubou a torre interna (a segunda) do inimigo. */
  super: 1,
  /** Distância entre minions da mesma onda na hora do spawn. */
  spacing: 28,
  /**
   * Minions mais fortes com o tempo, para a lane não ficar parada: cada minuto de partida dá
   * +`powerPerMinute` de HP e dano aos minions que nascem, até +`maxPower`.
   */
  powerPerMinute: 0.04,
  maxPower: 0.6,
  /** Virada: a partir deste minuto as ondas dos dois times trazem super minions, com ou sem torre interna. */
  superForAllMinutes: 8,
} as const;

/** Multiplicador de HP e dano de um minion que nasce neste momento da partida. */
export function minionPower(matchTimeMs: number): number {
  return 1 + Math.min(WAVE.maxPower, WAVE.powerPerMinute * Math.max(0, matchTimeMs) / 60_000);
}

/** Colisão suave: fração da sobreposição resolvida por tick. */
export const SEPARATION_STRENGTH = 0.5;

export const GOLD = {
  /** Ouro de cada herói ao começar a partida (dá para um item inicial e uma poção). */
  start: 500,
  minionLastHit: 20,
  superMinionLastHit: 50,
  heroKill: 300,
  towerPerTeamMember: 150,
  /**
   * Minion inimigo morreu perto (até XP.shareRadius) sem o último golpe ser seu: ganha esta fração
   * do ouro dele. Vale também quando ele morre para minion ou torre.
   */
  minionShare: 0.2,
  /** Ouro que cada herói vivo ou morto ganha por segundo de partida (a fração acumula). */
  passivePerSecond: 1.5,
} as const;

/**
 * Sequência de abates (Hero.streak = abates desde a última morte) e abates seguidos.
 * Quem abate um herói em sequência ganha, além de `GOLD.heroKill`, `bountyPerKill` por abate da
 * sequência dele além do primeiro, até `bountyMax` (ajuda quem está perdendo a voltar). Abates do
 * mesmo herói com até `multiKillWindowMs` entre um e outro viram abate duplo, triplo...
 */
export const KILL_STREAK = {
  bountyPerKill: 100,
  bountyMax: 500,
  multiKillWindowMs: 10_000,
} as const;

/**
 * Assistências (`server/src/systems/assists.ts`). Quando um herói morre, ganha assistência cada
 * herói do time de quem abateu (menos ele) que causou dano na vítima ou curou ou deu escudo em quem
 * abateu nos últimos `windowSeconds`. Os assistentes dividem `goldPool` e cada um, vivo e a até
 * `XP.shareRadius` da vítima, ganha `xpFraction` do XP do abate. Abate de torre, minion ou monstro
 * vai para o último herói inimigo que bateu na vítima nesse tempo (abate roubado).
 * `windowSeconds` não pode passar de `DEATH_RECAP.windowSeconds` (o registro de dano é o mesmo).
 */
export const ASSIST = {
  windowSeconds: 10,
  goldPool: 150,
  xpFraction: 0.5,
} as const;

/** Ouro a mais por abater um herói com essa sequência (0 até 1 abate). */
export function killBounty(streak: number): number {
  return Math.min(KILL_STREAK.bountyMax, KILL_STREAK.bountyPerKill * Math.max(0, streak - 1));
}

export const XP = {
  /** XP para ir do nível 1 ao 2; cada nível seguinte pede `perLevelIncrease` a mais. */
  firstLevel: 100,
  perLevelIncrease: 45,
  maxLevel: 8,
  minionMelee: 30,
  minionRanged: 25,
  minionSuper: 60,
  shareRadius: 600,
  heroKillBase: 60,
  heroKillPerVictimLevel: 20,
} as const;

/** XP que falta acumular no nível `level` para subir ao próximo. */
export function xpToNextLevel(level: number): number {
  return XP.firstLevel + XP.perLevelIncrease * (Math.max(1, level) - 1);
}

export const LEVEL_SCALING = 0.08; // +8% de HP, mana e dano por nível

/** Multiplicador de HP, mana e dano para um nível (nível 1 = 1.0). */
export function levelMultiplier(level: number): number {
  return 1 + LEVEL_SCALING * (Math.max(1, level) - 1);
}

/** Habilidades: Q desde o começo, W e R liberadas por nível. */
export type SkillSlot = "Q" | "W" | "R";
export const SKILL_SLOTS: readonly SkillSlot[] = ["Q", "W", "R"];
export const SKILL_UNLOCK_LEVEL: Record<SkillSlot, number> = { Q: 1, W: 3, R: 5 };

/** Efeitos de status. */
export const STATUS = {
  /** Fração da velocidade de movimento perdida com lentidão. */
  slowFraction: 0.4,
} as const;

/** Loja: só dá para comprar dentro da própria base ou morto. */
export const SHOP = {
  slots: 4,
  /** Fração do preço devolvida ao vender. */
  sellRefund: 0.5,
  /** Compra rápida: sem ouro para o próximo item, oferece poção até ter esta quantidade. */
  quickBuyPotions: 2,
  /** Redução de recarga máxima somando todos os itens. */
  maxCooldownReduction: 0.4,
  /** Redução máxima do dano recebido somando todos os itens. */
  maxDamageReduction: 0.4,
  /** Redução máxima da duração de controle (atordoar, prender, medo, lentidão) somando todos os itens. */
  maxTenacity: 0.5,
  /** Chance de acerto crítico máxima somando todos os itens. */
  maxCritChance: 1,
} as const;

/** Acerto crítico do auto-ataque: o golpe causa o dano vezes `baseMultiplier` (+ `critDamage` dos itens). */
export const CRIT = {
  baseMultiplier: 1.5,
} as const;

/**
 * Armadura (contra dano físico) e resistência mágica (contra mágico): o herói leva
 * `formula / (formula + resistência)` do dano (com 100, leva metade). A penetração do herói atacante
 * tira um valor fixo da armadura (`armorPen`) ou uma fração da RM (`magicPen`), sem passar de zero.
 * Só heróis têm armadura e RM; minions, torres e monstros levam o dano inteiro.
 */
export const RESIST = {
  formula: 100,
} as const;

/**
 * Tipo de cada golpe: físico (auto-ataques, torres, minions, monstros e habilidades físicas), mágico
 * (habilidades mágicas e veneno) ou verdadeiro (ignora armadura e RM).
 */
export type DamageType = "fisico" | "magico" | "verdadeiro";

/**
 * Como as habilidades crescem com os itens (além do nível). As mágicas (`skillType: "magico"`) ganham
 * `perAbilityPower` por ponto de poder de habilidade; as físicas, `perBonusDamage` por ponto de dano
 * dos itens. Vale para dano, cura e escudo das habilidades.
 */
export const SKILL_SCALING = {
  perAbilityPower: 0.01,
  perBonusDamage: 0.008,
} as const;

/**
 * Bônus que um item pode dar. Frações em `attackSpeed`, `cooldown`, `lifesteal`, `omnivamp`,
 * `critChance`, `critDamage` e `healShieldPower`; o resto em valor absoluto.
 */
export interface ItemBonus {
  damage?: number;
  hp?: number;
  mana?: number;
  /** Velocidade de movimento (px/s). */
  speed?: number;
  /** +X da velocidade de ataque (0.2 = +20%). */
  attackSpeed?: number;
  hpRegen?: number;
  manaRegen?: number;
  /** Redução da recarga das habilidades (0.15 = -15%). */
  cooldown?: number;
  /** Herói leva menos dano de tudo (0.1 = -10%). Soma limitada a SHOP.maxDamageReduction. */
  damageReduction?: number;
  /** Atordoar, prender, medo e lentidão duram menos nele (0.3 = -30%). Soma limitada a SHOP.maxTenacity. */
  tenacity?: number;
  /** Roubo de vida: cura esta fração do dano dos auto-ataques (0.1 = 10%). Estrutura não conta. */
  lifesteal?: number;
  /** Vampirismo: cura esta fração de todo dano causado, auto-ataque e habilidades. Estrutura não conta. */
  omnivamp?: number;
  /** Chance de acerto crítico do auto-ataque (0.2 = 20%). Soma limitada a SHOP.maxCritChance. */
  critChance?: number;
  /** Dano crítico a mais, somado a CRIT.baseMultiplier (0.25 = o crítico causa +25% do dano). */
  critDamage?: number;
  /** Poder de habilidade: as habilidades mágicas ganham SKILL_SCALING.perAbilityPower por ponto. */
  abilityPower?: number;
  /** Força de cura e escudo: curas e escudos das habilidades do herói ficam esta fração maiores. */
  healShieldPower?: number;
  /** Armadura: reduz o dano físico recebido (ver RESIST). */
  armor?: number;
  /** Resistência mágica: reduz o dano mágico recebido (ver RESIST). */
  magicResist?: number;
  /** Penetração de armadura: ignora este tanto da armadura do herói atingido (valor fixo). */
  armorPen?: number;
  /** Penetração mágica: ignora esta fração da RM do herói atingido (0.1 = 10%). */
  magicPen?: number;
}

export interface ItemDef {
  name: string;
  cost: number;
  bonus: ItemBonus;
  /** Só um por herói. */
  unique?: boolean;
  /**
   * Grupo de itens dos quais o herói só pode ter um (as Botas e as melhorias delas). Melhorar o item
   * do grupo que já tem continua valendo.
   */
  group?: "botas";
  /**
   * Melhoria: quem tem este item pode trocá-lo por esta, pagando só a diferença, no mesmo espaço
   * (não precisa de espaço livre).
   */
  upgradeFrom?: ItemId;
  /** Passiva da melhoria (a regra fica no servidor, em systems/itemPassives.ts; os números, em ITEM_PASSIVE). */
  passive?: { name: string; text: string };
}

/** Números das passivas das melhorias (ver `passive` em ITEMS e server/src/systems/itemPassives.ts). */
export const ITEM_PASSIVE = {
  /** Machado do carrasco: o auto-ataque em herói causa esta fração do HP atual dele a mais. */
  retalharHpFraction: 0.04,
  /** Presa do sanguinário: abaixo desta fração do HP, o vampirismo dos itens dobra. */
  frenesiHp: 0.4,
  /** Martelo trovejante: depois de usar habilidade, o próximo auto-ataque (até `pancadaWindowMs`) causa esta fração do dano base a mais. */
  pancadaBaseFraction: 1,
  pancadaWindowMs: 4000,
  /** Ceifadora: dar o último golpe num herói zera a recarga da Q e dá o bônus de velocidade do Grito por estes segundos. */
  colheitaHasteSeconds: 2,
  /** Manto da emboscada: até `emboscadaWindowMs` depois de estar num arbusto, o primeiro auto-ataque causa isto a mais. */
  emboscadaDamage: 60,
  emboscadaWindowMs: 3000,
  /** Lâmina crepuscular: acertar herói com habilidade e depois com auto-ataque em até `comboWindowMs` causa isto a mais. */
  comboDamage: 60,
  comboWindowMs: 2000,
  /** Arco das três penas: a cada `tiroTriploEvery` auto-ataques, um causa esta fração a mais. */
  tiroTriploEvery: 3,
  tiroTriploBonus: 0.5,
  /** Presa da sanguessuga: com o HP cheio, o roubo de vida vira escudo (até `saciarShieldMax`, por `saciarShieldSeconds`). */
  saciarShieldMax: 100,
  saciarShieldSeconds: 3,
  /** Grimório do grão-mago: o poder de habilidade total fica esta fração maior. */
  amplificarFraction: 0.25,
  /** Cajado de cristal: ganha em poder de habilidade esta fração da mana máxima. */
  fonteArcanaManaFraction: 0.02,
  /** Pergaminho do feiticeiro: dano de habilidade queima o alvo (esta fração do HP máximo dele, ao longo de `queimarSeconds`). */
  queimarMaxHpFraction: 0.03,
  queimarSeconds: 3,
  queimarTickMs: 500,
  /** Carapaça de ouriço: quem acerta auto-ataque nele leva isto (+ fração da armadura dele) de dano mágico e cura reduzida. */
  espinhosDamage: 15,
  espinhosArmorFraction: 0.25,
  espinhosWoundSeconds: 2,
  /** Escudo do bastião: heróis inimigos a até `auraGelidaRadius` px atacam esta fração mais devagar. */
  auraGelidaRadius: 150,
  auraGelidaAttackSpeed: 0.15,
  /** Coração do colosso: inimigos (heróis e minions) a até `imolacaoRadius` px levam isto + fração do HP máximo dele por segundo. */
  imolacaoRadius: 120,
  imolacaoDamage: 15,
  imolacaoMaxHpFraction: 0.01,
  imolacaoPulseMs: 1000,
  /** Relicário do guardião: herói aliado a até `sacrificioRadius` px que cai abaixo de `sacrificioHp` ganha escudo (1 vez a cada `sacrificioCooldownSeconds`). */
  sacrificioRadius: 400,
  sacrificioHp: 0.25,
  sacrificioShield: 150,
  sacrificioShieldMaxHp: 0.1,
  sacrificioShieldSeconds: 3,
  sacrificioCooldownSeconds: 60,
  /** Flauta da harmonia: aliado curado ou com escudo das habilidades dele ganha vel. de ataque e dano por `inspirarSeconds`. */
  inspirarSeconds: 4,
  inspirarAttackSpeed: 0.2,
  inspirarDamage: 15,
  /** Estandarte da vanguarda: heróis aliados a até `vanguardaRadius` px (ele incluso) ganham armadura e RM (não soma entre estandartes). */
  vanguardaRadius: 400,
  vanguardaResist: 10,
  /** Botas aladas: `andarilhoIdleSeconds` sem causar nem levar dano, anda esta fração mais rápido. */
  andarilhoIdleSeconds: 5,
  andarilhoSpeed: 0.15,
} as const;

const P = ITEM_PASSIVE;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export type ItemId =
  // Lutador
  | "machado"
  | "carrasco"
  | "laminaSanguinaria"
  | "presaSanguinario"
  | "martelo"
  | "trovejante"
  // Assassino
  | "adaga"
  | "ceifadora"
  | "capuz"
  | "emboscada"
  | "laminaCurva"
  | "crepuscular"
  // Atirador
  | "arcoCurto"
  | "tresPenas"
  | "aljava"
  | "olhoFalcao"
  | "presaMorcego"
  | "sanguessuga"
  // Mago
  | "tomo"
  | "grimorio"
  | "cristal"
  | "cajado"
  | "varinha"
  | "pergaminho"
  // Tanque
  | "colete"
  | "ourico"
  | "manto"
  | "bastiao"
  | "gema"
  | "colosso"
  // Suporte
  | "pingente"
  | "relicario"
  | "calice"
  | "flauta"
  | "estandarte"
  | "vanguarda"
  // Botas
  | "botas"
  | "botasGuerreiro"
  | "botasFirmeza"
  | "botasSombrias"
  | "botasCacador"
  | "botasSabio"
  | "botasAladas";

/**
 * Itens da loja, na ordem em que aparecem. Por classe, 3 itens iniciais (400–450, para comprar com o
 * ouro do começo) e a melhoria de cada um (o preço é o total; com o inicial, paga a diferença). As
 * melhorias são únicas. As Botas têm uma melhoria por classe, e o herói só pode ter um par.
 */
export const ITEMS: Record<ItemId, ItemDef> = {
  // Lutador: dano com vida, vampirismo ou recarga.
  machado: { name: "Machado de guerra", cost: 450, bonus: { damage: 12, hp: 80 } },
  carrasco: { name: "Machado do carrasco", cost: 1500, bonus: { damage: 30, hp: 250 }, unique: true, upgradeFrom: "machado", passive: { name: "Retalhar", text: `o auto-ataque em herói causa +${pct(P.retalharHpFraction)} do HP atual dele` } },
  laminaSanguinaria: { name: "Lâmina sanguinária", cost: 450, bonus: { damage: 10, omnivamp: 0.08 } },
  presaSanguinario: { name: "Presa do sanguinário", cost: 1500, bonus: { damage: 25, omnivamp: 0.15 }, unique: true, upgradeFrom: "laminaSanguinaria", passive: { name: "Frenesi", text: `abaixo de ${pct(P.frenesiHp)} do HP, o vampirismo dobra` } },
  martelo: { name: "Martelo de ferro", cost: 450, bonus: { damage: 8, hp: 60, cooldown: 0.1 } },
  trovejante: { name: "Martelo trovejante", cost: 1500, bonus: { damage: 22, hp: 200, cooldown: 0.2 }, unique: true, upgradeFrom: "martelo", passive: { name: "Pancada", text: `depois de usar habilidade, o próximo auto-ataque (em até ${P.pancadaWindowMs / 1000} s) causa +${pct(P.pancadaBaseFraction)} do dano base` } },

  // Assassino: dano com penetração de armadura, velocidade ou recarga.
  adaga: { name: "Adaga serrilhada", cost: 450, bonus: { damage: 12, armorPen: 6 } },
  ceifadora: { name: "Ceifadora", cost: 1500, bonus: { damage: 28, armorPen: 15 }, unique: true, upgradeFrom: "adaga", passive: { name: "Colheita", text: `dar o último golpe num herói zera a recarga da Q e dá velocidade por ${P.colheitaHasteSeconds} s` } },
  capuz: { name: "Capuz das sombras", cost: 450, bonus: { damage: 8, speed: 15 } },
  emboscada: { name: "Manto da emboscada", cost: 1400, bonus: { damage: 20, speed: 25 }, unique: true, upgradeFrom: "capuz", passive: { name: "Emboscada", text: `até ${P.emboscadaWindowMs / 1000} s depois de sair de um arbusto, o primeiro auto-ataque causa +${P.emboscadaDamage}` } },
  laminaCurva: { name: "Lâmina curva", cost: 450, bonus: { damage: 8, armorPen: 4, cooldown: 0.1 } },
  crepuscular: { name: "Lâmina crepuscular", cost: 1500, bonus: { damage: 22, armorPen: 8, cooldown: 0.2 }, unique: true, upgradeFrom: "laminaCurva", passive: { name: "Combo", text: `acertar um herói com habilidade e depois com auto-ataque em até ${P.comboWindowMs / 1000} s causa +${P.comboDamage}` } },

  // Atirador: velocidade de ataque, crítico e roubo de vida.
  arcoCurto: { name: "Arco curto", cost: 450, bonus: { attackSpeed: 0.15, critChance: 0.1 } },
  tresPenas: { name: "Arco das três penas", cost: 1600, bonus: { attackSpeed: 0.35, critChance: 0.2 }, unique: true, upgradeFrom: "arcoCurto", passive: { name: "Tiro triplo", text: `a cada ${P.tiroTriploEvery} auto-ataques, um causa +${pct(P.tiroTriploBonus)} de dano` } },
  aljava: { name: "Aljava ferina", cost: 450, bonus: { damage: 10, critChance: 0.1 } },
  olhoFalcao: { name: "Olho do falcão", cost: 1700, bonus: { damage: 30, critChance: 0.25, critDamage: 0.4 }, unique: true, upgradeFrom: "aljava" },
  presaMorcego: { name: "Presa de morcego", cost: 450, bonus: { damage: 8, lifesteal: 0.08 } },
  sanguessuga: { name: "Presa da sanguessuga", cost: 1500, bonus: { damage: 22, lifesteal: 0.15, attackSpeed: 0.1 }, unique: true, upgradeFrom: "presaMorcego", passive: { name: "Saciar", text: `com o HP cheio, o roubo de vida vira escudo (até ${P.saciarShieldMax})` } },

  // Mago: poder de habilidade com mana, recarga ou penetração mágica.
  tomo: { name: "Tomo antigo", cost: 450, bonus: { abilityPower: 25 } },
  grimorio: { name: "Grimório do grão-mago", cost: 1700, bonus: { abilityPower: 60 }, unique: true, upgradeFrom: "tomo", passive: { name: "Amplificar", text: `+${pct(P.amplificarFraction)} no poder de habilidade total` } },
  cristal: { name: "Cristal de mana", cost: 400, bonus: { mana: 150, manaRegen: 2, abilityPower: 10 } },
  cajado: { name: "Cajado de cristal", cost: 1500, bonus: { mana: 350, manaRegen: 4, abilityPower: 35 }, unique: true, upgradeFrom: "cristal", passive: { name: "Fonte arcana", text: `ganha ${pct(P.fonteArcanaManaFraction)} da mana máxima como poder de habilidade` } },
  varinha: { name: "Varinha de brasa", cost: 450, bonus: { abilityPower: 20, cooldown: 0.05 } },
  pergaminho: { name: "Pergaminho do feiticeiro", cost: 1500, bonus: { abilityPower: 45, cooldown: 0.1, magicPen: 0.1 }, unique: true, upgradeFrom: "varinha", passive: { name: "Queimar", text: `dano de habilidade queima ${pct(P.queimarMaxHpFraction)} do HP máximo do alvo em ${P.queimarSeconds} s` } },

  // Tanque: vida, armadura, resistência mágica e tenacidade.
  colete: { name: "Colete de couro", cost: 450, bonus: { hp: 100, armor: 15 } },
  ourico: { name: "Carapaça de ouriço", cost: 1500, bonus: { hp: 250, armor: 45 }, unique: true, upgradeFrom: "colete", passive: { name: "Espinhos", text: `quem acerta auto-ataque nele leva ${P.espinhosDamage} + ${pct(P.espinhosArmorFraction)} da armadura dele de dano mágico e fica com cura reduzida por ${P.espinhosWoundSeconds} s` } },
  manto: { name: "Manto da névoa", cost: 450, bonus: { hp: 100, magicResist: 15 } },
  bastiao: { name: "Escudo do bastião", cost: 1500, bonus: { hp: 300, magicResist: 40 }, unique: true, upgradeFrom: "manto", passive: { name: "Aura gélida", text: `heróis inimigos a até ${P.auraGelidaRadius} px atacam ${pct(P.auraGelidaAttackSpeed)} mais devagar` } },
  gema: { name: "Gema vital", cost: 400, bonus: { hp: 200 } },
  colosso: { name: "Coração do colosso", cost: 1700, bonus: { hp: 550, hpRegen: 3, tenacity: 0.2 }, unique: true, upgradeFrom: "gema", passive: { name: "Imolação", text: `inimigos a até ${P.imolacaoRadius} px levam ${P.imolacaoDamage} + ${pct(P.imolacaoMaxHpFraction)} do HP máximo dele por segundo` } },

  // Suporte: mana, recarga, força de cura e escudo.
  pingente: { name: "Pingente do peregrino", cost: 400, bonus: { manaRegen: 3, cooldown: 0.1 } },
  relicario: { name: "Relicário do guardião", cost: 1400, bonus: { hp: 250, manaRegen: 5, cooldown: 0.2 }, unique: true, upgradeFrom: "pingente", passive: { name: "Sacrifício", text: `herói aliado a até ${P.sacrificioRadius} px que cai abaixo de ${pct(P.sacrificioHp)} do HP ganha escudo de ${P.sacrificioShield} + ${pct(P.sacrificioShieldMaxHp)} do HP máximo dele (1 vez a cada ${P.sacrificioCooldownSeconds} s)` } },
  calice: { name: "Cálice da aurora", cost: 450, bonus: { abilityPower: 15, healShieldPower: 0.1 } },
  flauta: { name: "Flauta da harmonia", cost: 1500, bonus: { abilityPower: 35, healShieldPower: 0.2 }, unique: true, upgradeFrom: "calice", passive: { name: "Inspirar", text: `aliado curado ou com escudo das suas habilidades ganha +${pct(P.inspirarAttackSpeed)} de vel. de ataque e +${P.inspirarDamage} de dano por ${P.inspirarSeconds} s` } },
  estandarte: { name: "Estandarte de pano", cost: 450, bonus: { hp: 150, cooldown: 0.05 } },
  vanguarda: { name: "Estandarte da vanguarda", cost: 1400, bonus: { hp: 300, cooldown: 0.1 }, unique: true, upgradeFrom: "estandarte", passive: { name: "Aura", text: `heróis aliados a até ${P.vanguardaRadius} px (você incluso) ganham +${P.vanguardaResist} de armadura e de RM` } },

  // Botas: um par por herói; a melhoria troca as botas no mesmo espaço.
  botas: { name: "Botas", cost: 300, bonus: { speed: 25 }, group: "botas" },
  botasGuerreiro: { name: "Grevas do guerreiro", cost: 900, bonus: { speed: 35, damage: 12, omnivamp: 0.05 }, group: "botas", upgradeFrom: "botas" },
  botasFirmeza: { name: "Botas da firmeza", cost: 900, bonus: { speed: 35, magicResist: 15, tenacity: 0.25 }, group: "botas", upgradeFrom: "botas" },
  botasSombrias: { name: "Sapatilhas sombrias", cost: 900, bonus: { speed: 35, armorPen: 10 }, group: "botas", upgradeFrom: "botas" },
  botasCacador: { name: "Botas do caçador", cost: 900, bonus: { speed: 35, attackSpeed: 0.2 }, group: "botas", upgradeFrom: "botas" },
  botasSabio: { name: "Sandálias do sábio", cost: 900, bonus: { speed: 35, cooldown: 0.15 }, group: "botas", upgradeFrom: "botas" },
  botasAladas: { name: "Botas aladas", cost: 900, bonus: { speed: 45 }, group: "botas", upgradeFrom: "botas", passive: { name: "Andarilho", text: `${P.andarilhoIdleSeconds} s sem causar nem levar dano, +${pct(P.andarilhoSpeed)} de velocidade` } },
};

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

/**
 * Auto-ataque dos heróis.
 * - Depois de cada golpe o herói fica parado uma fração do intervalo entre ataques (no máximo
 *   `moveLockMaxMs`): é o "custo" de andar entre um ataque e outro (kite) e combina com a pose de ataque.
 * - Andando pelo joystick ou WASD, pedir ataque não para o herói: ele bate quando o alvo estiver no
 *   alcance e o ataque pronto, sem perseguir. O pedido vale até o próximo ataque ficar pronto mais
 *   `steerAttackGraceMs`; soltar a direção vira um ataque normal (persegue).
 */
export const HERO_ATTACK = {
  moveLockFraction: 0.2,
  moveLockMaxMs: 200,
  steerAttackGraceMs: 1000,
} as const;

/**
 * Habilidade pedida um pouco antes de poder sair (recarga acabando, fim de atordoar, medo ou
 * prisão, no meio de um avanço): o servidor guarda o pedido por até `castMs` e lança assim que der,
 * em vez de descartar o toque. Ver `isCastBufferable` em `shared/src/skills.ts`.
 */
export const INPUT_BUFFER = {
  castMs: 200,
} as const;

/**
 * Ataque-movimento (tecla A + clique, no esquema de mouse): anda até o ponto e ataca o inimigo
 * mais próximo (herói, minion ou estrutura; monstros neutros não) que chegar a até o maior entre
 * o alcance do herói e `acquireRadius`.
 */
export const ATTACK_MOVE = {
  acquireRadius: 250,
} as const;

/**
 * Dificuldade dos bots (`MatchState.botDifficulty`, escolhida pelo dono no lobby; vale para os
 * bots dos dois times). `thinkMs`: repensa a cada X ms. `leadAim`: mira os skillshots e as quedas
 * com atraso onde o alvo vai estar (`leadTarget`). `skillChance`: chance de usar uma habilidade
 * pronta quando decide usá-la; recusando, espera `skillHoldMs` para pensar de novo nela.
 * `fightMinHp`: topa briga a partir desta fração de HP. `towerDive`: persegue sob a torre inimiga
 * quando mata o alvo antes de levar `towerDiveShots` tiros dela.
 */
export const BOT_DIFFICULTY = {
  facil: { thinkMs: 500, leadAim: false, skillChance: 0.6, skillHoldMs: 1500, fightMinHp: 0.65, towerDive: false },
  normal: { thinkMs: 250, leadAim: false, skillChance: 1, skillHoldMs: 0, fightMinHp: 0.5, towerDive: false },
  dificil: { thinkMs: 200, leadAim: true, skillChance: 1, skillHoldMs: 0, fightMinHp: 0.4, towerDive: true },
} as const;
export type BotDifficulty = keyof typeof BOT_DIFFICULTY;
export const BOT_DIFFICULTIES = Object.keys(BOT_DIFFICULTY) as BotDifficulty[];
export const BOT_DIFFICULTY_LABEL: Record<BotDifficulty, string> = { facil: "Fácil", normal: "Normal", dificil: "Difícil" };
/** Tiros da torre que o bot difícil aceita levar para matar alguém debaixo dela. */
export const BOT_TOWER_DIVE_SHOTS = 2;

export function isBotDifficulty(v: unknown): v is BotDifficulty {
  return typeof v === "string" && v in BOT_DIFFICULTY;
}

/** Bots: limites das decisões deles (os que mudam com a dificuldade ficam em BOT_DIFFICULTY). */
export const BOT = {
  /** Abaixo desta fração de HP vai para a base; só volta para a lane acima de `resumeHp`. */
  fleeHp: 0.15,
  resumeHp: 0.35,
  /** Modos da arena (cura fora de combate): recuando, só volta acima desta fração de HP. */
  arenaResumeHp: 0.85,
  /** Recuando, usa o retorno (RECALL) em vez de andar se a base estiver a mais que isto a pé (px)... */
  recallMinWalkPx: 900,
  /** ...e nenhum herói inimigo conhecido estiver a até isto (px), sem minion batendo nele nem veneno. */
  recallSafeRadius: 750,
  /** Bebe uma poção abaixo desta fração de HP (fora da base). */
  potionHp: 0.55,
  /** Quantas poções tenta carregar (compra na base com o ouro que sobrar dos itens). */
  potionsCarried: 2,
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
  /** Modo zona: só briga com herói inimigo a até ZONE.radius + isto do centro da zona (não sai correndo atrás). */
  zoneChaseMargin: 120,
  /**
   * Modo gemas: com `gemCarrierMin` gemas (ou alguma, com a contagem do time correndo) o bot vira
   * portador: não puxa briga (só revida quem chega no alcance dele ou acaba com quem está quase
   * morto), recua já abaixo de `gemCarrierFleeHp` e espera atrás do time, a `gemSafeFraction` do
   * caminho da mina até a base, pegando só as gemas a até `gemCarrierPickRadius` dele.
   */
  gemCarrierMin: 4,
  gemCarrierFleeHp: 0.5,
  gemSafeFraction: 0.55,
  gemCarrierPickRadius: 160,
  /** Modo gemas: vai atrás do portador inimigo (ou de quem está na contagem) a até isto (px). */
  gemHuntRadius: 600,
  /** HP do inimigo abaixo do qual o bot vai para cima mesmo machucado. */
  finishHp: 0.3,
  /** Fica esta distância atrás do minion aliado mais à frente. */
  followBehind: 90,
  /** Folga somada ao alcance da torre inimiga para considerar "debaixo da torre". */
  towerDangerMargin: 40,
  /** A Maga usa a Q em minions só com pelo menos esta quantidade na área e esta fração de mana. */
  fireballFarmMinions: 3,
  fireballFarmMana: 0.6,
  /** Cavaleiro liga o Escudo brigando abaixo desta fração de HP. */
  shieldBelowHp: 0.8,
  /** Arqueiro usa o Passo ágil para se afastar quando o herói inimigo chega mais perto que isto. */
  kiteDistance: 140,
  /** Distância máxima em que o Arqueiro arrisca a Flecha do caçador. */
  hunterArrowRange: 900,
  /** Monge cura a si mesmo com a Palma abaixo desta fração de HP. */
  healBelowHp: 0.6,
  /** Ninja usa a Marca da morte quando o alvo está abaixo desta fração de HP. */
  markBelowHp: 0.6,
  /** Samurai usa os Mil cortes quando o alvo está abaixo desta fração de HP (ou ele mesmo está brigando bem). */
  milCortesBelowHp: 0.6,
  /** Xamã usa o Raio em cadeia nos minions só com pelo menos esta fração de mana. */
  chainFarmMana: 0.6,
  /** Berserker liga a Fúria imortal brigando com herói e com o HP abaixo desta fração. */
  imortalBelowHp: 0.3,
  /** Envenenador detona a Erupção com 2+ heróis envenenados ou quando ela mata um. */
  erupcaoMinHeroes: 2,
  /** Princesa só se lança com o Chamado da coroa com um aliado a até esta distância (ou no alvo fraco). */
  engageAllyRadius: 500,
  engageBelowHp: 0.5,
  /** Vai buscar a runa a até esta distância, se nenhum herói inimigo estiver mais perto dela. */
  runeRadius: 900,
  /**
   * Ciclope: ajuda um aliado que já está nele (a até `epicJoinRadius`) ou começa junto com um
   * aliado a até `epicAllyRadius`, os dois com nível e HP suficientes. Nunca sozinho, nem com
   * herói inimigo à vista a até `epicEnemyRadius` do covil.
   */
  epicMinLevel: 5,
  epicMinHp: 0.7,
  epicAllyRadius: 600,
  epicJoinRadius: 1100,
  epicEnemyRadius: 700,
  /** Só começa (ou continua) se o dano esperado do Ciclope até ele morrer for menor que esta fração da vida do time. */
  epicWinMargin: 0.8,
  /** Com o Ciclope nele e abaixo desta fração de HP, sai do alcance para ele passar a um aliado com `epicSwapMargin` a mais de vida. */
  epicSwapHp: 0.4,
  epicSwapMargin: 0.15,
  /** Mapa de 2 lanes: de quanto em quanto tempo (ms) os bots se dividem de novo entre as lanes. */
  laneAssignMs: 30_000,
  /** Um bot só troca de lane se a mais cheia tiver isto de heróis a mais que a mais vazia. */
  laneRebalanceGap: 2,
  /** Humano aliado a até esta distância (px) de uma lane conta como estando nela. */
  laneHumanRadius: 350,
  /** Esperando a onda, fica num arbusto a até esta distância do ponto de espera (emboscada). */
  bushWaitRadius: 120,
  /**
   * Acampamentos: sem minion para farmar, limpa um acampamento a até `campRadius` se tiver pelo
   * menos `campMinHp` de vida, nenhum herói inimigo à vista a até `campEnemyRadius` dele e a conta
   * (dano dele e dos aliados a até `campAllyRadius` × o que os monstros causam) deixar vida de sobra.
   */
  campRadius: 900,
  campMinHp: 0.6,
  campEnemyRadius: 600,
  campAllyRadius: 400,
  /** Lembra por até X ms onde viu um herói inimigo que sumiu num arbusto (e conta com ele ali). */
  memoryMs: 5000,
  /** Não espera num arbusto a até X px de onde um herói inimigo sumiu. */
  lurkRadius: 250,
  /**
   * Rotas: custo extra (em tiles, por tile) para passar debaixo de uma torre inimiga sem minions
   * aliados na frente e, fugindo ou machucado, perto de um herói inimigo (até o alcance dele +
   * `heroDangerMargin`, mais caro quanto mais perto). O caminho dá a volta quando compensa.
   */
  towerDangerCost: 8,
  heroDangerCost: 6,
  heroDangerMargin: 200,
  /** Fugindo, recalcula a rota (os inimigos andam) a cada X ms. */
  dangerRepathMs: 750,
  /**
   * Fugindo de um herói inimigo a até `jukeChaseRadius`, passa por um arbusto a até `jukeRadius`
   * px que não o afaste mais que `jukeDetour` px da base e onde ele chegue com `jukeLead` px de
   * vantagem: lá dentro some, e quem o perseguia perde o alvo.
   */
  jukeChaseRadius: 450,
  jukeRadius: 260,
  jukeDetour: 64,
  jukeLead: 120,
  /** Escondido no arbusto com o perseguidor por perto, espera até X ms antes de seguir. */
  jukeHoldMs: 3000,
  /**
   * Papéis (mapa de 2 lanes, shared/src/roles.ts): chance de o bot pegar um herói situacional do
   * papel em vez de um dos comuns.
   */
  roleSituationalChance: 0.2,
  /**
   * Bot da selva: limpa acampamentos a até `jungleCampRadius` a pé (os do lado inimigo contam
   * `jungleInvadePenalty` px a mais, para preferir os do próprio lado) e, sem nenhum vivo, espera no
   * que volta primeiro se faltar até `jungleWaitSeconds`; senão ajuda na lane com menos gente.
   */
  jungleCampRadius: 2400,
  jungleInvadePenalty: 700,
  jungleWaitSeconds: 30,
  /**
   * Gank: vai atrás de um herói inimigo a até `gankRadius` a pé que está brigando com um aliado (a
   * até `gankAllyRadius` dele), fora da torre dele, se os aliados ali (com o bot) forem pelo menos
   * tantos quanto os inimigos e o bot tiver `gankMinHp` de vida.
   */
  gankRadius: 1400,
  gankAllyRadius: 450,
  gankMinHp: 0.6,
  /**
   * Suporte: com o parceiro de lane (aliado que não é suporte) a até `supportStickRadius`, não tira
   * o último golpe dos minions e fica `supportBehind` px atrás dele, do lado da base.
   */
  supportStickRadius: 700,
  supportBehind: 70,
  /** Monge cura (Palma) um aliado abaixo desta fração de HP e protege (Bênção) quem está abaixo de shieldBelowHp brigando. */
  healAllyBelowHp: 0.55,
  /**
   * Fechar a partida: com o nexus inimigo vulnerável, vantagem (mais aliados vivos que inimigos
   * vivos ou renascendo em até `closeOutRespawnSeconds`), pelo menos `closeOutMinHp` de vida e
   * nenhum herói inimigo conhecido a até `closeOutBaseRadius` do nexus, o bot vai no nexus em vez
   * de farmar. Entra no alcance dele com `closeOutTankers` minion aliado apanhando (nenhum, se não
   * há inimigo vivo ou se os aliados a até `closeOutGroupRadius` derrubam o nexus gastando no máximo
   * `closeOutWinMargin` da vida que têm acima de `fleeHp`) e, antes, espera o aliado vivo mais
   * perto chegar a `closeOutGroupRadius` dele (por até `closeOutWaitMs`), a `closeOutStageMargin` px
   * além do alcance do nexus.
   */
  closeOutRespawnSeconds: 10,
  closeOutMinHp: 0.4,
  closeOutBaseRadius: 900,
  closeOutTankers: 1,
  closeOutWinMargin: 0.7,
  closeOutGroupRadius: 450,
  closeOutWaitMs: 8000,
  closeOutStageMargin: 80,
} as const;

/**
 * Quem cai ou fica parado na partida: um bot assume o herói até ele voltar.
 * - Caiu: o bot assume `botAfterSeconds` depois; a sala espera a reconexão por `reconnectSeconds`
 *   (passou disso, o herói fica com o bot até o fim).
 * - Parado: sem mandar comando por `afkWarnSeconds` (contando só com o herói vivo), aparece o aviso;
 *   em `afkBotSeconds` o bot assume. Qualquer comando devolve o controle.
 */
export const LEAVER = {
  botAfterSeconds: 5,
  reconnectSeconds: 180,
  afkWarnSeconds: 90,
  afkBotSeconds: 120,
} as const;

/**
 * Render-se: a votação abre a partir de `minMinutes` de partida, dura `voteSeconds` e passa com
 * todos os humanos conectados do time a favor (bots não votam). Recusada ou sem resposta a tempo,
 * o time espera `cooldownSeconds` para abrir outra.
 */
export const SURRENDER = {
  minMinutes: 8,
  voteSeconds: 30,
  cooldownSeconds: 120,
} as const;

/**
 * Respawn: `baseSeconds + perLevelSeconds × nível` e, a partir do minuto `lateStartMinutes` da
 * partida, mais `perLateMinuteSeconds` por minuto, até `maxSeconds` no total. Morrer no fim do jogo
 * custa caro e abre espaço para derrubar torre.
 */
export const RESPAWN = {
  baseSeconds: 5,
  perLevelSeconds: 2,
  lateStartMinutes: 5,
  perLateMinuteSeconds: 2,
  maxSeconds: 60,
} as const;

/**
 * Modo arena (mata-mata, no mapa `arena`): partida curta, sem lane, torre, minion, loja nem retorno.
 * Todos começam no nível `startLevel` e não ganham XP nem ouro. A ultimate (R) não tem recarga: ela
 * carrega (`Hero.ultCharge`, de 0 a 1) com o dano causado em heróis inimigos e a cura e o escudo dados
 * a aliados (`ultChargeAmount` disso enche a carga), mais `ultChargePerSecond` sozinha; começa vazia,
 * usar zera e morrer não tira. Renascer leva
 * `respawnSeconds`. Ganha o time que chegar a `killsToWin` abates ou, ao fim de `durationSeconds`, o
 * que tiver mais; empatado, a partida segue e o próximo abate decide (morte súbita).
 */
export const ARENA = {
  startLevel: 5,
  respawnSeconds: 3,
  killsToWin: 10,
  durationSeconds: 180,
  ultChargeAmount: 2400,
  ultChargePerSecond: 0.005,
  /**
   * Cura fora de combate (no lugar da cura da base): `regenDelaySeconds` sem causar nem levar dano,
   * sem atacar e sem usar habilidade, recupera estas frações do HP e da mana máximos por segundo.
   */
  regenDelaySeconds: 3,
  regenHpFractionPerSecond: 0.13,
  regenManaFractionPerSecond: 0.1,
} as const;

/**
 * Modo zona (dominação, no mapa `arena`, com as mesmas regras da arena menos a vitória por abates):
 * um círculo de `radius` px no meio do mapa. O time que tiver herói vivo dentro e nenhum inimigo vivo
 * dentro soma `pointsPerSecond` (mais aliados não aceleram; com os dois times dentro, ninguém soma).
 * Ganha quem chegar a `pointsToWin` ou, depois de ARENA.durationSeconds, quem tiver mais; empatado,
 * morte súbita: o primeiro a dominar a zona vence.
 */
export const ZONE = {
  radius: 120,
  pointsToWin: 100,
  pointsPerSecond: 1,
} as const;

/**
 * Modo gemas (no mapa `gemas`, a arena sem o arbusto do meio, com as mesmas regras da arena menos a
 * vitória por abates): a mina do centro solta uma gema a cada `spawnSeconds` (a primeira em
 * `firstSpawnSeconds`), a até `spawnScatter` px dela. Herói vivo a até `pickupRadius` pega a gema
 * (a Nyx no ar ou voando, não); morrer espalha as que ele carregava a até `dropScatter` px. O time
 * com `toWin` ou mais e mais que o outro começa uma contagem de `countdownSeconds`; se a vantagem
 * acabar, ela para. Terminando, vence. Depois de `durationSeconds`, ganha quem tiver mais gemas;
 * empatado, morte súbita: o primeiro a ficar na frente vence.
 */
export const GEMS = {
  firstSpawnSeconds: 5,
  spawnSeconds: 7,
  spawnScatter: 60,
  pickupRadius: 28,
  dropScatter: 60,
  toWin: 10,
  countdownSeconds: 15,
  durationSeconds: 240,
} as const;

/**
 * Arbustos: herói dentro de um fica invisível para o time inimigo (não pode ser alvo de clique,
 * torre, minion nem bot; skillshot e área ainda acertam). Ele aparece quando:
 * - ataca ou usa habilidade (por `revealMs`);
 * - um herói inimigo entra no mesmo arbusto;
 * - um herói ou minion inimigo chega a até `revealRadius` px;
 * - está no alcance de uma torre inimiga.
 */
export const BUSH = {
  revealMs: 1500,
  revealRadius: 80,
} as const;

/**
 * Monstro épico (Ciclope), na ilha do rio acima da ponte. Neutro e parado no covil: só ataca
 * heróis que bateram nele há pouco (`forgetSeconds`) e que estão a até `leashRadius` px dele.
 * Sem ninguém assim, volta ao HP cheio. Imune a atordoar e a lentidão.
 */
export const MONSTER = {
  name: "Ciclope",
  hp: 2500,
  damage: 45,
  attacksPerSecond: 0.8,
  /** Alcance contado da borda do corpo dele; maior que o de qualquer herói (não dá para bater de longe sem levar). */
  range: 210,
  radius: 30,
  forgetSeconds: 6,
  leashRadius: 320,
  /** Sem ninguém brigando, recupera esta fração do HP máximo por segundo (aos poucos, não de uma vez). */
  recoverHpFractionPerSecond: 0.2,
  /** Golpe no chão: avisa e, `slamDelaySeconds` depois, fere em volta dele. */
  slamEverySeconds: 7,
  slamDelaySeconds: 1,
  slamRadius: 150,
  slamDamage: 110,
  firstSpawnSeconds: 180,
  respawnSeconds: 180,
  /** Para cada herói do time de quem deu o último golpe (vivo ou morto). */
  goldPerHero: 150,
  xpPerHero: 150,
  /** Bênção do Ciclope, para os heróis vivos desse time: +dano no auto-ataque e nas habilidades. */
  buffSeconds: 90,
  buffDamage: 0.2,
  /** Com a Bênção, o auto-ataque em torres e no nexus ganha isto (no lugar de `buffDamage`). */
  buffStructureDamage: 0.6,
  /**
   * Minions aliados a até `buffMinionRadius` de um herói vivo com a Bênção causam +`buffMinionDamage`
   * de dano e levam `buffMinionDamageTaken` a menos.
   */
  buffMinionRadius: 400,
  buffMinionDamage: 0.5,
  buffMinionDamageTaken: 0.4,
} as const;

/** Monstros dos acampamentos da jungle (o kind é o mesmo que aparece no mapa). */
export type CampMonsterKind = "cogumelo" | "fera" | "urso" | "slime" | "slimeMini";

export interface CampMonsterStats {
  name: string;
  hp: number;
  damage: number;
  attacksPerSecond: number;
  /** Alcance do ataque, de centro a centro (corpo a corpo). */
  range: number;
  radius: number;
  speed: number;
  /** Para quem deu o último golpe. */
  gold: number;
  /** Dividido entre os heróis do time de quem deu o último golpe a até XP.shareRadius dele. */
  xp: number;
  /**
   * Ao morrer, solta `count` monstros desse tipo ali mesmo, já brigando (o Slime). Eles não nascem
   * sozinhos: só aparecem assim, e o acampamento conta como limpo quando eles também morrem.
   */
  splitInto?: { kind: CampMonsterKind; count: number };
}

export const CAMP_MONSTERS: Record<CampMonsterKind, CampMonsterStats> = {
  // Acampamento de cima (2 cogumelos): dá para limpar sozinho no nível 1 perdendo uns 35–55% da vida.
  cogumelo: { name: "Cogumelo", hp: 250, damage: 12, attacksPerSecond: 0.8, range: 40, radius: 13, speed: 110, gold: 25, xp: 35 },
  // Acampamento de baixo (urso + 2 feras): sozinho a partir do nível 2–3, perdendo uns 40–50% da vida.
  fera: { name: "Fera", hp: 200, damage: 10, attacksPerSecond: 0.9, range: 40, radius: 14, speed: 120, gold: 22, xp: 35 },
  // Acampamento do Slime (mapa de 2 lanes, perto da lane de baixo): o grande se divide em 2 pequenos.
  slime: {
    name: "Slime",
    hp: 360,
    damage: 13,
    attacksPerSecond: 0.8,
    range: 44,
    radius: 18,
    speed: 90,
    gold: 30,
    xp: 40,
    splitInto: { kind: "slimeMini", count: 2 },
  },
  slimeMini: { name: "Slime pequeno", hp: 130, damage: 8, attacksPerSecond: 1, range: 36, radius: 11, speed: 130, gold: 15, xp: 20 },
  urso: { name: "Urso", hp: 450, damage: 18, attacksPerSecond: 0.8, range: 48, radius: 20, speed: 110, gold: 45, xp: 75 },
};

export function isCampMonsterKind(v: unknown): v is CampMonsterKind {
  return typeof v === "string" && Object.hasOwn(CAMP_MONSTERS, v);
}

/** Raio do corpo de qualquer monstro neutro (Ciclope ou de acampamento). */
export function monsterRadius(kind: string): number {
  return isCampMonsterKind(kind) ? CAMP_MONSTERS[kind].radius : MONSTER.radius;
}

/** Nome de qualquer monstro neutro. */
export function monsterName(kind: string): string {
  return isCampMonsterKind(kind) ? CAMP_MONSTERS[kind].name : MONSTER.name;
}

/**
 * Acampamentos da jungle: 2 por lado (3 no mapa de 2 lanes). Os monstros ficam no acampamento; quem bate num puxa o
 * acampamento inteiro, e eles perseguem até `leashRadius` de casa. Sem ninguém para brigar,
 * voltam para casa com o HP cheio. O acampamento volta `respawnSeconds` depois de limpo. Na primeira
 * vez, todos aparecem juntos em `firstSpawnSeconds` do mapa.
 */
export const CAMP = {
  /**
   * Primeira aparição de todos os acampamentos (juntos), por mapa: uns 3 s depois de as primeiras
   * ondas se encontrarem na lane (no mapa de 1 lane aos ~18 s; no de 2 lanes, aos ~23 s).
   */
  firstSpawnSeconds: { lane1: 21, lane2: 26 } as Readonly<Record<string, number>>,
  respawnSeconds: 75,
  /** Distância de casa até onde perseguem (px). */
  leashRadius: 300,
  /** Esquecem quem não bate neles há este tempo (s). */
  forgetSeconds: 4,
  /** Sem ninguém brigando, recuperam esta fração do HP máximo por segundo (enquanto voltam e em casa). */
  recoverHpFractionPerSecond: 0.25,
  /**
   * A cada vez que o acampamento volta (depois de limpo), os monstros sobem um nível: +`growthPower`
   * de HP e dano e +`growthReward` de ouro e XP, até `maxLevel`. Quem nunca é limpo não cresce.
   */
  growthPower: 0.08,
  growthReward: 0.1,
  maxLevel: 7,
} as const;

/** Segundo da partida em que os acampamentos desse mapa aparecem pela primeira vez. */
export function campFirstSpawnSeconds(mapId: string): number {
  return CAMP.firstSpawnSeconds[mapId] ?? CAMP.firstSpawnSeconds.lane1!;
}

/** Multiplicador de HP e dano de um monstro de acampamento nesse nível (1 = como nasce a primeira vez). */
export function campPower(level: number): number {
  return 1 + CAMP.growthPower * (Math.min(Math.max(level, 1), CAMP.maxLevel) - 1);
}

/** Multiplicador de ouro e XP de um monstro de acampamento nesse nível. */
export function campReward(level: number): number {
  return 1 + CAMP.growthReward * (Math.min(Math.max(level, 1), CAMP.maxLevel) - 1);
}

/** Tipos de runa (o nome é o mesmo que aparece para o jogador). */
export type RuneKind = "velocidade" | "cura" | "escudo";
export const RUNE_KINDS: readonly RuneKind[] = ["velocidade", "cura", "escudo"];

export function isRuneKind(v: unknown): v is RuneKind {
  return typeof v === "string" && (RUNE_KINDS as readonly string[]).includes(v);
}

/**
 * Runas: aparecem na ilha do rio de baixo, sorteadas (nunca a mesma duas vezes seguidas), e são
 * capturadas como uma área de dominação: um time precisa ficar `captureSeconds` sozinho no círculo.
 * Com os dois times dentro o progresso pausa; vazio, ele cai na mesma velocidade. Quem captura ganha
 * o efeito para o time inteiro (vivos e mortos) por `buffSeconds`. Outra aparece `respawnSeconds`
 * depois da captura.
 */
export const RUNE = {
  firstSpawnSeconds: 60,
  respawnSeconds: 75,
  /** Raio do círculo de captura (px), em volta do centro da ilha. */
  captureRadius: 70,
  /** Tempo sozinho no círculo para capturar (mais aliados não aceleram). */
  captureSeconds: 5,
  /** Duração do efeito para o time. Morrer não tira. */
  buffSeconds: 30,
  /** Velocidade: +15% de velocidade de movimento. */
  speedBonus: 0.15,
  /** Regeneração ("cura"): esta fração do HP e da mana máximos por segundo (o veneno reduz a do HP). */
  regenFraction: 0.01,
  /** Proteção ("escudo"): leva esta fração a menos de dano (entra no limite de SHOP.maxDamageReduction). */
  damageReduction: 0.12,
} as const;

/**
 * Voltar para a base (tecla B): o herói fica parado canalizando e, no fim, aparece na base.
 * Andar, atacar, usar habilidade, levar dano, ficar atordoado ou com medo cancela.
 */
export const RECALL = {
  channelSeconds: 5,
} as const;

/**
 * Consumíveis: comprados na loja (na base ou morto), carregados fora dos 4 espaços de item e usados
 * pelas teclas numéricas (`key`). Não dá para vender.
 */
export const CONSUMABLES = {
  /** Poção de vida: cura `healPerSecond` por `seconds` (cura reduzida pelo veneno; morrer corta). */
  pocao: { name: "Poção de vida", key: "1", cost: 50, maxCarried: 3, healPerSecond: 15, seconds: 10 },
} as const;

export type ConsumableId = keyof typeof CONSUMABLES;
export const CONSUMABLE_IDS = Object.keys(CONSUMABLES) as ConsumableId[];

export function isConsumableId(v: unknown): v is ConsumableId {
  return typeof v === "string" && Object.hasOwn(CONSUMABLES, v);
}

export const REGEN = {
  hpPerSecond: 2,
  manaPerSecond: 4,
  /** Dentro da própria base: recupera esta fração do HP máximo por segundo (somada à regeneração normal). */
  baseHpFractionPerSecond: 0.12,
  /** Dentro da própria base: recupera esta fração da mana máxima por segundo (somada à regeneração normal). */
  baseManaFractionPerSecond: 0.08,
} as const;

export type HeroType =
  | "cavaleiro"
  | "maga"
  | "arqueiro"
  | "monge"
  | "ninja"
  | "samurai"
  | "xama"
  | "princesa"
  | "envenenador"
  | "berserker"
  | "malabarista"
  | "coruja"
  | "carcereiro"
  | "guardia";

export const HERO_TYPES: readonly HeroType[] = [
  "cavaleiro",
  "maga",
  "arqueiro",
  "monge",
  "ninja",
  "samurai",
  "xama",
  "princesa",
  "envenenador",
  "berserker",
  "malabarista",
  "coruja",
  "carcereiro",
  "guardia",
];

export function isHeroType(v: unknown): v is HeroType {
  return typeof v === "string" && (HERO_TYPES as readonly string[]).includes(v);
}

export interface SkillStats {
  cooldownSeconds: number;
  manaCost: number;
  /**
   * Dano no nível 1. Algumas usam como outra coisa: Escudo e Bênção, quantidade absorvida;
   * Palma curativa, cura; Santuário, cura por segundo; Bomba de fumaça, dano extra do próximo ataque;
   * Mil cortes, dano de cada passada; Tempestade, dano de cada raio. O Passo ágil e a Sede de batalha
   * não causam dano. O escudo do Brado real fica em SKILLS (bradoShield*).
   * Envenenador: Cuspe venenoso, dano na hora (o veneno fica em SKILLS); Troca de pele, veneno por
   * segundo da nuvem da casca; Erupção, dano base da detonação. Grito e Fúria imortal não causam dano.
   */
  damage: number;
}

/**
 * Tipo das habilidades do herói: decide com que atributo de item elas crescem (ver SKILL_SCALING) e
 * se o dano delas é reduzido pela armadura ou pela RM.
 */
export type SkillDamageType = Exclude<DamageType, "verdadeiro">;

export interface HeroStats {
  displayName: string;
  skillType: SkillDamageType;
  hp: number;
  mana: number;
  damage: number;
  attacksPerSecond: number;
  range: number;
  speed: number;
  skills: Record<SkillSlot, SkillStats>;
}

export const HEROES: Record<HeroType, HeroStats> = {
  cavaleiro: {
    displayName: "Alphonse",
    skillType: "fisico",
    hp: 845,
    mana: 200,
    damage: 45,
    attacksPerSecond: 0.9,
    range: 50,
    speed: 140,
    skills: {
      Q: { cooldownSeconds: 8, manaCost: 40, damage: 80 }, // Investida: 150 px
      W: { cooldownSeconds: 14, manaCost: 50, damage: 150 }, // Escudo: absorve 150 por 3 s
      R: { cooldownSeconds: 40, manaCost: 100, damage: 200 }, // Golpe sísmico: raio 130, atordoa
    },
  },
  maga: {
    displayName: "Sonya",
    skillType: "magico",
    hp: 585,
    mana: 400,
    damage: 35,
    attacksPerSecond: 0.8,
    range: 180,
    speed: 135,
    skills: {
      Q: { cooldownSeconds: 6, manaCost: 80, damage: 120 }, // Bola de fogo: raio 60
      W: { cooldownSeconds: 10, manaCost: 70, damage: 60 }, // Geada: área com lentidão
      R: { cooldownSeconds: 45, manaCost: 120, damage: 260 }, // Meteoro: área grande com aviso
    },
  },
  arqueiro: {
    displayName: "Kuru",
    skillType: "fisico",
    hp: 625,
    mana: 300,
    damage: 40,
    attacksPerSecond: 1.0,
    range: 200,
    speed: 145,
    skills: {
      Q: { cooldownSeconds: 7, manaCost: 60, damage: 90 }, // Flecha perfurante: 300 px
      W: { cooldownSeconds: 10, manaCost: 40, damage: 0 }, // Passo ágil: salto + vel. de ataque
      R: { cooldownSeconds: 45, manaCost: 100, damage: 210 }, // Flecha do caçador: atordoa
    },
  },
  monge: {
    displayName: "Monjo",
    skillType: "magico",
    hp: 675,
    mana: 350,
    damage: 30,
    attacksPerSecond: 0.9,
    range: 170,
    speed: 135,
    skills: {
      Q: { cooldownSeconds: 7, manaCost: 60, damage: 100 }, // Palma curativa: cura aliados e fere inimigos na área
      W: { cooldownSeconds: 14, manaCost: 70, damage: 100 }, // Bênção: escudo nele e nos aliados próximos
      R: { cooldownSeconds: 45, manaCost: 120, damage: 50 }, // Santuário: área que cura por segundo e deixa lento
    },
  },
  ninja: {
    displayName: "Zedson",
    skillType: "fisico",
    hp: 650,
    mana: 250,
    damage: 50,
    attacksPerSecond: 1.1,
    range: 50,
    speed: 150,
    skills: {
      Q: { cooldownSeconds: 6, manaCost: 50, damage: 90 }, // Shuriken: para no primeiro inimigo
      W: { cooldownSeconds: 12, manaCost: 50, damage: 60 }, // Bomba de fumaça: teleporte + próximo ataque mais forte
      R: { cooldownSeconds: 50, manaCost: 100, damage: 150 }, // Marca da morte: aparece atrás do herói alvo
    },
  },
  samurai: {
    displayName: "Yenji",
    skillType: "fisico",
    hp: 780,
    mana: 220,
    damage: 48,
    attacksPerSecond: 1.0,
    range: 55,
    speed: 145,
    skills: {
      Q: { cooldownSeconds: 6, manaCost: 45, damage: 90 }, // Corte em arco: cone à frente
      W: { cooldownSeconds: 14, manaCost: 50, damage: 0 }, // Sede de batalha: roubo de vida por alguns segundos
      R: { cooldownSeconds: 40, manaCost: 100, damage: 140 }, // Mil cortes: vai e volta numa linha, fere nas duas passadas
    },
  },
  xama: {
    displayName: "Zord",
    skillType: "magico",
    hp: 610,
    mana: 380,
    damage: 34,
    attacksPerSecond: 0.85,
    range: 175,
    speed: 135,
    skills: {
      Q: { cooldownSeconds: 7, manaCost: 70, damage: 100 }, // Raio em cadeia: salta para mais inimigos
      W: { cooldownSeconds: 12, manaCost: 70, damage: 50 }, // Raízes: área que prende
      R: { cooldownSeconds: 45, manaCost: 120, damage: 40 }, // Tempestade: área com um raio a cada pulso
    },
  },
  princesa: {
    displayName: "Solane",
    skillType: "magico",
    hp: 805,
    mana: 260,
    damage: 38,
    attacksPerSecond: 0.85,
    range: 60,
    speed: 140,
    skills: {
      Q: { cooldownSeconds: 8, manaCost: 50, damage: 60 }, // Brado real: lentidão em volta e escudo nela
      W: { cooldownSeconds: 12, manaCost: 60, damage: 70 }, // Chamado da coroa: luz em linha que a leva até o herói atingido
      R: { cooldownSeconds: 50, manaCost: 110, damage: 150 }, // Decreto real: área com aviso; atordoa no centro, deixa lento na borda
    },
  },
  envenenador: {
    displayName: "Switch",
    skillType: "magico",
    hp: 625,
    mana: 340,
    damage: 32,
    attacksPerSecond: 0.9,
    range: 170,
    speed: 135,
    skills: {
      Q: { cooldownSeconds: 7, manaCost: 60, damage: 50 }, // Cuspe venenoso: para no 2º herói ou no 3º minion e envenena
      W: { cooldownSeconds: 14, manaCost: 60, damage: 20 }, // Troca de pele: avança, some e deixa a casca (veneno/s da nuvem)
      R: { cooldownSeconds: 45, manaCost: 110, damage: 120 }, // Erupção: detona o veneno de todos os inimigos envenenados
    },
  },
  berserker: {
    displayName: "Belzebu",
    skillType: "fisico",
    hp: 830,
    mana: 180,
    damage: 46,
    attacksPerSecond: 0.95,
    range: 55,
    speed: 145,
    skills: {
      Q: { cooldownSeconds: 9, manaCost: 50, damage: 90 }, // Salto brutal: salta até o ponto e fere em volta ao cair
      W: { cooldownSeconds: 13, manaCost: 60, damage: 0 }, // Grito aterrorizante: inimigos em volta fogem dele
      R: { cooldownSeconds: 60, manaCost: 100, damage: 0 }, // Fúria imortal: o HP não cai abaixo de 1
    },
  },
  malabarista: {
    displayName: "Rocco",
    skillType: "fisico",
    hp: 600,
    mana: 290,
    damage: 38,
    attacksPerSecond: 0.95,
    range: 170,
    speed: 140,
    skills: {
      Q: { cooldownSeconds: 7, manaCost: 55, damage: 65 }, // Faca bumerangue: dano em cada passada (ida e volta)
      W: { cooldownSeconds: 10, manaCost: 40, damage: 0 }, // Pirueta: avanço curto, ataque pronto e com mais alcance
      R: { cooldownSeconds: 50, manaCost: 100, damage: 0 }, // Leque de lâminas: cada auto-ataque solta facas extras
    },
  },
  coruja: {
    displayName: "Nyx",
    skillType: "fisico",
    hp: 640,
    mana: 240,
    damage: 47,
    attacksPerSecond: 1.05,
    range: 55,
    speed: 150,
    skills: {
      Q: { cooldownSeconds: 7, manaCost: 45, damage: 75 }, // Rasante: avança e para no primeiro inimigo, que fica marcado
      W: { cooldownSeconds: 14, manaCost: 60, damage: 0 }, // Voo: voa guiada por cima de paredes e água por alguns segundos
      R: { cooldownSeconds: 55, manaCost: 110, damage: 180 }, // Mergulho da meia-noite: sobe, some e cai no ponto
    },
  },
  carcereiro: {
    displayName: "Kraus",
    skillType: "fisico",
    hp: 870,
    mana: 230,
    damage: 44,
    attacksPerSecond: 0.85,
    range: 60,
    speed: 140,
    skills: {
      Q: { cooldownSeconds: 7, manaCost: 45, damage: 80 }, // Açoite: leque à frente; cura parte do dano em heróis
      W: { cooldownSeconds: 14, manaCost: 70, damage: 0 }, // Elo de ferro: corrente presa num herói; esticou demais, puxa e atordoa
      R: { cooldownSeconds: 55, manaCost: 100, damage: 0 }, // Sentença: o herói leva mais dano do time; morrendo, cura ele e zera a W
    },
  },
  guardia: {
    displayName: "Naia",
    skillType: "magico",
    hp: 640,
    mana: 360,
    damage: 32,
    attacksPerSecond: 0.85,
    range: 175,
    speed: 135,
    skills: {
      Q: { cooldownSeconds: 8, manaCost: 60, damage: 70 }, // Jato d'água: feixe que fere inimigos e cura aliados no caminho
      W: { cooldownSeconds: 13, manaCost: 70, damage: 90 }, // Bolha: escudo num aliado que estoura empurrando os inimigos
      R: { cooldownSeconds: 55, manaCost: 120, damage: 150 }, // Maremoto: onda que arrasta os inimigos até o fim
    },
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
  fireballCastRange: 400,
  fireballSpeed: 450,
  /** Arqueiro: linha reta que atravessa todos no caminho. */
  arrowLength: 300,
  arrowSpeed: 750,
  arrowWidth: 22,

  /** Cavaleiro W: escudo que absorve dano (quantidade em HEROES.cavaleiro.skills.W.damage). */
  escudoSeconds: 3,
  /** Cavaleiro R: golpe em volta de si que atordoa. */
  sismoRadius: 130,
  sismoStunSeconds: 1.2,

  /** Maga W: área no chão que fere e deixa lento. */
  geadaCastRange: 400,
  geadaRadius: 90,
  geadaSlowSeconds: 2,
  /** Maga R: aviso no chão e, depois de um tempo, a queda. */
  meteoroCastRange: 700,
  meteoroRadius: 140,
  meteoroDelaySeconds: 1.3,

  /** Arqueiro W: salto curto (sem dano) e bônus de velocidade de ataque. */
  passoDistance: 130,
  passoHasteSeconds: 3,
  passoAttackSpeed: 0.4,
  /** Arqueiro R: flecha longa que só para no primeiro herói inimigo, que fica atordoado. */
  cacadorLength: 1200,
  cacadorSpeed: 1100,
  cacadorWidth: 26,
  cacadorStunSeconds: 1,

  /** Monge Q: área no ponto que cura heróis aliados (ele incluso) e fere inimigos. */
  palmaCastRange: 380,
  palmaRadius: 90,
  /** Dano nos inimigos como fração da cura. */
  palmaDamageFraction: 0.6,
  /** Monge W: escudo nele e nos heróis aliados até esta distância (quantidade em HEROES.monge.skills.W.damage). */
  bencaoRadius: 250,
  bencaoSeconds: 3,
  /** Monge R: área no chão que, a cada pulso, cura aliados e deixa inimigos lentos. */
  santuarioCastRange: 420,
  santuarioRadius: 170,
  santuarioSeconds: 4,
  santuarioPulseMs: 500,
  /** Lentidão de cada pulso (renovada enquanto o inimigo estiver dentro). */
  santuarioSlowSeconds: 0.7,

  /** Ninja Q: shuriken em linha reta que para no primeiro inimigo (herói ou minion). */
  shurikenLength: 340,
  shurikenSpeed: 800,
  shurikenWidth: 20,
  /** Ninja W: teleporte até o ponto (no máximo esta distância; para em obstáculo). */
  fumacaDistance: 220,
  /** Por quanto tempo o próximo ataque básico fica mais forte depois da fumaça. */
  fumacaEmpowerSeconds: 3,
  /**
   * Ninja R: herói inimigo mais perto do ponto mirado (até `marcaSearchRadius` dele), a até
   * `marcaCastRange` do Ninja. O alvo fica marcado (todos veem a marca e a linha até o Ninja) e o
   * golpe sai `marcaWindupSeconds` depois; atordoar, dar medo ou deslocar o Ninja nesse tempo cancela.
   */
  marcaCastRange: 350,
  marcaSearchRadius: 150,
  marcaWindupSeconds: 0.5,
  /** Dano extra: esta fração do HP que falta ao alvo. */
  marcaMissingHpFraction: 0.25,
  /** Distância atrás do alvo onde o Ninja aparece. */
  marcaBehind: 36,

  /** Samurai Q: cone à frente, na direção do cursor (alcance a partir do centro dele, abertura total em graus). */
  corteRange: 130,
  corteAngle: 110,
  /** Samurai W: por este tempo, cura esta fração do dano que causar (auto-ataque e habilidades; estruturas não contam). */
  sedeSeconds: 4,
  sedeLifesteal: 0.3,
  /** Samurai R: avança até esta distância (para em obstáculo) e volta ao ponto de partida, ferindo nas duas passadas. */
  milCortesDistance: 300,
  milCortesSpeed: 1100,

  /** Xamã Q: inimigo mais perto do ponto mirado (até `raioSearchRadius` dele), a até `raioCastRange` do Xamã. */
  raioCastRange: 400,
  raioSearchRadius: 120,
  /** Depois do primeiro, salta para até `raioJumps` inimigos, cada um a até `raioJumpRadius` do anterior. */
  raioJumps: 2,
  raioJumpRadius: 200,
  /** Cada salto causa esta fração do dano do anterior. */
  raioJumpFalloff: 0.75,
  /** Xamã W: área no ponto que fere e prende (não anda nem usa deslocamento, mas ataca e usa habilidades). */
  raizesCastRange: 380,
  raizesRadius: 85,
  raizesRootSeconds: 1.5,
  /** Xamã R: área no ponto; a cada pulso cai um raio que fere todos os inimigos dentro. */
  tempestadeCastRange: 450,
  tempestadeRadius: 160,
  tempestadeSeconds: 3,
  tempestadePulseMs: 500,

  /** Princesa Q: onda em volta dela que fere e deixa lento; ela ganha um escudo maior por herói inimigo atingido. */
  bradoRadius: 140,
  bradoSlowSeconds: 1.5,
  /** Escudo no nível 1 (cresce +8% por nível, como as habilidades). */
  bradoShieldBase: 60,
  bradoShieldPerHero: 30,
  bradoShieldSeconds: 3,
  /**
   * Princesa W: luz em linha que atravessa e fere todos. Se acertou herói inimigo, ela avança até o
   * último atingido e ele fica preso pelo avanço inteiro mais `chamadoRootSeconds`.
   */
  chamadoLength: 360,
  chamadoSpeed: 850,
  chamadoWidth: 24,
  chamadoDashSpeed: 1100,
  chamadoRootSeconds: 0.5,
  /** Princesa R: área no ponto que cai depois do aviso; o centro atordoa e o resto da área deixa lento. */
  decretoCastRange: 450,
  decretoRadius: 160,
  decretoCenterRadius: 70,
  decretoDelaySeconds: 0.6,
  decretoStunSeconds: 1.5,
  decretoSlowSeconds: 2,

  /**
   * Veneno (Envenenador): dano por segundo em pulsos de `poisonTickMs`. Não acumula: fica o mais
   * forte. Enquanto dura, o alvo recebe `woundHealReduction` a menos de toda cura (habilidades,
   * regeneração, roubo de vida, runa). Não pega em torres nem em monstros neutros.
   */
  poisonTickMs: 500,
  woundHealReduction: 0.4,
  /** Passiva Toxina: o cuspe (ataque básico) em alvo envenenado garante pelo menos isto de veneno. */
  toxinaRenewSeconds: 1.5,
  /**
   * Envenenador Q: cuspe em linha que atravessa heróis, minions e monstros, ferindo e envenenando
   * cada um, e para no `cuspeMaxHeroes`-ésimo herói inimigo ou no `cuspeMaxMinions`-ésimo minion
   * (contados à parte).
   */
  cuspeLength: 360,
  cuspeMaxHeroes: 2,
  cuspeMaxMinions: 3,
  cuspeSpeed: 650,
  cuspeWidth: 24,
  /** Veneno por segundo no nível 1 (cresce +8% por nível, como as habilidades). */
  cuspePoisonDps: 20,
  cuspePoisonSeconds: 4,
  /**
   * Envenenador W: avança na direção do cursor e fica camuflado (some até para quem está perto;
   * atacar ou usar habilidade revela). No ponto de partida fica a casca, que os inimigos veem como
   * ele parado (os monstros dos acampamentos que brigavam com ele também vão nela); ela estoura no
   * primeiro golpe ou no fim do tempo, soltando uma nuvem de veneno.
   */
  trocaDistance: 140,
  trocaSpeed: 1000,
  trocaCamoSeconds: 1.5,
  cascaSeconds: 2.5,
  cascaCloudRadius: 90,
  cascaCloudSeconds: 2,
  /** Quem sai da nuvem fica envenenado mais este tempo. */
  cascaPoisonSeconds: 2,
  /**
   * Envenenador R: detona o veneno de todos os inimigos envenenados a até `erupcaoRange`: causa o
   * dano base mais `erupcaoRemaining` × o veneno que ainda faltava, e corta a cura por `erupcaoWoundSeconds`.
   */
  erupcaoRange: 550,
  erupcaoRemaining: 1.5,
  erupcaoWoundSeconds: 6,

  /**
   * Berserker, passiva Fúria: cresce em linha reta conforme o HP cai, até o máximo com
   * `furiaFullHp` do HP ou menos. Vale para auto-ataque e habilidades (dano) e ritmo de ataque.
   */
  furiaFullHp: 0.25,
  furiaDamage: 0.25,
  furiaAttackSpeed: 0.4,
  /** Berserker Q: salto até o ponto; ao cair, fere em volta e deixa lento. Para em obstáculo. */
  saltoDistance: 245,
  saltoSpeed: 800,
  saltoRadius: 100,
  saltoSlowSeconds: 1,
  /** Berserker W: inimigos em volta fogem dele (não atacam nem usam habilidade); ele fica mais rápido. */
  gritoRadius: 170,
  gritoFearSeconds: 1,
  gritoMinionFearSeconds: 2,
  gritoHasteSeconds: 2,
  gritoHaste: 0.2,
  /** Quem está com medo foge a esta fração da própria velocidade (fugir rápido demais ajudava a escapar). */
  fearFleeSpeed: 0.5,
  /** Berserker R: por este tempo o HP dele não cai abaixo de 1. */
  imortalSeconds: 5,

  /**
   * Malabarista, passiva Ricochete: todo `ricocheteEvery`-ésimo auto-ataque e todo crítico pulam para
   * o inimigo mais perto do alvo (até `ricocheteRadius`; herói primeiro) com `ricocheteFraction` do
   * dano. O ricochete não crita de novo nem pula outra vez; conta roubo de vida e vampirismo, mas não
   * as passivas de item do auto-ataque. Não sai de estrutura e não pula de minion para monstro neutro.
   */
  ricocheteEvery: 3,
  ricocheteRadius: 200,
  ricocheteFraction: 0.5,
  /** Velocidade das facas do ricochete e do Leque (px/s). */
  facaSpeed: 900,
  /**
   * Malabarista Q: faca em linha até `bumerangueLength` que volta até ele, atravessando tudo e ferindo
   * em cada passada. O mesmo herói acertado na ida e na volta leva a volta como crítico (com o dano
   * crítico dele), e ela ricocheteia.
   */
  bumerangueLength: 360,
  bumerangueSpeed: 700,
  bumerangueWidth: 18,
  /** Malabarista W: avança, zera o tempo do auto-ataque e o próximo (até `piruetaSeconds`) tem mais alcance. */
  piruetaDistance: 150,
  piruetaSpeed: 1000,
  piruetaSeconds: 3,
  piruetaRange: 90,
  /**
   * Malabarista R: por `lequeSeconds`, mais velocidade de ataque e cada auto-ataque solta `lequeKnives`
   * facas em outros inimigos perto do alvo (até `lequeRadius`; heróis primeiro) com `lequeFraction` do
   * dano (cada uma sorteia o crítico, mas não ricocheteia nem conta para a passiva).
   */
  lequeSeconds: 5,
  lequeAttackSpeed: 0.25,
  lequeKnives: 2,
  lequeRadius: 250,
  lequeFraction: 0.5,

  /** Coruja, passiva Olhos da noite: herói inimigo num arbusto a até isto dela fica visível para o time dela. */
  olhosNoiteRadius: 300,
  /**
   * Coruja Q: avança em linha e para no primeiro inimigo (herói, minion ou monstro), que leva o dano e
   * fica marcado por `rasanteMarkSeconds`. O próximo auto-ataque ou habilidade dela no marcado gasta a
   * marca: `rasanteMarkDamage` a mais e cura `rasanteMarkHeal` (os dois crescem como as habilidades).
   */
  rasanteDistance: 260,
  rasanteSpeed: 1000,
  rasanteMarkSeconds: 4,
  rasanteMarkDamage: 50,
  rasanteMarkHeal: 30,
  /**
   * Coruja W: levanta voo por `vooSeconds`, mais rápida (`vooSpeedBonus`), e o jogador guia como
   * andando (clique, WASD, joystick), por cima de paredes, água e unidades. Voando não ataca nem usa
   * habilidade (com alvo, voa reto atrás dele) e pode levar dano. No fim pousa; em cima de parede ou
   * água, no chão livre mais perto (até `vooLandingSearch` px; senão, no último chão por onde passou).
   */
  vooSeconds: 1.8,
  vooSpeedBonus: 0.5,
  vooLandingSearch: 240,
  /**
   * Coruja R: escolhe um ponto (até `mergulhoCastRange`), sobe e fica no ar por `mergulhoSeconds`
   * (não é alvo, não leva dano e não age; os inimigos veem só a sombra onde ela vai cair) e cai lá:
   * dano em `mergulhoRadius`, atordoa quem está no centro (`mergulhoCenterRadius`) e deixa lento o resto.
   */
  mergulhoCastRange: 600,
  mergulhoSeconds: 1.2,
  mergulhoRadius: 130,
  mergulhoCenterRadius: 60,
  mergulhoStunSeconds: 0.8,
  mergulhoSlowSeconds: 1.5,

  /**
   * Deslocamento (empurrão e puxão): a unidade é levada até um ponto e, enquanto isso, não anda, não
   * ataca e não usa habilidade. Para no primeiro obstáculo. Monstros neutros, estruturas e herói no ar
   * não são deslocados. Passos da checagem de parede (px).
   */
  knockStep: 8,

  /**
   * Carcereiro, passiva Grilhões: cada auto-ataque ou habilidade dele num herói inimigo põe um grilhão
   * (dura `grilhoesSeconds` desde o último); no `grilhoesStacks`º o herói fica preso por
   * `grilhoesRootSeconds` e não ganha grilhão de novo por `grilhoesCooldownSeconds`.
   */
  grilhoesSeconds: 4,
  grilhoesStacks: 3,
  grilhoesRootSeconds: 1,
  grilhoesCooldownSeconds: 6,
  /** Carcereiro Q: chicotada da corrente num leque à frente; cura esta fração do dano causado em heróis. */
  acoiteRange: 220,
  acoiteAngle: 70,
  acoiteHeal: 0.3,
  /**
   * Carcereiro W: prende a corrente no herói inimigo mais perto do ponto mirado (até `eloSearchRadius`
   * dele, a até `eloCastRange` do Carcereiro) por `eloSeconds`. Se os dois ficarem a mais de
   * `eloBreakRange`, a corrente estica: o herói é puxado até `eloPullStop` px do Carcereiro e fica
   * atordoado. Se o tempo acabar sem esticar, o herói fica lento por `eloEndSlowSeconds`. Enquanto o
   * elo dura, o Carcereiro leva menos dano desse herói.
   */
  eloCastRange: 350,
  eloSearchRadius: 150,
  eloSeconds: 3,
  eloBreakRange: 380,
  eloPullSpeed: 900,
  eloPullStop: 70,
  eloStunSeconds: 1,
  eloEndSlowSeconds: 1.5,
  eloDamageReduction: 0.2,
  /**
   * Carcereiro R: herói inimigo mais perto do ponto mirado (mesma busca do Elo, até `sentencaCastRange`)
   * leva `sentencaDamageBonus` a mais de dano do time do Carcereiro por `sentencaSeconds`. Se morrer
   * nesse tempo, o Carcereiro recupera `sentencaHealFraction` do HP máximo e a recarga da W zera.
   */
  sentencaCastRange: 350,
  sentencaSeconds: 5,
  sentencaDamageBonus: 0.2,
  sentencaHealFraction: 0.25,

  /** Guardiã das marés, passiva Ressaca: inimigo que ela empurra e bate em parede, água ou torre fica atordoado. */
  ressacaStunSeconds: 1,
  /**
   * Guardiã Q: feixe em linha que atravessa tudo; fere inimigos e cura heróis aliados no caminho.
   * Ela se cura ao lançar com `jatoSelfHealFraction` dessa cura.
   */
  jatoLength: 350,
  jatoSpeed: 750,
  jatoWidth: 26,
  /** Cura no nível 1 (cresce como as habilidades). */
  jatoHeal: 60,
  jatoSelfHealFraction: 0.6,
  /**
   * Guardiã W: escudo (HEROES.guardia.skills.W.damage) no herói aliado mais perto do ponto mirado, a
   * até `bolhaCastRange` dela (ela mesma conta). Quando o escudo quebra ou acaba, a bolha estoura e
   * empurra os inimigos a até `bolhaPushRadius` dele `bolhaPushDistance` px para longe.
   */
  bolhaCastRange: 450,
  bolhaSeconds: 3,
  bolhaPushRadius: 120,
  bolhaPushDistance: 130,
  bolhaPushSpeed: 700,
  /**
   * Guardiã R: onda que sai dela em linha (`maremotoLength`, meia largura `maremotoWidth`): fere cada
   * inimigo e o leva junto até o fim; no fim, quem foi levado fica lento.
   */
  maremotoLength: 550,
  maremotoWidth: 100,
  maremotoSpeed: 600,
  maremotoSlowSeconds: 1.5,
} as const;
