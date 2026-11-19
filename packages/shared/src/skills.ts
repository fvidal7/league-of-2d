// Regras de uso das habilidades compartilhadas: o servidor valida com elas e o cliente usa para dar feedback.
import { SKILLS, SKILL_UNLOCK_LEVEL, type HeroType, type SkillSlot } from "./balance";
import { baseStats } from "./heroStats";

export interface CasterLike {
  heroType: string;
  level: number;
  dead: boolean;
  mana: number;
  qReadyAt: number;
  wReadyAt: number;
  rReadyAt: number;
  stunUntil: number;
  rootUntil: number;
}

export type CastBlock = "dead" | "locked" | "stunned" | "rooted" | "cooldown" | "mana";

export function isSkillSlot(v: unknown): v is SkillSlot {
  return v === "Q" || v === "W" || v === "R";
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
]);

export function isMobilitySkill(heroType: string, slot: SkillSlot): boolean {
  return MOBILITY_SKILLS.has(`${heroType}:${slot}`);
}

/** Motivo de não poder usar a habilidade agora, ou null se pode. `time` é MatchState.time. */
export function skillBlockedReason(hero: CasterLike, slot: SkillSlot, time: number): CastBlock | null {
  if (hero.dead) return "dead";
  if (hero.level < SKILL_UNLOCK_LEVEL[slot]) return "locked";
  if (isStunned(hero, time)) return "stunned";
  if (isRooted(hero, time) && isMobilitySkill(hero.heroType, slot)) return "rooted";
  if (time < skillReadyAt(hero, slot)) return "cooldown";
  if (hero.mana < baseStats(hero.heroType).skills[slot].manaCost) return "mana";
  return null;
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
};

export function skillTargeting(heroType: string, slot: SkillSlot): SkillTargeting {
  return SKILL_TARGETING[heroType as HeroType]?.[slot] ?? "point";
}

export function skillName(heroType: string, slot: SkillSlot): string {
  return SKILL_NAME[heroType as HeroType]?.[slot] ?? slot;
}
