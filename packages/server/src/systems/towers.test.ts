import { describe, expect, it } from "vitest";
import { GOLD, NEXUS, TOWER } from "@moba/shared";
import type { Tower } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { applyDamage, isValidTarget } from "./damage";
import { createHero } from "./heroLifecycle";

function tower(world: World, id: string): Tower {
  const t = world.state.towers.get(id);
  if (!t) throw new Error(`torre ${id} não existe`);
  return t;
}

function setup() {
  const world = newWorld({ towers: true });
  const outer = tower(world, "outer_red");
  return { world, state: world.state, outer };
}

describe("estruturas", () => {
  it("o mapa cria 2 torres e 1 nexus por time com a vida certa", () => {
    const { state } = setup();
    expect(state.towers.size).toBe(6);
    expect(tower({ state } as World, "nexus_blue").maxHp).toBe(NEXUS.hp);
    expect(tower({ state } as World, "inner_red").maxHp).toBe(TOWER.hp);
  });

  it("torre interna e nexus ficam invulneráveis até a anterior cair", () => {
    const { world, state, outer } = setup();
    const inner = tower(world, "inner_red");
    const nexus = tower(world, "nexus_red");
    const hero = createHero("a", "A", "blue", "cavaleiro", 0, 0);
    state.players.set("a", hero);

    expect(isValidTarget(state, hero, inner)).toBe(false);
    applyDamage(world, inner, 500, "a", { type: "verdadeiro" });
    expect(inner.hp).toBe(TOWER.hp);

    applyDamage(world, outer, TOWER.hp, "a", { type: "verdadeiro" });
    expect(outer.dead).toBe(true);
    expect(isValidTarget(state, hero, inner)).toBe(true);
    expect(isValidTarget(state, hero, nexus)).toBe(false);
  });

  it("derrubar torre dá ouro a cada herói do time que derrubou", () => {
    const { world, state, outer } = setup();
    const a = createHero("a", "A", "blue", "cavaleiro", 0, 0);
    const b = createHero("b", "B", "blue", "maga", 0, 0);
    const c = createHero("c", "C", "red", "maga", 0, 0);
    [a, b, c].forEach((h) => state.players.set(h.id, h));
    applyDamage(world, outer, TOWER.hp, "a", { type: "verdadeiro" });
    expect([a.gold, b.gold, c.gold]).toEqual([GOLD.towerPerTeamMember, GOLD.towerPerTeamMember, 0]);
  });

  it("nexus destruído encerra a partida com o vencedor certo e congela tudo", () => {
    const { world, state } = setup();
    applyDamage(world, tower(world, "outer_red"), TOWER.hp, "x", { type: "verdadeiro" });
    applyDamage(world, tower(world, "inner_red"), TOWER.hp, "x", { type: "verdadeiro" });
    applyDamage(world, tower(world, "nexus_red"), NEXUS.hp, "x", { type: "verdadeiro" });
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe("blue");
    const time = state.time;
    tick(world);
    expect(state.time).toBe(time);
  });
});

describe("IA da torre", () => {
  it("atira num herói inimigo no alcance, 1 vez por segundo", () => {
    const { world, state, outer } = setup();
    world.nextRegenAt = Infinity;
    const hero = createHero("a", "A", "blue", "cavaleiro", outer.x - 150, outer.y);
    state.players.set("a", hero);
    tick(world);
    expect(outer.targetId).toBe("a");
    run(world, 1000);
    expect(hero.hp).toBe(hero.maxHp - TOWER.damage);
    run(world, 1000);
    expect(hero.hp).toBe(hero.maxHp - 2 * TOWER.damage);
  });

  it("ignora quem está fora do alcance", () => {
    const { world, state, outer } = setup();
    const far = createHero("a", "A", "blue", "cavaleiro", outer.x - TOWER.range - 20, outer.y);
    state.players.set("a", far);
    run(world, 2000);
    expect(outer.targetId).toBe("");
    expect(state.projectiles.size).toBe(0);
  });

  it("o nexus atira com as regras das torres, mais forte e com alcance próprio", () => {
    const { world, state } = setup();
    const nexus = tower(world, "nexus_red");
    const near = createHero("b", "B", "blue", "cavaleiro", nexus.x - NEXUS.range + 10, nexus.y);
    const far = createHero("c", "C", "blue", "cavaleiro", nexus.x - NEXUS.range - 20, nexus.y + 40);
    state.players.set("b", near);
    state.players.set("c", far);
    tick(world);
    expect(nexus.targetId).toBe("b");
    run(world, 1000);
    // Um tiro do nexus (a regeneração passiva pode devolver um pouquinho).
    expect(near.maxHp - near.hp).toBeGreaterThan(NEXUS.damage - 5);
    expect(near.maxHp - near.hp).toBeLessThanOrEqual(NEXUS.damage);
    expect(far.hp).toBe(far.maxHp);
  });

  it("troca para o herói que atacou um aliado dentro do alcance", () => {
    const { world, state, outer } = setup();
    const tank = createHero("tank", "Tank", "blue", "cavaleiro", outer.x - 100, outer.y);
    const ally = createHero("ally", "Aliado", "red", "maga", outer.x - 150, outer.y + 40);
    const diver = createHero("diver", "Mergulhador", "blue", "cavaleiro", outer.x - 190, outer.y + 40);
    [tank, ally, diver].forEach((h) => state.players.set(h.id, h));

    tick(world);
    expect(outer.targetId).toBe("tank"); // o mais próximo

    diver.targetId = "ally";
    run(world, 200);
    expect(outer.targetId).toBe("diver");
  });

  it("mantém o alvo atual enquanto ele continuar no alcance", () => {
    const { world, state, outer } = setup();
    const first = createHero("a", "A", "blue", "cavaleiro", outer.x - 200, outer.y);
    state.players.set("a", first);
    tick(world);
    const closer = createHero("b", "B", "blue", "cavaleiro", outer.x - 60, outer.y);
    state.players.set("b", closer);
    run(world, 500);
    expect(outer.targetId).toBe("a");
  });
});
