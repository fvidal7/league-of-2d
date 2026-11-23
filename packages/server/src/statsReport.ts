// Resumo dos registros de partida (MatchLog), para o `pnpm stats` (server/scripts/stats.ts):
// quanto duram as partidas, como acabam, a primeira torre e, por herói, escolhas, vitórias e médias.

import { HEROES, isHeroType, type MatchLog, type MatchLogPlayer, type Team } from "@moba/shared";
import { dayStamp } from "./matchLog";
import { formatClock } from "./reports";

export interface StatsFilter {
  /** Dia de início (AAAA-MM-DD), inclusive, pela data local em que a partida começou. */
  since?: string;
  /** Dia de fim (AAAA-MM-DD), inclusive. */
  until?: string;
  teamSize?: number;
  /** "humanos": só partidas de sala (não sim) e, por herói, só quem jogou com gente; "sim": só simulações. */
  only?: "humanos" | "sim";
}

/** Valor no percentil `p` (0 a 1) de uma lista já em ordem crescente. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]!;
}

export const average = (list: readonly number[]): number => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

export function filterLogs(logs: readonly MatchLog[], filter: StatsFilter): MatchLog[] {
  return logs.filter((log) => {
    const day = dayStamp(new Date(log.startedAt));
    if (filter.since && day < filter.since) return false;
    if (filter.until && day > filter.until) return false;
    if (filter.teamSize && log.teamSize !== filter.teamSize) return false;
    if (filter.only === "sim" && log.mode !== "sim") return false;
    if (filter.only === "humanos" && (log.mode === "sim" || log.players.every((p) => p.bot))) return false;
    return true;
  });
}

/** A partida teve um vencedor de verdade (nexus ou rendição). */
const decided = (log: MatchLog): boolean => log.winner !== "" && (log.endReason === "nexus" || log.endReason === "rendicao");

function countBy<T>(list: readonly T[], key: (item: T) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of list) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

const pct = (part: number, total: number): string => (total ? `${Math.round((100 * part) / total)}%` : "-");
const int = (n: number): string => Math.round(n).toLocaleString("pt-BR");

export interface HeroRow {
  heroType: string;
  games: number;
  /** Partidas com vencedor (a taxa de vitória conta só estas). */
  decided: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  damageToHeroes: number;
  /** Cura e escudo dados a aliados. */
  support: number;
  lastHits: number;
}

/** Médias por herói (kills, mortes, dano etc. por partida). Em ordem de mais escolhido. */
export function heroRows(logs: readonly MatchLog[], humansOnly: boolean): HeroRow[] {
  const groups = new Map<string, { log: MatchLog; player: MatchLogPlayer }[]>();
  for (const log of logs) {
    for (const player of log.players) {
      if (humansOnly && player.bot) continue;
      const list = groups.get(player.heroType) ?? [];
      list.push({ log, player });
      groups.set(player.heroType, list);
    }
  }
  const rows: HeroRow[] = [];
  for (const [heroType, list] of groups) {
    const withWinner = list.filter(({ log }) => decided(log));
    const avg = (f: (p: MatchLogPlayer) => number | undefined) => average(list.map(({ player }) => f(player) ?? 0));
    rows.push({
      heroType,
      games: list.length,
      decided: withWinner.length,
      wins: withWinner.filter(({ log, player }) => log.winner === player.team).length,
      kills: avg((p) => p.kills),
      deaths: avg((p) => p.deaths),
      assists: avg((p) => p.assists),
      damageToHeroes: avg((p) => p.damageToHeroes),
      support: avg((p) => (p.healAllies ?? 0) + (p.shieldAllies ?? 0)),
      lastHits: avg((p) => (p.minionKills ?? 0) + (p.monsterKills ?? 0)),
    });
  }
  return rows.sort((a, b) => b.games - a.games || a.heroType.localeCompare(b.heroType));
}

