// Veneno do Envenenador: dano por segundo em pulsos e cura reduzida enquanto dura (regras em SKILLS).
// O horário fica no estado (`poisonUntil`, para o cliente desenhar); a força e quem envenenou, só aqui.

import { SKILLS } from "@moba/shared";
import type { Hero, Minion } from "@moba/shared/schema";
import { isHero, type World } from "../world";
import { applyDamage } from "./damage";

type Poisonable = Hero | Minion;

/**
 * Envenena por `seconds`. Não acumula: um veneno mais fraco que o atual é ignorado; um igual ou mais
 * forte fica no lugar, sem encurtar o que já havia. Herói envenenado recebe menos cura até o fim dele.
 */
export function applyPoison(world: World, unit: Poisonable, dps: number, seconds: number, sourceId: string): void {
  if (unit.dead || dps <= 0) return;
  const now = world.state.time;
  const until = now + seconds * 1000;
  const current = world.poisons.get(unit.id);
  const active = current && now < current.until ? current : undefined;
  if (active && dps < active.dps) return;
  if (active) {
    active.dps = dps;
    active.until = Math.max(active.until, until);
    active.sourceId = sourceId;
  } else {
    world.poisons.set(unit.id, { sourceId, dps, until, nextTickAt: now + SKILLS.poisonTickMs });
  }
  syncPoison(world, unit);
}

/** Passiva Toxina: garante pelo menos `seconds` de veneno em quem já está envenenado. */
export function renewPoison(world: World, unit: Poisonable, seconds: number): void {
  const current = world.poisons.get(unit.id);
  if (!current || unit.dead || world.state.time >= current.until) return;
  current.until = Math.max(current.until, world.state.time + seconds * 1000);
  syncPoison(world, unit);
}

/** Dano de veneno que ainda falta cair (0 = não está envenenado). */
export function remainingPoison(world: World, unitId: string): number {
  const current = world.poisons.get(unitId);
  if (!current) return 0;
  return Math.max(0, (current.dps * (current.until - world.state.time)) / 1000);
}

/** Tira o veneno (Erupção detonou, ou morreu). */
export function clearPoison(world: World, unit: Poisonable): void {
  world.poisons.delete(unit.id);
  if (unit.poisonUntil > world.state.time) unit.poisonUntil = world.state.time;
}

/** Copia o fim do veneno para o estado; no herói, a cura reduzida vale até lá. */
function syncPoison(world: World, unit: Poisonable): void {
  const current = world.poisons.get(unit.id);
  if (!current) return;
  if (unit.poisonUntil !== current.until) unit.poisonUntil = current.until;
  if (isHero(world.state, unit) && unit.woundUntil < current.until) unit.woundUntil = current.until;
}

/** Pulsos de veneno: cada um causa `dps × poisonTickMs` em quem ainda está envenenado. */
export function updatePoison(world: World): void {
  const { state } = world;
  if (world.poisons.size === 0) return;
  for (const [id, poison] of world.poisons) {
    const unit = state.players.get(id) ?? state.minions.get(id);
    if (!unit || unit.dead) {
      world.poisons.delete(id);
      continue;
    }
    while (poison.nextTickAt <= state.time && poison.nextTickAt <= poison.until && !unit.dead) {
      poison.nextTickAt += SKILLS.poisonTickMs;
      applyDamage(world, unit, (poison.dps * SKILLS.poisonTickMs) / 1000, poison.sourceId, { type: "magico", tag: "veneno" });
    }
    if (state.time >= poison.until) world.poisons.delete(id);
  }
}
