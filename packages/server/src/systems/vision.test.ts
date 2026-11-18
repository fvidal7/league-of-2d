import { describe, expect, it } from "vitest";
import { BUSH, LAYOUT, TILE_SIZE, TOWER, distance, mirrorCol } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import { gameBushes } from "../grid";
import type { World } from "../world";
import { isValidTarget } from "./damage";
import { createHero } from "./heroLifecycle";
import { castSkill } from "./skills";
import { updateVision } from "./vision";

/** Centro (em px) de um arbusto do layout; `mirror` pega o espelhado, do lado vermelho. */
function bushCenter(b: (typeof LAYOUT.bushes)[number], mirror = false) {
  const left = mirror ? mirrorCol(b.right) : b.left;
  const right = mirror ? mirrorCol(b.left) : b.right;
  return { x: ((left + right + 1) / 2) * TILE_SIZE, y: ((b.top + b.bottom + 1) / 2) * TILE_SIZE };
}

/** Arbusto entre a torre interna e a externa azuis: longe das torres. */
const BETWEEN_TOWERS = LAYOUT.bushes[2]!;
const SPOT = bushCenter(BETWEEN_TOWERS);

function setup(options: { towers?: boolean } = {}) {
  const world = newWorld(options);
  world.nextRegenAt = Infinity;
  // Vermelho escondido no arbusto; azul longe dali.
  const red = createHero("r", "R", "red", "cavaleiro", SPOT.x, SPOT.y);
  const blue = createHero("b", "B", "blue", "maga", SPOT.x - 400, SPOT.y);
  world.state.players.set("r", red);
  world.state.players.set("b", blue);
  return { world, red, blue };
}

function addMinion(world: World, team: "blue" | "red", x: number, y: number): Minion {
  const m = new Minion();
  m.id = `m${world.state.minions.size}`;
  m.team = team;
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = 100;
  world.state.minions.set(m.id, m);
  return m;
}

describe("arbustos", () => {
  it("o ponto de teste está mesmo dentro de um arbusto", () => {
    expect(gameBushes.regionAt(SPOT.x, SPOT.y)).toBeGreaterThanOrEqual(0);
  });

  it("herói no arbusto fica escondido e não pode ser alvo do inimigo", () => {
    const { world, red, blue } = setup();
    updateVision(world);
    expect(red.hidden).toBe(true);
    expect(blue.hidden).toBe(false); // fora de arbusto
    expect(isValidTarget(world.state, blue, red)).toBe(false);
  });

  it("perseguir alguém que entrou no arbusto: o alvo se perde", () => {
    const { world, red, blue } = setup();
    blue.targetId = "r";
    tick(world);
    expect(blue.targetId).toBe("");
    expect(red.hp).toBe(red.maxHp);
  });

  it("inimigo no mesmo arbusto revela", () => {
    const { world, red, blue } = setup();
    // Na outra ponta do mesmo arbusto, além do raio de revelação.
    blue.x = BETWEEN_TOWERS.left * TILE_SIZE + 4;
    blue.y = SPOT.y;
    red.x = (BETWEEN_TOWERS.right + 1) * TILE_SIZE - 4;
    expect(distance(blue, red)).toBeGreaterThan(BUSH.revealRadius);
    updateVision(world);
    expect(red.hidden).toBe(false);
    // E o azul, dentro do arbusto, também fica visível para o vermelho que está nele.
    expect(blue.hidden).toBe(false);
  });

  it("herói ou minion inimigo muito perto revela; aliado não", () => {
    const { world, red, blue } = setup();
    addMinion(world, "red", SPOT.x + 20, SPOT.y + 60);
    updateVision(world);
    expect(red.hidden).toBe(true);

    blue.x = SPOT.x;
    blue.y = SPOT.y + BUSH.revealRadius - 5; // fora do arbusto, mas colado
    expect(gameBushes.regionAt(blue.x, blue.y)).toBe(-1);
    updateVision(world);
    expect(red.hidden).toBe(false);

    blue.y = SPOT.y + 400;
    addMinion(world, "blue", SPOT.x - 50, SPOT.y + 50);
    updateVision(world);
    expect(red.hidden).toBe(false);
  });

  it("atacar ou usar habilidade revela por BUSH.revealMs", () => {
    const { world, red } = setup();
    updateVision(world);
    expect(red.hidden).toBe(true);
    red.level = 3; // W libera no nível 3
    expect(castSkill(world, red, "W", red)).toBe(true); // Escudo do Cavaleiro, em volta dele
    tick(world);
    expect(red.hidden).toBe(false);
    run(world, BUSH.revealMs);
    expect(red.hidden).toBe(true);
  });

  it("torre inimiga revela quem está no alcance dela", () => {
    const { world, red, blue } = setup({ towers: true });
    blue.x = 200; // longe de tudo
    const outer = [...world.state.towers.values()].find((t) => t.team === "blue" && t.tier === "outer")!;
    // Arbusto da zona neutra abaixo da lane, na ponta mais perto da torre externa azul.
    const neutral = LAYOUT.bushes[1]!;
    red.x = neutral.left * TILE_SIZE + 4;
    red.y = neutral.top * TILE_SIZE + 4;
    expect(gameBushes.regionAt(red.x, red.y)).toBeGreaterThanOrEqual(0);
    expect(distance(outer, red)).toBeLessThanOrEqual(TOWER.range);
    updateVision(world);
    expect(red.hidden).toBe(false);

    // No centro do mesmo arbusto, já fora do alcance, ele some.
    const center = bushCenter(neutral);
    red.x = center.x;
    red.y = center.y;
    expect(distance(outer, red)).toBeGreaterThan(TOWER.range);
    updateVision(world);
    expect(red.hidden).toBe(true);
  });

  it("morto ou fora do arbusto nunca fica escondido", () => {
    const { world, red } = setup();
    red.dead = true;
    updateVision(world);
    expect(red.hidden).toBe(false);
    red.dead = false;
    red.x = 200;
    red.y = 200;
    updateVision(world);
    expect(red.hidden).toBe(false);
  });

  it("arbustos do lado vermelho são o espelho dos azuis", () => {
    const p = bushCenter(BETWEEN_TOWERS, true);
    expect(gameBushes.regionAt(p.x, p.y)).toBeGreaterThanOrEqual(0);
    expect(gameBushes.regionAt(p.x, p.y)).not.toBe(gameBushes.regionAt(SPOT.x, SPOT.y));
  });
});