function heroName(heroType: string): string {
  return isHeroType(heroType) ? HEROES[heroType].displayName : heroType;
}

/** Texto do resumo, pronto para o console. */
export function statsReport(logs: readonly MatchLog[], humansOnly = false): string {
  if (logs.length === 0) return "Nenhuma partida com esses filtros.";
  const out: string[] = [];
  const formats = countBy(logs, (l) => `${l.teamSize}v${l.teamSize} ${l.mode}`);
  out.push(`Partidas: ${logs.length} (${formats.map(([k, n]) => `${k} ${n}`).join(" · ")})`);

  // Duração separada por formato: misturar 1v1 com 4v4 numa mediana só não diz nada.
  out.push("Duração das que acabaram (nexus ou rendição):");
  for (const teamSize of [...new Set(logs.map((l) => l.teamSize))].sort()) {
    const durations = logs
      .filter((l) => l.teamSize === teamSize && decided(l))
      .map((l) => l.durationMs)
      .sort((a, b) => a - b);
    const line = durations.length
      ? `mediana ${formatClock(percentile(durations, 0.5))}, p90 ${formatClock(percentile(durations, 0.9))}` +
        ` (de ${formatClock(durations[0]!)} a ${formatClock(durations[durations.length - 1]!)}, n=${durations.length})`
      : "nenhuma";
    out.push(`  ${teamSize}v${teamSize}: ${line}`);
  }

  out.push(`Motivo do fim: ${countBy(logs, (l) => l.endReason).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
  const withWinner = logs.filter(decided);
  const blueWins = withWinner.filter((l) => l.winner === "blue").length;
  out.push(`Vitórias: azul ${blueWins} × ${withWinner.length - blueWins} vermelho`);

  // Primeira torre: quando cai e se quem derrubou costuma vencer.
  const firsts = logs.flatMap((l) => {
    const first = l.timeline.towers[0];
    if (!first) return [];
    const takenBy: Team = first.team === "blue" ? "red" : "blue";
    return [{ t: first.t * 1000, won: decided(l) ? l.winner === takenBy : null }];
  });
  if (firsts.length) {
    const times = firsts.map((f) => f.t).sort((a, b) => a - b);
    const known = firsts.filter((f) => f.won !== null);
    const won = known.filter((f) => f.won).length;
    out.push(
      `Primeira torre: aos ${formatClock(percentile(times, 0.5))} (mediana, n=${firsts.length});` +
        ` quem derrubou venceu ${won} de ${known.length} (${pct(won, known.length)})`,
    );
  } else {
    out.push("Primeira torre: nenhuma caiu");
  }

  const finalPlayers = logs.flatMap((l) => l.players.filter((p) => !p.left));
  out.push(
    `No fim: nível médio ${average(finalPlayers.map((p) => p.level)).toFixed(1)},` +
      ` ouro total médio ${int(average(finalPlayers.map((p) => p.netWorth)))}`,
  );

  out.push("");
  out.push(humansOnly ? "Por herói (só jogados por gente; médias por partida):" : "Por herói (médias por partida):");
  const header = ["Herói", "Jogos", "Vitórias", "K/D/A", "Dano em heróis", "Cura+escudo", "Últ. golpes"];
  const rows = heroRows(logs, humansOnly).map((r) => [
    heroName(r.heroType),
    String(r.games),
    `${pct(r.wins, r.decided)} (${r.wins}/${r.decided})`,
    `${r.kills.toFixed(1)}/${r.deaths.toFixed(1)}/${r.assists.toFixed(1)}`,
    int(r.damageToHeroes),
    int(r.support),
    r.lastHits.toFixed(0),
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const fmt = (cells: string[]) => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join("  ");
  out.push(`  ${fmt(header)}`);
  for (const row of rows) out.push(`  ${fmt(row)}`);
  out.push("  (Vitórias contam só as partidas com vencedor.)");
  return out.join("\n");
}
