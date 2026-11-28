// Resumo da partida para a tela de fim: o servidor monta a partir do registro da partida (MatchLog)
// e manda no evento `matchEnd`; o cliente mostra a tabela e os destaques.

import type { MatchEndReason, MatchLog } from "./matchLog";
import type { Team } from "./protocol";

export interface MatchSummaryPlayer {
  id: string;
  name: string;
  heroType: string;
  team: Team;
  /** Bot desde o lobby (o herói de um jogador que o bot assumiu continua de gente). */
  bot: boolean;
  /** Saiu da sala antes do fim. */
  left: boolean;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  /** Dano que entrou em heróis inimigos. */
  damageToHeroes: number;
  /** Dano que ele levou (HP e escudo). */
  damageTaken: number;
  /** Cura e escudo dados aos aliados (sem contar nele mesmo). */
  healShield: number;
  /** Últimos golpes em minions e monstros. */
  cs: number;
  /** Ouro total (na mão + preço dos itens). */
  netWorth: number;
  /** Modo gemas: gemas que pegou do chão. */
  gems: number;
  items: string[];
}

export interface MatchSummary {
  durationMs: number;
  winner: Team | "";
  endReason: MatchEndReason;
  killsBlue: number;
  killsRed: number;
  players: MatchSummaryPlayer[];
}

export function matchSummary(log: MatchLog): MatchSummary {
  return {
    durationMs: log.durationMs,
    winner: log.winner,
    endReason: log.endReason,
    killsBlue: log.killsBlue,
    killsRed: log.killsRed,
    players: log.players.map((p) => ({
      id: p.id,
      name: p.name,
      heroType: p.heroType,
      team: p.team,
      bot: p.bot,
      left: p.left,
      level: p.level,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists ?? 0,
      damageToHeroes: p.damageToHeroes,
      damageTaken: p.damageTaken,
      healShield: p.healAllies + p.shieldAllies,
      cs: p.minionKills + p.monsterKills,
      netWorth: p.netWorth,
      gems: p.gemsCollected ?? 0,
      items: [...p.items],
    })),
  };
}

/** O que a tela de fim destaca (só o melhor de cada). */
export type HighlightKind = "kills" | "damageToHeroes" | "healShield" | "netWorth" | "cs" | "gems";

export const HIGHLIGHTS: readonly { kind: HighlightKind; label: string }[] = [
  { kind: "kills", label: "Mais abates" },
  { kind: "damageToHeroes", label: "Mais dano em heróis" },
  { kind: "healShield", label: "Mais cura e escudo" },
  { kind: "netWorth", label: "Mais ouro" },
  { kind: "cs", label: "Mais minions" },
  { kind: "gems", label: "Mais gemas" },
];

export interface MatchHighlight {
  kind: HighlightKind;
  label: string;
  playerId: string;
  value: number;
}

/**
 * O melhor jogador de cada destaque. Empate: quem morreu menos e, depois, quem vem antes na lista.
 * Destaque em que ninguém passou de zero (ninguém curou, por exemplo) fica de fora.
 */
export function matchHighlights(summary: MatchSummary): MatchHighlight[] {
  const out: MatchHighlight[] = [];
  for (const { kind, label } of HIGHLIGHTS) {
    let best: MatchSummaryPlayer | undefined;
    for (const p of summary.players) {
      if (p[kind] <= 0) continue;
      if (!best || p[kind] > best[kind] || (p[kind] === best[kind] && p.deaths < best.deaths)) best = p;
    }
    if (best) out.push({ kind, label, playerId: best.id, value: best[kind] });
  }
  return out;
}
