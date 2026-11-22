// Sinais rápidos entre aliados: confere o limite de frequência e o alvo e monta o que vai para o time.
// Não muda nada na partida. Quem entrega (só aos clientes do time) é a room.

import { pingAllowed, PING, type PingKind, type ServerEvents } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { findUnit, isHero, type World } from "../world";

/**
 * Sinal pedido por um jogador (vivo ou morto). Devolve o evento para o time dele, ou null se passou
 * do limite ou a partida não está rolando. Alvo que não existe mais, morto ou herói inimigo escondido
 * num arbusto vira só o ponto; alvo válido marca a posição dele.
 */
export function acceptPing(
  world: World,
  hero: Hero,
  cmd: { kind: PingKind; x: number; y: number; targetId: string },
): ServerEvents["ping"] | null {
  const { state } = world;
  if (state.phase !== "playing") return null;
  const recent = (world.pingTimes.get(hero.id) ?? []).filter((t) => state.time - t < PING.windowMs);
  if (!pingAllowed(recent, state.time)) return null;
  recent.push(state.time);
  world.pingTimes.set(hero.id, recent);

  const unit = findUnit(state, cmd.targetId);
  const hiddenEnemy = !!unit && isHero(state, unit) && unit.team !== hero.team && unit.hidden;
  const target = unit && !unit.dead && !hiddenEnemy ? unit : undefined;
  const at = target ?? {
    x: Math.min(Math.max(cmd.x, 0), world.grid.widthPx - 1),
    y: Math.min(Math.max(cmd.y, 0), world.grid.heightPx - 1),
  };
  return { kind: cmd.kind, heroId: hero.id, x: Math.round(at.x), y: Math.round(at.y), targetId: target?.id ?? "" };
}
