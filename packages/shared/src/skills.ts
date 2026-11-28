// Regras de uso das habilidades compartilhadas: o servidor valida com elas e o cliente usa para dar feedback.
import { INPUT_BUFFER, SKILLS, SKILL_UNLOCK_LEVEL, type HeroType, type SkillSlot } from "./balance";
import { baseStats } from "./heroStats";

export interface CasterLike {
  heroType: string;
  level: number;
  dead: boolean;
  mana: number;
  qReadyAt: number;
  wReadyAt: number;
  rReadyAt: number;
  /** Carga da ultimate (arena), de 0 a 1. Fora da arena fica cheia (1); sem o campo, conta como cheia. */
  ultCharge?: number;
  stunUntil: number;
  rootUntil: number;
  fearUntil: number;
  flyingUntil: number;
  knockUntil: number;
}

export type CastBlock = "dead" | "locked" | "stunned" | "feared" | "knocked" | "rooted" | "flying" | "cooldown" | "charge" | "mana";

export function isSkillSlot(v: unknown): v is SkillSlot {
  return v === "Q" || v === "W" || v === "R";
}

/** A ultimate ainda não carregou (só acontece na arena; no MOBA a carga fica sempre cheia). */
export function isUltUncharged(hero: CasterLike, slot: SkillSlot): boolean {
  return slot === "R" && (hero.ultCharge ?? 1) < 1;
}

/** MatchState.time em que a habilidade volta. */
export function skillReadyAt(hero: CasterLike, slot: SkillSlot): number {
  return slot === "Q" ? hero.qReadyAt : slot === "W" ? hero.wReadyAt : hero.rReadyAt;
}

export function isStunned(unit: { stunUntil: number }, time: number): boolean {
  return time < unit.stunUntil;
}

export function isSlowed(unit: { slowUntil: number }, time: number): boolean {
  return time < unit.slowUntil;
}

/** Com medo (Grito do Berserker): foge sozinho e não ataca nem usa habilidade. */
export function isFeared(unit: { fearUntil: number }, time: number): boolean {
  return time < unit.fearUntil;
}

/** Sendo empurrado ou puxado (Elo de ferro, Bolha, Maremoto): não anda nem age até chegar. */
export function isKnocked(unit: { knockUntil?: number }, time: number): boolean {
  return time < (unit.knockUntil ?? 0);
}

/** Atordoado, com medo ou sendo deslocado: não decide nada (não ataca, não usa habilidade, ordens esperam). */
export function isIncapacitated(unit: { stunUntil: number; fearUntil: number; knockUntil?: number }, time: number): boolean {
  return isStunned(unit, time) || isFeared(unit, time) || isKnocked(unit, time);
}

/** Envenenado (Envenenador): perde HP aos poucos e recebe menos cura. */
export function isPoisoned(unit: { poisonUntil: number }, time: number): boolean {
  return time < unit.poisonUntil;
}

/** No ar (Mergulho da Coruja): não é alvo, não leva dano e não age. */
export function isAirborne(unit: { airborneUntil: number }, time: number): boolean {
  return time < unit.airborneUntil;
}

/** Voando (Voo da Coruja): passa por cima de paredes e água, mas não ataca nem usa habilidade. */
export function isFlying(unit: { flyingUntil: number }, time: number): boolean {
  return time < unit.flyingUntil;
}

/** Preso (Raízes do Xamã): não anda nem usa deslocamento, mas ataca e usa as outras habilidades. */
export function isRooted(unit: { rootUntil: number }, time: number): boolean {
  return time < unit.rootUntil;
}

/** Habilidades que movem o próprio herói (avanço, salto, teleporte): não saem com ele preso. */
const MOBILITY_SKILLS: ReadonlySet<string> = new Set([
  "cavaleiro:Q",
  "arqueiro:W",
  "ninja:W",
  "ninja:R",
  "samurai:R",
  "princesa:W",
  "envenenador:W",
  "berserker:Q",
  "malabarista:W",
  "coruja:Q",
  "coruja:W",
  "coruja:R",
]);

export function isMobilitySkill(heroType: string, slot: SkillSlot): boolean {
  return MOBILITY_SKILLS.has(`${heroType}:${slot}`);
}

/** Motivo de não poder usar a habilidade agora, ou null se pode. `time` é MatchState.time. */
export function skillBlockedReason(hero: CasterLike, slot: SkillSlot, time: number): CastBlock | null {
  if (hero.dead) return "dead";
  if (hero.level < SKILL_UNLOCK_LEVEL[slot]) return "locked";
  if (isStunned(hero, time)) return "stunned";
  if (isFeared(hero, time)) return "feared";
  if (isKnocked(hero, time)) return "knocked";
  if (isRooted(hero, time) && isMobilitySkill(hero.heroType, slot)) return "rooted";
  if (isFlying(hero, time)) return "flying";
  if (time < skillReadyAt(hero, slot)) return "cooldown";
  if (isUltUncharged(hero, slot)) return "charge";
  if (hero.mana < baseStats(hero.heroType).skills[slot].manaCost) return "mana";
  return null;
}

