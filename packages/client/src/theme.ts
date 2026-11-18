import type { Team } from "@moba/shared";

export const TEAM_COLOR: Record<Team, number> = {
  blue: 0x3d8bff,
  red: 0xff4a4a,
};

export function teamColor(team: string): number {
  return team === "red" ? TEAM_COLOR.red : TEAM_COLOR.blue;
}

export const UI_FONT = "monospace";
