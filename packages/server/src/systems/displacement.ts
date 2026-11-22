// Deslocamento: empurrões e puxões (Elo de ferro do Carcereiro, Bolha e Maremoto da Guardiã).
// A unidade é levada até um ponto, sem andar nem agir (`knockUntil`), e para no primeiro obstáculo.
// O caminho e o alvo ficam guardados e voltam a valer quando ela para, como no medo.

import { PATH_CLEARANCE, SKILLS, TICK_MS, isFlying, type Vec2 } from "@moba/shared";
import type { Hero, Minion } from "@moba/shared/schema";
import { isHero, type World } from "../world";
import { fits } from "./movement";
import { cancelRecall } from "./recall";
import { slow, stun } from "./status";

export interface DisplaceOptions {
  /** Quem deslocou (herói). */
  sourceId: string;
  /** Ressaca da Guardiã: bater em parede, água ou torre atordoa. */
  slam?: boolean;
  /** Ao parar (chegou ou bateu): atordoa e/ou deixa lento por estes segundos. */
  stunSeconds?: number;
  slowSeconds?: number;
}

/**
 * Leva `unit` até `end` a `speed` px/s. Um novo deslocamento troca o anterior. Herói no ar (Mergulho
 * da Coruja) não é deslocado; o avanço que ele fazia acaba e o retorno à base é cancelado.
 */
export function displace(world: World, unit: Hero | Minion, end: Vec2, speed: number, opts: DisplaceOptions): void {
  const { state } = world;
  if (unit.dead || speed <= 0 || state.phase !== "playing") return;
  const hero = isHero(state, unit) ? unit : undefined;
  if (hero && state.time < hero.airborneUntil) return;
  if (hero) {
    world.dashes.delete(hero.id);
    cancelRecall(hero);
  }
  const dist = Math.hypot(end.x - unit.x, end.y - unit.y);
  world.displacements.set(unit.id, {
    end: { x: end.x, y: end.y },
    speed,
    sourceId: opts.sourceId,
    slam: !!opts.slam,
    stunSeconds: opts.stunSeconds,
    slowSeconds: opts.slowSeconds,
  });
  // Previsão do fim (para o cliente e para a habilidade guardada); ao parar vira a hora exata.
  unit.knockUntil = state.time + Math.ceil((dist / speed) * 1000) + TICK_MS;
}

/** Deslocamentos em andamento: anda em passos curtos e para em parede, água ou estrutura. */
export function updateDisplacements(world: World, dt: number): void {
  const { state, grid } = world;
  if (world.displacements.size === 0) return;
  for (const [id, d] of world.displacements) {
    const unit = state.players.get(id) ?? state.minions.get(id);
    if (!unit || unit.dead || state.phase !== "playing") {
      world.displacements.delete(id);
      if (unit) unit.knockUntil = 0;
      continue;
    }
    const hero = isHero(state, unit) ? unit : undefined;
    // Voando (Coruja) passa por cima de paredes e água: só não sai do mapa.
    const flying = !!hero && isFlying(hero, state.time);
    // Já colado na parede (empurrado por outra unidade): exige só que o centro fique livre.
    const clearance = fits(grid, unit.x, unit.y, PATH_CLEARANCE) ? PATH_CLEARANCE : 0;
    const pos = { x: unit.x, y: unit.y };
    let budget = d.speed * dt;
    let blocked = false;
    while (budget > 0) {
      const dx = d.end.x - pos.x;
      const dy = d.end.y - pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.5) break;
      const step = Math.min(budget, dist, SKILLS.knockStep);
      const nx = pos.x + (dx / dist) * step;
      const ny = pos.y + (dy / dist) * step;
      const inside = nx >= 0 && ny >= 0 && nx < grid.widthPx && ny < grid.heightPx;
      if (!inside || (!flying && !fits(grid, nx, ny, clearance))) {
        blocked = true;
        break;
      }
      pos.x = nx;
      pos.y = ny;
      budget -= step;
    }
    if (pos.x !== unit.x) unit.x = pos.x;
    if (pos.y !== unit.y) unit.y = pos.y;
    const arrived = Math.hypot(d.end.x - pos.x, d.end.y - pos.y) < 0.5;
    if (!blocked && !arrived) continue;

    world.displacements.delete(id);
    unit.knockUntil = state.time;
    if (blocked && d.slam) {
      stun(world, unit, SKILLS.ressacaStunSeconds);
      world.events.push({ type: "skill", payload: { kind: "ressaca", heroId: d.sourceId, x: pos.x, y: pos.y, radius: 0, targetId: id } });
    }
    if (d.stunSeconds) stun(world, unit, d.stunSeconds);
    if (d.slowSeconds) slow(world, unit, d.slowSeconds);
  }
}

/** Está sendo deslocado agora? */
export function isDisplaced(world: World, id: string): boolean {
  return world.displacements.has(id);
}
