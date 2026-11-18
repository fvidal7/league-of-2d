// Tamanho das unidades (px). Usado para colisão suave, alcance até a borda de estruturas e clique.

export const HERO_RADIUS = 14;

export const MINION_RADIUS = {
  melee: 10,
  ranged: 9,
} as const;

export const TOWER_RADIUS = 22;
export const NEXUS_RADIUS = 30;

export function towerRadius(tier: string): number {
  return tier === "nexus" ? NEXUS_RADIUS : TOWER_RADIUS;
}

export function minionRadius(kind: string): number {
  return kind === "ranged" ? MINION_RADIUS.ranged : MINION_RADIUS.melee;
}

export type MinionKind = keyof typeof MINION_RADIUS;
