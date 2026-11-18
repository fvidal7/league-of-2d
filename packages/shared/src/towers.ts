// Regras de ordem das torres, usadas pelo servidor (dano) e pelo cliente (escudo visual).

export type TowerTier = "outer" | "inner" | "nexus";

/** Ordem em que as estruturas de um time precisam cair. */
export const TOWER_ORDER: readonly TowerTier[] = ["outer", "inner", "nexus"];

export function isTowerTier(v: unknown): v is TowerTier {
  return typeof v === "string" && (TOWER_ORDER as readonly string[]).includes(v);
}

interface TowerLike {
  team: string;
  tier: string;
  dead: boolean;
}

/** Uma estrutura fica invulnerável enquanto a anterior do mesmo time estiver de pé. */
export function isTowerInvulnerable(towers: Iterable<TowerLike>, tower: TowerLike): boolean {
  const index = TOWER_ORDER.indexOf(tower.tier as TowerTier);
  if (index <= 0) return false;
  const previous = TOWER_ORDER[index - 1];
  for (const t of towers) {
    if (t.team === tower.team && t.tier === previous && !t.dead) return true;
  }
  return false;
}
