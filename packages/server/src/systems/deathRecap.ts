// Resumo da morte: guarda o dano que cada herói leva e, quando ele morre, soma por fonte (herói e
// habilidade, torre, tipo de minion, monstro) para mostrar na tela de morte.

import { DEATH_RECAP, type DeathRecap, type DeathRecapEntry } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { DamageTaken, HitInfo, World } from "../world";

/** Fonte do golpe e a chave que junta os golpes iguais. Quem bateu pode morrer antes da vítima: vai já resolvido. */
function describeSource(world: World, sourceId: string, hit: HitInfo): Pick<DamageTaken, "key" | "entry"> {
  const { state } = world;
  const hero = state.players.get(sourceId);
  if (hero) {
    const tag = hit.tag ?? (hit.basicAttack ? "auto" : undefined);
    return {
      key: `hero:${hero.id}:${tag ?? ""}`,
      entry: { source: "hero", id: hero.id, name: hero.name, heroType: hero.heroType, type: hit.type, ...(tag ? { tag } : {}) },
    };
  }
  if (state.towers.has(sourceId)) return { key: `tower:${sourceId}`, entry: { source: "tower", id: sourceId, type: hit.type } };
  const minion = state.minions.get(sourceId);
  if (minion) return { key: `minion:${minion.kind}`, entry: { source: "minion", id: minion.kind, type: hit.type } };
  const monster = state.monsters.get(sourceId);
  if (monster) return { key: `monster:${monster.kind}`, entry: { source: "monster", id: monster.kind, type: hit.type } };
  return { key: `other:${sourceId}`, entry: { source: "other", id: sourceId, type: hit.type } };
}

/** Guarda um golpe que entrou no herói (HP e escudo). Descarta o que já passou da janela. */
export function recordDamageTaken(world: World, target: Hero, sourceId: string, hit: HitInfo, amount: number): void {
  if (amount <= 0) return;
  const now = world.state.time;
  const since = now - DEATH_RECAP.windowSeconds * 1000;
  let log = world.damageTaken.get(target.id);
  if (!log) {
    log = [];
    world.damageTaken.set(target.id, log);
  }
  while (log.length > 0 && log[0]!.at < since) log.shift();
  log.push({ at: now, amount, ...describeSource(world, sourceId, hit) });
}

/** Junta o dano dos últimos `DEATH_RECAP.windowSeconds` por fonte, do maior para o menor, e limpa o registro. */
export function deathRecap(world: World, victim: Hero, killerId: string): DeathRecap {
  const since = world.state.time - DEATH_RECAP.windowSeconds * 1000;
  const byKey = new Map<string, DeathRecapEntry>();
  for (const taken of world.damageTaken.get(victim.id) ?? []) {
    if (taken.at < since) continue;
    const entry = byKey.get(taken.key);
    if (entry) {
      entry.amount += taken.amount;
      entry.hits += 1;
      entry.type = taken.entry.type;
    } else {
      byKey.set(taken.key, { ...taken.entry, amount: taken.amount, hits: 1 });
    }
  }
  world.damageTaken.delete(victim.id);
  const entries = [...byKey.values()].map((e) => ({ ...e, amount: Math.round(e.amount) })).filter((e) => e.amount > 0);
  entries.sort((a, b) => b.amount - a.amount);
  return { victimId: victim.id, killerId, total: entries.reduce((sum, e) => sum + e.amount, 0), entries };
}
