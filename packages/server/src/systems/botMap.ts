// O que o bot sabe do mapa: distâncias a pé até os lugares fixos (base, runa, acampamentos, covil),
// a rota de volta para a base, onde é perigoso passar e de quais inimigos ele lembra.
// Fica separado de heroBot.ts, que decide o que fazer; aqui só se responde "por onde" e "quão longe".

import {
  BOT,
  DistanceField,
  getSpawnPoint,
  laneMap,
  towerStats,
  type CollisionGrid,
  type Team,
  type Vec2,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";
import { heroStats } from "./heroStats";

/** Campos já calculados, por grid e por ponto (os lugares são fixos: o cálculo é feito uma vez só). */
const fields = new WeakMap<CollisionGrid, Map<string, DistanceField>>();

/** Campo de distância a pé até um lugar fixo do mapa. */
export function walkField(world: World, goal: Vec2): DistanceField {
  let byGoal = fields.get(world.grid);
  if (!byGoal) {
    byGoal = new Map();
    fields.set(world.grid, byGoal);
  }
  const key = `${Math.round(goal.x)},${Math.round(goal.y)}`;
  let field = byGoal.get(key);
  if (!field) {
    field = new DistanceField(world.grid, goal);
    byGoal.set(key, field);
  }
  return field;
}

/** Campo até o ponto de nascimento do time (dentro da base). */
export function baseField(world: World, team: Team): DistanceField {
  return walkField(world, getSpawnPoint(laneMap, team));
}

/** Distância a pé de `from` até o lugar fixo `goal`. */
export function walkDistance(world: World, from: Vec2, goal: Vec2): number {
  return walkField(world, goal).at(from);
}

/** Herói inimigo que o bot conhece: à vista agora ou visto há pouco antes de sumir num arbusto. */
export interface KnownEnemy extends Vec2 {
  hero: Hero;
  /** false = escondido; x/y são de onde foi visto pela última vez. */
  visible: boolean;
}

export interface LastSeen extends Vec2 {
  at: number;
}

/**
 * Atualiza a memória do bot (chave = id do inimigo) e devolve os inimigos que ele conhece.
 * Quem está à vista entra com a posição de agora; quem sumiu num arbusto fica onde foi visto por
 * até BOT.memoryMs. Morto sai da memória.
 */
export function updateEnemyMemory(world: World, hero: Hero, seen: Map<string, LastSeen>): KnownEnemy[] {
  const now = world.state.time;
  const out: KnownEnemy[] = [];
  for (const enemy of world.state.players.values()) {
    if (enemy.team === hero.team) continue;
    if (enemy.dead) {
      seen.delete(enemy.id);
      continue;
    }
    if (!enemy.hidden) {
      seen.set(enemy.id, { x: enemy.x, y: enemy.y, at: now });
      out.push({ x: enemy.x, y: enemy.y, hero: enemy, visible: true });
      continue;
    }
    const last = seen.get(enemy.id);
    if (!last || now - last.at > BOT.memoryMs) {
      seen.delete(enemy.id);
      continue;
    }
    out.push({ x: last.x, y: last.y, hero: enemy, visible: false });
  }
  return out;
}

/** Torre inimiga viva sem minions aliados suficientes apanhando dela (a mesma conta de isUnsafe). */
export function dangerousTowers(world: World, team: Team): { x: number; y: number; radius: number }[] {
  const out: { x: number; y: number; radius: number }[] = [];
  for (const tower of world.state.towers.values()) {
    if (tower.dead || tower.team === team) continue;
    const range = towerStats(tower.tier).range;
    let tanking = 0;
    world.state.minions.forEach((m) => {
      if (!m.dead && m.team === team && Math.hypot(m.x - tower.x, m.y - tower.y) <= range) tanking++;
    });
    if (tanking < BOT.minTankers) out.push({ x: tower.x, y: tower.y, radius: range + BOT.towerDangerMargin });
  }
  return out;
}

/**
 * Custo extra de cada tile para as rotas do bot: debaixo de torre inimiga desprotegida e, se
 * `enemies` vier, perto desses heróis. `undefined` quando não há perigo nenhum (caminho normal).
 */
export function dangerCosts(world: World, hero: Hero, enemies: readonly KnownEnemy[] = []): Float64Array | undefined {
  const towers = dangerousTowers(world, hero.team as Team);
  const heroes = enemies.map((e) => ({ x: e.x, y: e.y, radius: heroStats(e.hero).range + BOT.heroDangerMargin }));
  if (towers.length === 0 && heroes.length === 0) return undefined;
  const { grid } = world;
  const s = grid.tileSize;
  const costs = new Float64Array(grid.width * grid.height);
  for (let row = 0; row < grid.height; row++) {
    for (let col = 0; col < grid.width; col++) {
      const x = (col + 0.5) * s;
      const y = (row + 0.5) * s;
      let c = 0;
      for (const t of towers) if (Math.hypot(x - t.x, y - t.y) <= t.radius) c += BOT.towerDangerCost;
      for (const h of heroes) {
        const d = Math.hypot(x - h.x, y - h.y);
        if (d < h.radius) c += BOT.heroDangerCost * (1 - d / h.radius);
      }
      costs[row * grid.width + col] = c;
    }
  }
  return costs;
}
