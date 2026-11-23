// Registro de partidas: no fim (ou quando a sala fecha com a partida rolando), uma linha JSON por
// partida em MATCHES_DIR, num arquivo por dia (AAAA-MM-DD.jsonl). É a régua do ritmo e do
// balanceamento; o formato (MatchLog) fica em shared/src/matchLog.ts.

import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  netWorth,
  type MatchEndReason,
  type MatchLog,
  type MatchLogPlayer,
  type MatchLogTimeline,
  type MatchMode,
  type Team,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { leaverSnapshot } from "./systems/leaver";
import { statsSnapshot } from "./systems/matchStats";
import type { GameEvent, World } from "./world";

/** Pasta dos registros. Padrão: `matches/` dentro do pacote do servidor (fora do git). */
export const MATCHES_DIR = path.resolve(process.env.MATCHES_DIR ?? "matches");
/** Versão do jogo gravada no registro (o passo 7.1 do plano beta troca pela versão de verdade). */
export const GAME_VERSION = process.env.GAME_VERSION ?? "dev";

/** Segundos de partida, com um décimo. */
function seconds(ms: number): number {
  return Math.round(ms / 100) / 10;
}

function playerEntry(world: World, hero: Hero, left: boolean): MatchLogPlayer {
  const rt = world.bots.get(hero.id);
  return {
    id: hero.id,
    name: hero.name,
    // O herói de um jogador que o bot assumiu continua sendo de gente.
    bot: !!rt && !rt.takeover,
    heroType: hero.heroType,
    team: hero.team as Team,
    lanePick: hero.lanePick,
    role: rt && !rt.takeover ? (rt.role ?? "") : "",
    level: hero.level,
    kills: hero.kills,
    deaths: hero.deaths,
    assists: hero.assists,
    netWorth: netWorth(hero),
    items: [...hero.items].filter((id) => id !== ""),
    potions: hero.potions,
    left,
    ...leaverSnapshot(world, hero.id),
    ...statsSnapshot(world, hero.id),
  };
}

/** Junta o que acontece na partida (pelos eventos do tick) e monta o registro no fim. */
export class MatchRecorder {
  private startedAt: Date | null = null;
  private readonly timeline: MatchLogTimeline = { towers: [], kills: [], epic: [], runes: [], lateWaves: null };
  /** Quem saiu no meio: o herói some do estado, então guardamos como estava. */
  private readonly leftPlayers = new Map<string, MatchLogPlayer>();
  private saved = false;

  constructor(
    readonly roomId: string,
    readonly mode: MatchMode = "amigos",
    readonly botDifficulty = "normal",
  ) {}

  /** A partida começou (horário real). */
  start(now: Date): void {
    this.startedAt = now;
  }

  /** Começou e ainda não foi gravada. */
  get pending(): boolean {
    return this.startedAt !== null && !this.saved;
  }

  /** Anota um evento do tick; `timeMs` = MatchState.time. */
  observe(event: GameEvent, timeMs: number): void {
    const t = seconds(timeMs);
    switch (event.type) {
      case "towerDown": {
        const { towerId, team, tier, lane } = event.payload;
        this.timeline.towers.push({ t, id: towerId, team, tier, lane });
        break;
      }
      case "kill":
        this.timeline.kills.push({
          t,
          killerId: event.payload.killerId,
          victimId: event.payload.victimId,
          ...(event.payload.assistIds.length > 0 ? { assistIds: event.payload.assistIds } : {}),
        });
        break;
      case "monster":
        if (event.payload.kind === "slain") this.timeline.epic.push({ t, team: event.payload.team });
        break;
      case "rune":
        if (event.payload.action === "taken") this.timeline.runes.push({ t, kind: event.payload.kind, team: event.payload.team });
        break;
      case "lateWaves":
        this.timeline.lateWaves ??= t;
        break;
      default:
        break;
    }
  }

  /** Um jogador saiu da sala com a partida rolando (o herói fica com o bot; guardamos como estava, por garantia). */
  playerLeft(world: World, hero: Hero): void {
    this.leftPlayers.set(hero.id, playerEntry(world, hero, true));
  }

  /** Monta o registro e marca a partida como gravada (uma vez só). */
  finish(world: World, endedAt: Date, reason: MatchEndReason): MatchLog {
    this.saved = true;
    const { state } = world;
    const startedAt = this.startedAt ?? endedAt;
    const players = [...state.players.values()].map((h) => playerEntry(world, h, this.leftPlayers.has(h.id)));
    for (const p of this.leftPlayers.values()) if (!state.players.has(p.id)) players.push(p);
    return {
      id: `${this.roomId}-${startedAt.toISOString()}`,
      version: GAME_VERSION,
      roomId: this.roomId,
      mode: this.mode,
      botDifficulty: this.botDifficulty,
      teamSize: state.teamSize,
      mapId: state.mapId,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      durationMs: Math.round(state.time),
      winner: state.winner === "blue" || state.winner === "red" ? state.winner : "",
      endReason: reason,
      killsBlue: state.killsBlue,
      killsRed: state.killsRed,
      timeline: structuredClone(this.timeline),
      players,
    };
  }
}

/** Data local do arquivo do dia: 2026-11-22. */
export function dayStamp(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Acrescenta o registro no arquivo do dia em que a partida acabou. Devolve o caminho do arquivo. */
export async function appendMatchLog(dir: string, log: MatchLog): Promise<string> {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${dayStamp(new Date(log.endedAt))}.jsonl`);
  await appendFile(file, `${JSON.stringify(log)}\n`, "utf8");
  return file;
}
