// Regras de uso da Q compartilhadas: o servidor valida com elas e o cliente usa para dar feedback.
import { HEROES, type HeroType } from "./balance";

interface CasterLike {
  heroType: string;
  dead: boolean;
  mana: number;
  qReadyAt: number;
}

export type CastBlock = "dead" | "cooldown" | "mana";

/** Motivo de não poder usar a Q agora, ou null se pode. `time` é MatchState.time. */
export function qBlockedReason(hero: CasterLike, time: number): CastBlock | null {
  if (hero.dead) return "dead";
  if (time < hero.qReadyAt) return "cooldown";
  const q = HEROES[hero.heroType as HeroType]?.q;
  if (!q || hero.mana < q.manaCost) return "mana";
  return null;
}

/** Nome da Q de cada herói, para HUD e mensagens. */
export const Q_NAME: Record<HeroType, string> = {
  cavaleiro: "Investida",
  maga: "Bola de fogo",
  arqueiro: "Flecha perfurante",
};
