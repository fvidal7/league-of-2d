// Habilidade pedida um pouco antes de poder sair: em vez de descartar o toque (recarga acabando,
// fim de atordoar, medo ou prisão, no meio de um avanço), o servidor guarda o pedido por até
// INPUT_BUFFER.castMs e lança no primeiro tick em que der. Um pedido por herói: o mais novo vale.

import { INPUT_BUFFER, isCastBufferable, skillBlockedReason, type SkillSlot, type Vec2 } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import type { World } from "../world";
import { castSkill } from "./skills";

/** Comando `cast` de um jogador: lança agora ou guarda para daqui a pouco. Devolve true se saiu agora. */
export function requestCast(world: World, hero: Hero, slot: SkillSlot, aim: Vec2): boolean {
  const { state } = world;
  world.castBuffer.delete(hero.id);
  if (castSkill(world, hero, slot, aim)) return true;
  if (state.phase !== "playing") return false;
  // No meio de um avanço não dá para saber quando ele acaba: guarda se nada mais impede.
  const dashing = world.dashes.has(hero.id) && !skillBlockedReason(hero, slot, state.time);
  if (dashing || isCastBufferable(hero, slot, state.time)) {
    world.castBuffer.set(hero.id, { slot, aim: { x: aim.x, y: aim.y }, until: state.time + INPUT_BUFFER.castMs });
  }
  return false;
}

/** Desiste do pedido guardado (comando `stop`). */
export function clearCastBuffer(world: World, heroId: string): void {
  world.castBuffer.delete(heroId);
}

/** A cada tick: tenta lançar os pedidos guardados; vencido, morto ou fora da partida, esquece. */
export function updateCastBuffer(world: World): void {
  const { state } = world;
  for (const [id, cast] of world.castBuffer) {
    const hero = state.players.get(id);
    if (!hero || hero.dead || state.time > cast.until) {
      world.castBuffer.delete(id);
      continue;
    }
    if (castSkill(world, hero, cast.slot, cast.aim)) world.castBuffer.delete(id);
  }
}
