// Ondas de minions: spawn periódico e morte.

import { MINION, WAVE, minionPower, minionStats, type MinionKind, type Team } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { nextId, type World } from "../world";
import { rewardMinionKill } from "./rewards";

/** Chegou a virada: as ondas dos dois times trazem super minions. */
export function isLateWaves(matchTimeMs: number): boolean {
  return matchTimeMs >= WAVE.superForAllMinutes * 60_000;
}

/**
 * As ondas do time trazem super minions: ele já derrubou a torre interna (a segunda) do inimigo ou
 * a partida chegou à virada.
 */
export function hasSuperMinions(world: World, team: Team): boolean {
  if (isLateWaves(world.state.time)) return true;
  const enemyInner = world.state.towers.get(`inner_${team === "blue" ? "red" : "blue"}`);
  return !!enemyInner?.dead;
}

/** Ordem da onda: super minion (se tiver) e corpo a corpo na frente, à distância atrás. */
export function waveKinds(withSuper: boolean): MinionKind[] {
  return [
    ...Array<MinionKind>(withSuper ? WAVE.super : 0).fill("super"),
    ...Array<MinionKind>(WAVE.melee).fill("melee"),
    ...Array<MinionKind>(WAVE.ranged).fill("ranged"),
  ];
}

/** Espalha a onda em leque em volta do centro da lane. */
const OFFSETS = [0, -1, 1, -0.5, 0.5, 0];

export function spawnWave(world: World, team: Team): void {
  const { state } = world;
  const points = world.map.lanes[0]!.points;
  const start = team === "blue" ? points[0]! : points[points.length - 1]!;
  const dir = team === "blue" ? 1 : -1;
  // Minions mais fortes com o tempo (HP aqui; o dano fica guardado no runtime).
  const power = minionPower(state.time);
  waveKinds(hasSuperMinions(world, team)).forEach((kind, i) => {
    const stats = minionStats(kind);
    const offset = (OFFSETS[i % OFFSETS.length] ?? 0) * MINION.laneSpread;
    const m = new Minion();
    m.id = nextId(world, "m");
    m.team = team;
    m.kind = kind;
    m.lane = "mid";
    // Quem nasce depois fica um pouco atrás, na direção da própria base.
    m.x = start.x - dir * i * WAVE.spacing;
    m.y = start.y + offset;
    m.hp = m.maxHp = Math.round(stats.hp * power);
    state.minions.set(m.id, m);
    world.minions.set(m.id, { nextAttackAt: 0, repathAt: 0, laneOffset: offset, mode: "lane", power });
  });
}

/** Solta uma onda por time a cada WAVE.intervalSeconds (a primeira em WAVE.firstWaveSeconds). */
export function updateWaves(world: World): void {
  if (world.state.time < world.nextWaveAt) return;
  world.nextWaveAt += WAVE.intervalSeconds * 1000;
  if (!world.lateWavesAnnounced && isLateWaves(world.state.time)) {
    world.lateWavesAnnounced = true;
    world.events.push({ type: "lateWaves", payload: {} });
  }
  spawnWave(world, "blue");
  spawnWave(world, "red");
}

/** Minion morreu: sai do estado na hora e distribui ouro e XP. */
export function killMinion(world: World, minion: Minion, sourceId: string): void {
  minion.dead = true;
  minion.hp = 0;
  world.state.minions.delete(minion.id);
  world.minions.delete(minion.id);
  world.paths.delete(minion.id);
  rewardMinionKill(world, minion, sourceId);
}
