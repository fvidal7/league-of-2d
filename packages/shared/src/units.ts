// Tamanho das unidades (px). Usado para colisão suave, alcance até a borda de estruturas e clique.

import { MINION } from "./balance";

export const HERO_RADIUS = 14;

export const MINION_RADIUS = {
  melee: 10,
  ranged: 9,
  super: 14,
} as const;

export const TOWER_RADIUS = 22;
export const NEXUS_RADIUS = 30;

export function towerRadius(tier: string): number {
  return tier === "nexus" ? NEXUS_RADIUS : TOWER_RADIUS;
}

export type MinionKind = keyof typeof MINION_RADIUS;

/** Tipo de minion conhecido (o que vier diferente conta como corpo a corpo). */
export function asMinionKind(kind: string): MinionKind {
  return kind === "ranged" || kind === "super" ? kind : "melee";
}

export function minionRadius(kind: string): number {
  return MINION_RADIUS[asMinionKind(kind)];
}

/** Números de combate e velocidade do minion. */
export function minionStats(kind: string): (typeof MINION)[MinionKind] {
  return MINION[asMinionKind(kind)];
}
