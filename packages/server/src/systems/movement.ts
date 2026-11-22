import { CAMP_MONSTERS, PATH_CLEARANCE, isCampMonsterKind, isFlying, type CollisionGrid, type Vec2 } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import type { World } from "../world";
import { isAttackLocked } from "./combat";
import { currentSpeed } from "./status";
import { moveSpeedScale } from "./itemPassives";

/** Caminho que cada unidade móvel (herói ou minion) está seguindo. Só no servidor. */
export type PathTable = Map<string, Vec2[]>;

/**
 * Anda até `maxDist` ao longo do caminho, consumindo os pontos alcançados.
 * Altera `pos` e `path`. Devolve true quando o caminho acabou.
 */
export function advanceAlongPath(pos: Vec2, path: Vec2[], maxDist: number): boolean {
  let remaining = maxDist;
  while (path.length > 0 && remaining > 0) {
    const target = path[0]!;
    const dx = target.x - pos.x;
    const dy = target.y - pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= remaining) {
      pos.x = target.x;
      pos.y = target.y;
      remaining -= dist;
      path.shift();
    } else {
      pos.x += (dx / dist) * remaining;
      pos.y += (dy / dist) * remaining;
      remaining = 0;
    }
  }
  return path.length === 0;
}

/**
 * Move todas as unidades vivas que têm caminho: heróis, minions e monstros de acampamento
 * (atordoadas esperam com o caminho guardado). `dt` em segundos. `paused`: quem espera neste tick
 * com o caminho guardado (herói logo depois de um auto-ataque).
 */
export function updateMovement(
  state: MatchState,
  paths: PathTable,
  dt: number,
  paused?: (id: string) => boolean,
  heroSpeedScale?: (id: string) => number,
): void {
  for (const [id, path] of paths) {
    if (paused?.(id)) continue;
    const hero = state.players.get(id);
    const minion = hero ? undefined : state.minions.get(id);
    const monster = hero || minion ? undefined : state.monsters.get(id);
    const unit = hero ?? minion ?? monster;
    if (!unit || unit.dead) {
      paths.delete(id);
      continue;
    }
    let speed = 0;
    if (hero) speed = currentSpeed(state.time, hero, true) * (heroSpeedScale?.(id) ?? 1);
    else if (minion) speed = currentSpeed(state.time, minion, false);
    else if (monster && isCampMonsterKind(monster.kind)) speed = CAMP_MONSTERS[monster.kind].speed;
    if (speed <= 0) continue;
    // Trabalha numa cópia e grava uma vez só, para gerar um único patch de x/y.
    const pos = { x: unit.x, y: unit.y };
    const done = advanceAlongPath(pos, path, speed * dt);
    unit.x = pos.x;
    unit.y = pos.y;
    if (done) paths.delete(id);
  }
}

/** O ponto e os quatro pontos a `clearance` px dele (para os lados e para cima/baixo) estão livres. */
export function fits(grid: CollisionGrid, x: number, y: number, clearance: number): boolean {
  if (grid.isBlockedAt(x, y)) return false;
  if (clearance <= 0) return true;
  return (
    !grid.isBlockedAt(x + clearance, y) &&
    !grid.isBlockedAt(x - clearance, y) &&
    !grid.isBlockedAt(x, y + clearance) &&
    !grid.isBlockedAt(x, y - clearance)
  );
}

/**
 * Anda `dist` px na direção `dir` sem entrar em parede ou água. Se o passo inteiro bater,
 * tenta cada eixo separado, para o herói deslizar ao longo da parede em vez de grudar nela.
 */
export function stepWithCollision(grid: CollisionGrid, pos: Vec2, dir: Vec2, dist: number): void {
  // Já está colado na parede (empurrado por outra unidade): exige só que o centro fique livre.
  const clearance = fits(grid, pos.x, pos.y, PATH_CLEARANCE) ? PATH_CLEARANCE : 0;
  const nx = pos.x + dir.x * dist;
  const ny = pos.y + dir.y * dist;
  if (fits(grid, nx, ny, clearance)) {
    pos.x = nx;
    pos.y = ny;
  } else if (dir.x !== 0 && fits(grid, nx, pos.y, clearance)) {
    pos.x = nx;
  } else if (dir.y !== 0 && fits(grid, pos.x, ny, clearance)) {
    pos.y = ny;
  }
}

/**
 * Heróis andando pelo teclado (WASD): seguem a direção apertada enquanto ela durar.
 * Morto, atordoado, logo depois de um auto-ataque ou no meio de um deslocamento (Investida, Passo ágil) não anda, mas a direção
 * continua guardada: com a tecla ainda apertada, ele volta a andar quando puder.
 */
export function updateSteering(world: World, dt: number): void {
  const { state, grid } = world;
  for (const [id, dir] of world.steer) {
    const hero = state.players.get(id);
    if (!hero) {
      world.steer.delete(id);
      continue;
    }
    if (hero.dead || world.dashes.has(id) || isAttackLocked(world, id)) continue;
    const speed = currentSpeed(state.time, hero, true) * moveSpeedScale(world, id);
    if (speed <= 0) continue;
    const pos = { x: hero.x, y: hero.y };
    if (isFlying(hero, state.time)) {
      // Voando (Coruja): reto por cima de paredes e água, só sem sair do mapa.
      pos.x = Math.min(grid.widthPx - 1, Math.max(0, pos.x + dir.x * speed * dt));
      pos.y = Math.min(grid.heightPx - 1, Math.max(0, pos.y + dir.y * speed * dt));
    } else stepWithCollision(grid, pos, dir, speed * dt);
    if (pos.x !== hero.x) hero.x = pos.x;
    if (pos.y !== hero.y) hero.y = pos.y;
  }
}