/**
 * Até quando (MatchState.time) a habilidade fica bloqueada por coisas que passam sozinhas: recarga,
 * atordoar, medo, voo e, se for de deslocamento, prisão. `time` ou menos = não está bloqueada por elas.
 * null = bloqueada por algo que não passa logo (morto, nível, sem mana).
 */
export function skillBlockedUntil(hero: CasterLike, slot: SkillSlot, time: number): number | null {
  if (hero.dead || hero.level < SKILL_UNLOCK_LEVEL[slot] || isUltUncharged(hero, slot)) return null;
  if (hero.mana < baseStats(hero.heroType).skills[slot].manaCost) return null;
  let until = skillReadyAt(hero, slot);
  if (isStunned(hero, time)) until = Math.max(until, hero.stunUntil);
  if (isFeared(hero, time)) until = Math.max(until, hero.fearUntil);
  if (isKnocked(hero, time)) until = Math.max(until, hero.knockUntil);
  if (isRooted(hero, time) && isMobilitySkill(hero.heroType, slot)) until = Math.max(until, hero.rootUntil);
  if (isFlying(hero, time)) until = Math.max(until, hero.flyingUntil);
  return until;
}

/**
 * Bloqueada agora, mas solta em até `INPUT_BUFFER.castMs`: o servidor guarda o pedido e lança
 * quando der (o cliente manda em vez de avisar "em recarga").
 */
export function isCastBufferable(hero: CasterLike, slot: SkillSlot, time: number): boolean {
  const until = skillBlockedUntil(hero, slot, time);
  return until !== null && until > time && until - time <= INPUT_BUFFER.castMs;
}

/** Nome de cada habilidade, para HUD e mensagens. */
export const SKILL_NAME: Record<HeroType, Record<SkillSlot, string>> = {
  cavaleiro: { Q: "Investida", W: "Escudo", R: "Golpe sísmico" },
  maga: { Q: "Bola de fogo", W: "Geada", R: "Meteoro" },
  arqueiro: { Q: "Flecha perfurante", W: "Passo ágil", R: "Flecha do caçador" },
  monge: { Q: "Palma curativa", W: "Bênção", R: "Santuário" },
  ninja: { Q: "Shuriken", W: "Bomba de fumaça", R: "Marca da morte" },
  samurai: { Q: "Corte em arco", W: "Sede de batalha", R: "Mil cortes" },
  xama: { Q: "Raio em cadeia", W: "Raízes", R: "Tempestade" },
  princesa: { Q: "Brado real", W: "Chamado da coroa", R: "Decreto real" },
  envenenador: { Q: "Cuspe venenoso", W: "Troca de pele", R: "Erupção" },
  berserker: { Q: "Salto brutal", W: "Grito aterrorizante", R: "Fúria imortal" },
  malabarista: { Q: "Faca bumerangue", W: "Pirueta", R: "Leque de lâminas" },
  coruja: { Q: "Rasante", W: "Voo", R: "Mergulho da meia-noite" },
  carcereiro: { Q: "Açoite", W: "Elo de ferro", R: "Sentença" },
  guardia: { Q: "Jato d'água", W: "Bolha", R: "Maremoto" },
};

/** "self": usa na hora, sem mira; "point"/"direction": mira no cursor (ou no próximo toque). */
export type SkillTargeting = "self" | "point" | "direction";

export const SKILL_TARGETING: Record<HeroType, Record<SkillSlot, SkillTargeting>> = {
  cavaleiro: { Q: "direction", W: "self", R: "self" },
  maga: { Q: "point", W: "point", R: "point" },
  arqueiro: { Q: "direction", W: "direction", R: "direction" },
  monge: { Q: "point", W: "self", R: "point" },
  ninja: { Q: "direction", W: "point", R: "point" },
  samurai: { Q: "direction", W: "self", R: "direction" },
  xama: { Q: "point", W: "point", R: "point" },
  princesa: { Q: "self", W: "direction", R: "point" },
  envenenador: { Q: "direction", W: "direction", R: "self" },
  berserker: { Q: "point", W: "self", R: "self" },
  malabarista: { Q: "direction", W: "direction", R: "self" },
  coruja: { Q: "direction", W: "self", R: "point" },
  carcereiro: { Q: "direction", W: "point", R: "point" },
  guardia: { Q: "direction", W: "point", R: "direction" },
};

