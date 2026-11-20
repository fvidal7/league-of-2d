import type { RuneKind, Team } from "@moba/shared";

export const TEAM_COLOR: Record<Team, number> = {
  blue: 0x3d8bff,
  red: 0xff4a4a,
};

export function teamColor(team: string): number {
  return team === "red" ? TEAM_COLOR.red : TEAM_COLOR.blue;
}

/** Cor de cada runa (brilho no chão, minimapa e aura de velocidade). */
export const RUNE_COLOR: Record<RuneKind, number> = {
  velocidade: 0xffd84a,
  cura: 0x6dff8a,
  escudo: 0x8fd8ff,
};

/** Monstros neutros (Ciclope) e a Bênção dele. */
export const NEUTRAL_COLOR = 0xc77dff;

/** Fonte pixelada do Ninja Adventure (carregada pelo @font-face do index.html antes do menu). */
export const UI_FONT = "NinjaAdventure, monospace";
