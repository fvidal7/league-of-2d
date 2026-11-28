// Voltar para a base (tecla B): o herói fica parado canalizando por RECALL.channelSeconds e, no fim,
// aparece na base. O fim vai para o estado como horário (`Hero.recallUntil`, 0 = não está voltando).
// Qualquer outra ordem cancela: andar, atacar, ataque-movimento, habilidade (castSkill), e também
// levar dano (applyDamage), ficar atordoado ou com medo e morrer.

import { RECALL, spawnPoint, inShopZone, isFlying, isIncapacitated, type Team } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";

/** Começa a voltar para a base. Devolve false se não pode (morto, controlado, avançando ou já na base). */
export function startRecall(world: World, hero: Hero): boolean {
  const { state } = world;
  // A arena não tem retorno: a base fica perto.
  if (state.phase !== "playing" || hero.dead || world.dashes.has(hero.id) || world.map.arena) return false;
  if (isIncapacitated(hero, state.time) || isFlying(hero, state.time) || inShopZone(world.map, hero.team, hero.x, hero.y)) return false;
  if (isRecalling(hero)) return true;
  // Para tudo o que estava fazendo; uma ordem nova depois disso cancela o retorno.
  hero.targetId = "";
  world.paths.delete(hero.id);
  world.steer.delete(hero.id);
  world.attackMoves.delete(hero.id);
  hero.recallUntil = state.time + RECALL.channelSeconds * 1000;
  return true;
}

/** Canalizando o retorno (inclui o tick em que ele termina, antes de updateRecall levar para a base). */
export function isRecalling(hero: Hero): boolean {
  return hero.recallUntil > 0;
}

export function cancelRecall(hero: Hero): void {
  hero.recallUntil = 0;
}

/**
 * Uma vez por tick, depois dos bots e do ataque-movimento (que dão ordens) e antes do movimento:
 * cancela quem recebeu outra ordem ou foi controlado e leva para a base quem terminou.
 */
export function updateRecall(world: World): void {
  const { state } = world;
  state.players.forEach((hero) => {
    if (hero.recallUntil <= 0) return;
    const busy =
      hero.dead ||
      hero.targetId !== "" ||
      world.paths.has(hero.id) ||
      world.steer.has(hero.id) ||
      world.attackMoves.has(hero.id) ||
      world.dashes.has(hero.id) ||
      isIncapacitated(hero, state.time);
    if (busy) {
      cancelRecall(hero);
      return;
    }
    if (state.time < hero.recallUntil) return;
    cancelRecall(hero);
    const from = { x: hero.x, y: hero.y };
    const spawn = spawnPoint(world.map, hero.team as Team);
    hero.x = spawn.x;
    hero.y = spawn.y;
    world.events.push({
      type: "skill",
      payload: { kind: "retorno", heroId: hero.id, x: spawn.x, y: spawn.y, radius: 0, fromX: from.x, fromY: from.y },
    });
  });
}
