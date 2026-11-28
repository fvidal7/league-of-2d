// Estado sincronizado da partida. Usado pelo servidor (classes) e pelo cliente (tipos).
// A ordem dos campos faz parte do protocolo: só acrescentar campos no fim.
import { schema, t, type SchemaType } from "@colyseus/schema";

export const Unit = schema(
  {
    id: t.string().default(""),
    team: t.string().default(""), // Team
    x: t.number().default(0),
    y: t.number().default(0),
    hp: t.number().default(0),
    maxHp: t.number().default(0),
    dead: t.boolean().default(false),
  },
  "Unit",
);
export type Unit = SchemaType<typeof Unit>;

export const Hero = Unit.extend(
  {
    name: t.string().default(""),
    heroType: t.string().default(""), // HeroType
    ready: t.boolean().default(false),
    lanePick: t.string().default(""), // escolha do lobby: "" = tanto faz, "jungle" = selva ou o id da lane
    connected: t.boolean().default(true),
    mana: t.number().default(0),
    maxMana: t.number().default(0),
    level: t.uint8().default(1),
    xp: t.number().default(0),
    gold: t.number().default(0),
    kills: t.uint16().default(0),
    deaths: t.uint16().default(0),
    streak: t.uint8().default(0), // abates desde a última morte (recompensa de quem o abater: killBounty)
    qReadyAt: t.number().default(0), // MatchState.time em que a Q volta
    respawnAt: t.number().default(0), // MatchState.time do respawn
    targetId: t.string().default(""),
    wReadyAt: t.number().default(0),
    rReadyAt: t.number().default(0),
    ultCharge: t.number().default(1), // carga da ultimate na arena (0 a 1); fora dela fica cheia
    gems: t.uint8().default(0), // modo gemas: quantas ele carrega
    items: t.array("string"), // ItemId de cada espaço ocupado (até SHOP.slots)
    stunUntil: t.number().default(0), // atordoado até este MatchState.time
    slowUntil: t.number().default(0), // lento até este MatchState.time
    shieldHp: t.number().default(0), // escudo restante (vale até shieldUntil)
    shieldUntil: t.number().default(0),
    hidden: t.boolean().default(false), // num arbusto, invisível para o time inimigo (BUSH)
    epicBuffUntil: t.number().default(0), // Bênção do Ciclope (MONSTER.buffDamage) até este MatchState.time
    speedUntil: t.number().default(0), // runa de velocidade do time (RUNE.speedBonus) até este MatchState.time
    rootUntil: t.number().default(0), // preso (Raízes do Xamã) até este MatchState.time
    lifestealUntil: t.number().default(0), // Sede de batalha do Samurai até este MatchState.time
    poisonUntil: t.number().default(0), // envenenado (Envenenador) até este MatchState.time
    woundUntil: t.number().default(0), // recebe menos cura (SKILLS.woundHealReduction) até este MatchState.time
    fearUntil: t.number().default(0), // com medo (Grito do Berserker): foge até este MatchState.time
    undyingUntil: t.number().default(0), // Fúria imortal: o HP não cai abaixo de 1 até este MatchState.time
    rushUntil: t.number().default(0), // mais rápido (Grito do Berserker, SKILLS.gritoHaste) até este MatchState.time
    recallUntil: t.number().default(0), // voltando para a base: chega neste MatchState.time (0 = não está)
    potions: t.uint8().default(0), // poções de vida carregadas (CONSUMABLES.pocao)
    potionUntil: t.number().default(0), // poção fazendo efeito até este MatchState.time
    runeRegenUntil: t.number().default(0), // runa de cura do time: regenera RUNE.regenFraction/s até este MatchState.time
    runeGuardUntil: t.number().default(0), // runa de escudo do time: leva RUNE.damageReduction a menos até este MatchState.time
    airborneUntil: t.number().default(0), // no ar (Mergulho da Coruja): não é alvo nem leva dano até este MatchState.time
    flyingUntil: t.number().default(0), // voando (Voo da Coruja): passa por cima de paredes e água até este MatchState.time
    passiveStacks: t.uint8().default(0), // cargas da passiva (Ricochete do Malabarista: golpes desde o último que pulou)
    knockUntil: t.number().default(0), // sendo empurrado ou puxado (deslocamento) até este MatchState.time
    cs: t.uint16().default(0), // últimos golpes em minions inimigos e monstros neutros (placar)
    botControlled: t.boolean().default(false), // um bot assumiu o herói (o jogador caiu, saiu ou ficou parado)
    assists: t.uint16().default(0), // assistências em abates de heróis (ASSIST)
    ping: t.uint16().default(0), // atraso do jogador em ms, medido pelo cliente (RTT); 0 = bot ou ainda sem medida
  },
  "Hero",
);
export type Hero = SchemaType<typeof Hero>;

export const Minion = Unit.extend(
  {
    kind: t.string().default("melee"), // "melee" | "ranged" | "super"
    lane: t.string().default("mid"),
    targetId: t.string().default(""),
    stunUntil: t.number().default(0),
    slowUntil: t.number().default(0),
    rootUntil: t.number().default(0),
    poisonUntil: t.number().default(0),
    fearUntil: t.number().default(0),
    knockUntil: t.number().default(0), // sendo empurrado ou puxado até este MatchState.time
  },
  "Minion",
);
export type Minion = SchemaType<typeof Minion>;

