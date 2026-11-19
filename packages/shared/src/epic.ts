// Bênção do Ciclope: regras que servidor (simulação) e cliente (desenho) precisam calcular igual.

import { MONSTER } from "./balance";
import { distance, type Vec2 } from "./math";

interface BlessedLike extends Vec2 {
  team: string;
  dead: boolean;
  epicBuffUntil: number;
}

/** O minion está perto de um herói vivo do time dele com a Bênção do Ciclope (fica mais forte). */
export function isMinionEmpowered(
  minion: Vec2 & { team: string },
  heroes: Iterable<BlessedLike>,
  time: number,
): boolean {
  for (const hero of heroes) {
    if (hero.team !== minion.team || hero.dead || time >= hero.epicBuffUntil) continue;
    if (distance(hero, minion) <= MONSTER.buffMinionRadius) return true;
  }
  return false;
}
