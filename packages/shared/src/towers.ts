// Regras de ordem das torres, usadas pelo servidor (dano) e pelo cliente (escudo visual).
import { NEXUS, TOWER } from "./balance";

export type TowerTier = "outer" | "inner" | "nexus";

/** Ordem em que as estruturas de um time precisam cair. */
export const TOWER_ORDER: readonly TowerTier[] = ["outer", "inner", "nexus"];

export function isTowerTier(v: unknown): v is TowerTier {
  return typeof v === "string" && (TOWER_ORDER as readonly string[]).includes(v);
}

/** Vida, dano, alcance e ritmo de ataque da estrutura (o nexus tem os dele). */
export function towerStats(tier: string): { hp: number; damage: number; range: number; attacksPerSecond: number } {
  return tier === "nexus" ? NEXUS : TOWER;
}

interface TowerLike {
  team: string;
  tier: string;
  lane?: string;
  dead: boolean;
}

/**
 * Uma estrutura fica invulnerável enquanto a anterior estiver de pé: a torre interna espera a
 * externa da mesma lane, e o nexus espera cair a interna de qualquer lane.
 */
export function isTowerInvulnerable(towers: Iterable<TowerLike>, tower: TowerLike): boolean {
  if (tower.tier === "inner") {
    for (const t of towers) {
      if (t.team === tower.team && t.tier === "outer" && (t.lane ?? "") === (tower.lane ?? "") && !t.dead) return true;
    }
    return false;
  }
  if (tower.tier === "nexus") {
    let inners = 0;
    for (const t of towers) {
      if (t.team !== tower.team || t.tier !== "inner") continue;
      if (t.dead) return false;
      inners++;
    }
    return inners > 0;
  }
  return false;
}

/**
 * Base exposta: o time não tem mais nenhuma torre de pé, só o nexus. O nexus dele bate menos e os
 * minions inimigos batem mais nele (`NEXUS.exposed*`).
 */
export function isBaseExposed(towers: Iterable<TowerLike>, team: string): boolean {
  let any = false;
  for (const t of towers) {
    if (t.team !== team || t.tier === "nexus") continue;
    if (!t.dead) return false;
    any = true;
  }
  return any;
}