export const Tower = Unit.extend(
  {
    tier: t.string().default("outer"), // "outer" | "inner" | "nexus"
    targetId: t.string().default(""), // em quem a torre está atirando
    lane: t.string().default(""), // lane da torre ("mid", "top", "bot"); "" no nexus
  },
  "Tower",
);
export type Tower = SchemaType<typeof Tower>;

export const Projectile = schema(
  {
    id: t.string().default(""),
    kind: t.string().default("tower"), // "tower" | "ranged" | "basicArrow" | "fireball" | "arrow" | "cacador" | "shuriken" | "chamado" | "cuspe" | "cuspeVenenoso" | "faca" | "bumerangue" | "jato" | "maremoto"
    x: t.number().default(0),
    y: t.number().default(0),
    targetId: t.string().default(""),
    targetX: t.number().default(0),
    targetY: t.number().default(0),
    ownerTeam: t.string().default(""),
    speed: t.number().default(0),
  },
  "Projectile",
);
export type Projectile = SchemaType<typeof Projectile>;

/** Monstro neutro (Ciclope). team = "neutral". Morto, espera até respawnAt para voltar. */
export const Monster = Unit.extend(
  {
    kind: t.string().default("ciclope"),
    targetId: t.string().default(""),
    respawnAt: t.number().default(0), // MatchState.time em que (re)aparece
    level: t.uint8().default(0), // acampamentos: sobe a cada vez que voltam (CAMP.maxLevel); 0 = ainda não apareceu
  },
  "Monster",
);
export type Monster = SchemaType<typeof Monster>;

/**
 * Ponto de runa. kind vazio = nenhuma runa agora; ela aparece em respawnAt.
 * Captura: o progresso (0 a 1) do time `capTeam` valia `capProgress` em `capAt` e muda `capRate` por
 * segundo desde então (positivo = capturando, negativo = caindo, 0 = parado ou disputado). Assim o
 * valor só é mandado quando muda de rumo; `captureProgress` (shared/src/runes.ts) calcula o atual.
 */
export const Rune = schema(
  {
    id: t.string().default(""),
    kind: t.string().default(""), // RuneKind | ""
    x: t.number().default(0),
    y: t.number().default(0),
    respawnAt: t.number().default(0),
    capTeam: t.string().default(""), // Team | "" (ninguém)
    capProgress: t.number().default(0),
    capAt: t.number().default(0),
    capRate: t.number().default(0),
  },
  "Rune",
);
export type Rune = SchemaType<typeof Rune>;

/** Gema no chão (modo gemas): saiu da mina ou caiu de quem morreu. */
export const Gem = schema(
  {
    id: t.string().default(""),
    x: t.number().default(0),
    y: t.number().default(0),
  },
  "Gem",
);
export type Gem = SchemaType<typeof Gem>;

/**
 * Casca da Troca de pele: para o time inimigo, parece o Envenenador parado (o cliente desenha com o
 * nome, nível e HP do dono). Um ataque básico estoura ela; some sozinha em `until`.
 */
export const Decoy = Unit.extend(
  {
    ownerId: t.string().default(""), // sessionId do herói que deixou a casca
    until: t.number().default(0), // MatchState.time em que estoura sozinha
  },
  "Decoy",
);
export type Decoy = SchemaType<typeof Decoy>;

export const MatchState = schema(
  {
    phase: t.string().default("lobby"), // Phase
    winner: t.string().default(""), // Team | ""
    time: t.number().default(0), // ms desde o início da partida
    killsBlue: t.uint16().default(0),
    killsRed: t.uint16().default(0),
    players: t.map(Hero), // chave = sessionId
    minions: t.map(Minion),
    towers: t.map(Tower),
    projectiles: t.map(Projectile),
    teamSize: t.uint8().default(2), // formato da sala: jogadores por time (LOBBY.defaultTeamSize)
    hostId: t.string().default(""), // sessionId de quem manda na sala (muda o formato)
    monsters: t.map(Monster),
    runes: t.map(Rune),
    decoys: t.map(Decoy),
    mapId: t.string().default("lane1"), // MapId: mapa da partida (escolhido pelo formato ao começar)
    endReason: t.string().default(""), // MatchEndReason: por que a partida acabou ("nexus", "rendicao"...)
    mode: t.string().default("amigos"), // RoomMode: sala de amigos ou contra bots (escolhido ao criar)
    botDifficulty: t.string().default("normal"), // BotDifficulty: vale para os bots dos dois times
    gameMode: t.string().default("moba"), // GameMode: "moba", "arena", "zona" ou "gemas" (o dono escolhe no lobby)
    // Modo zona: pontos de cada time em zoneAt e quem soma desde então (ZoneControl; zoneScore calcula o atual).
    zoneBlue: t.number().default(0),
    zoneRed: t.number().default(0),
    zoneAt: t.number().default(0),
    zoneTeam: t.string().default(""),
    // Modo gemas: as do chão, quando a mina solta a próxima e a contagem (time e quando termina; "" = nenhuma).
    gems: t.map(Gem),
    gemNextAt: t.number().default(0),
    gemCountdownTeam: t.string().default(""),
    gemCountdownEndsAt: t.number().default(0),
  },
  "MatchState",
);
export type MatchState = SchemaType<typeof MatchState>;