/** Até onde a habilidade chega (círculo da mira por toque). Habilidades em volta de si: o raio. */
export const SKILL_RANGE: Record<HeroType, Record<SkillSlot, number>> = {
  cavaleiro: { Q: SKILLS.investidaDistance, W: 0, R: SKILLS.sismoRadius },
  maga: { Q: SKILLS.fireballCastRange, W: SKILLS.geadaCastRange, R: SKILLS.meteoroCastRange },
  arqueiro: { Q: SKILLS.arrowLength, W: SKILLS.passoDistance, R: SKILLS.cacadorLength },
  monge: { Q: SKILLS.palmaCastRange, W: SKILLS.bencaoRadius, R: SKILLS.santuarioCastRange },
  ninja: { Q: SKILLS.shurikenLength, W: SKILLS.fumacaDistance, R: SKILLS.marcaCastRange },
  samurai: { Q: SKILLS.corteRange, W: 0, R: SKILLS.milCortesDistance },
  xama: { Q: SKILLS.raioCastRange, W: SKILLS.raizesCastRange, R: SKILLS.tempestadeCastRange },
  princesa: { Q: SKILLS.bradoRadius, W: SKILLS.chamadoLength, R: SKILLS.decretoCastRange },
  envenenador: { Q: SKILLS.cuspeLength, W: SKILLS.trocaDistance, R: SKILLS.erupcaoRange },
  berserker: { Q: SKILLS.saltoDistance, W: SKILLS.gritoRadius, R: 0 },
  malabarista: { Q: SKILLS.bumerangueLength, W: SKILLS.piruetaDistance, R: 0 },
  coruja: { Q: SKILLS.rasanteDistance, W: 0, R: SKILLS.mergulhoCastRange },
  carcereiro: { Q: SKILLS.acoiteRange, W: SKILLS.eloCastRange, R: SKILLS.sentencaCastRange },
  guardia: { Q: SKILLS.jatoLength, W: SKILLS.bolhaCastRange, R: SKILLS.maremotoLength },
};

/**
 * Skillshots em linha: a folga (px) que o servidor soma ao raio do alvo para contar o acerto. O
 * cliente desenha a mira com essa largura (+ o raio de um herói) para mostrar o que pega.
 */
const SKILL_LINE_PADDING: Partial<Record<string, number>> = {
  "arqueiro:Q": SKILLS.arrowWidth,
  "arqueiro:R": SKILLS.cacadorWidth,
  "ninja:Q": SKILLS.shurikenWidth,
  "princesa:W": SKILLS.chamadoWidth,
  "envenenador:Q": SKILLS.cuspeWidth,
  "malabarista:Q": SKILLS.bumerangueWidth,
  "guardia:Q": SKILLS.jatoWidth,
  "guardia:R": SKILLS.maremotoWidth,
};

export function skillLinePadding(heroType: string, slot: SkillSlot): number | undefined {
  return SKILL_LINE_PADDING[`${heroType}:${slot}`];
}

export function skillTargeting(heroType: string, slot: SkillSlot): SkillTargeting {
  return SKILL_TARGETING[heroType as HeroType]?.[slot] ?? "point";
}

export function skillName(heroType: string, slot: SkillSlot): string {
  return SKILL_NAME[heroType as HeroType]?.[slot] ?? slot;
}

/**
 * Quanto o golpe de uma habilidade demora para chegar no ponto mirado: `speed` (px/s) de quem viaja
 * desde o herói (projétil ou salto; 0 = chega na hora) e `delayMs` de quem cai depois de um tempo.
 * Só as que valem a pena antecipar; o cliente usa para mirar no toque onde o alvo vai estar.
 */
export interface SkillHitTiming {
  speed: number;
  delayMs: number;
}

const SKILL_HIT_TIMING: Partial<Record<string, SkillHitTiming>> = {
  "maga:Q": { speed: SKILLS.fireballSpeed, delayMs: 0 },
  "maga:R": { speed: 0, delayMs: SKILLS.meteoroDelaySeconds * 1000 },
  "arqueiro:Q": { speed: SKILLS.arrowSpeed, delayMs: 0 },
  "arqueiro:R": { speed: SKILLS.cacadorSpeed, delayMs: 0 },
  "ninja:Q": { speed: SKILLS.shurikenSpeed, delayMs: 0 },
  "princesa:W": { speed: SKILLS.chamadoSpeed, delayMs: 0 },
  "princesa:R": { speed: 0, delayMs: SKILLS.decretoDelaySeconds * 1000 },
  "envenenador:Q": { speed: SKILLS.cuspeSpeed, delayMs: 0 },
  "berserker:Q": { speed: SKILLS.saltoSpeed, delayMs: 0 },
  "malabarista:Q": { speed: SKILLS.bumerangueSpeed, delayMs: 0 },
  "coruja:Q": { speed: SKILLS.rasanteSpeed, delayMs: 0 },
  "coruja:R": { speed: 0, delayMs: SKILLS.mergulhoSeconds * 1000 },
  "guardia:Q": { speed: SKILLS.jatoSpeed, delayMs: 0 },
  "guardia:R": { speed: SKILLS.maremotoSpeed, delayMs: 0 },
};

export function skillHitTiming(heroType: string, slot: SkillSlot): SkillHitTiming | undefined {
  return SKILL_HIT_TIMING[`${heroType}:${slot}`];
}
