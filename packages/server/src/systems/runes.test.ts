import { describe, expect, it } from "vitest";
import { RUNE, RUNE_KINDS, heroMoveSpeed } from "@moba/shared";
import { newWorld, run, tick } from "../testing/world";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { nextRuneKind, updateRunes } from "./runes";
import { currentSpeed } from "./status";

/** Partida com o ponto de runa e o relógio já na hora de ela aparecer. */
function setup() {
  const world = newWorld({ runes: true });
  world.nextRegenAt = Infinity;
  const rune = world.state.runes.get("runa")!;
  world.state.time = RUNE.firstSpawnSeconds * 1000;
  return { world, state: world.state, rune };
}

describe("runas", () => {
  it("o ponto começa vazio e a primeira aparece em RUNE.firstSpawnSeconds", () => {
    const world = newWorld({ runes: true });
    const rune = world.state.runes.get("runa")!;
    expect(rune.kind).toBe("");
    run(world, 1000);
    expect(rune.kind).toBe("");
    world.state.time = RUNE.firstSpawnSeconds * 1000 - 50;
    tick(world);
    expect(RUNE_KINDS).toContain(rune.kind);
    expect(world.events.some((e) => e.type === "rune" && e.payload.action === "spawn")).toBe(true);
  });

  it("nunca sorteia o mesmo tipo duas vezes seguidas", () => {
    for (const previous of RUNE_KINDS) {
      for (const r of [0, 0.5, 0.999]) expect(nextRuneKind(previous, () => r)).not.toBe(previous);
    }
  });

  it("quem encosta pega; some do mapa e volta RUNE.respawnSeconds depois", () => {
    const { world, state, rune } = setup();
    updateRunes(world, () => 0); // velocidade
    expect(rune.kind).toBe("velocidade");
    const far = createHero("far", "Longe", "red", "cavaleiro", rune.x + 200, rune.y);
    const near = createHero("near", "Perto", "blue", "arqueiro", rune.x + 20, rune.y);
    state.players.set(far.id, far);
    state.players.set(near.id, near);
    updateRunes(world);
    expect(rune.kind).toBe("");
    expect(near.speedUntil).toBe(state.time + RUNE.speedSeconds * 1000);
    expect(far.speedUntil).toBe(0);
    const taken = world.events.find((e) => e.type === "rune" && e.payload.action === "taken");
    expect(taken?.payload).toMatchObject({ kind: "velocidade", heroId: "near" });

    state.time = rune.respawnAt - 1;
    updateRunes(world);
    expect(rune.kind).toBe("");
    state.time = rune.respawnAt;
    updateRunes(world);
    expect(rune.kind).not.toBe("");
    expect(rune.kind).not.toBe("velocidade"); // não repete
  });

  it("herói morto não pega", () => {
    const { world, state, rune } = setup();
    updateRunes(world);
    const hero = createHero("h", "H", "blue", "maga", rune.x, rune.y);
    hero.dead = true;
    state.players.set(hero.id, hero);
    updateRunes(world);
    expect(rune.kind).not.toBe("");
  });

  it("velocidade: +40% andando; some ao morrer", () => {
    const { world, state, rune } = setup();
    updateRunes(world, () => 0);
    const hero = createHero("h", "H", "blue", "maga", rune.x, rune.y);
    state.players.set(hero.id, hero);
    updateRunes(world);
    expect(currentSpeed(state.time, hero, true)).toBeCloseTo(heroMoveSpeed(hero) * (1 + RUNE.speedBonus), 5);
    applyDamage(world, hero, hero.hp + 1000, "x");
    expect(hero.speedUntil).toBe(0);
  });

  it("cura: devolve parte do HP e da mana", () => {
    const { world, state, rune } = setup();
    rune.kind = "cura";
    const hero = createHero("h", "H", "blue", "cavaleiro", rune.x, rune.y);
    hero.hp = 100;
    hero.mana = 0;
    state.players.set(hero.id, hero);
    updateRunes(world);
    expect(hero.hp).toBe(100 + Math.round(hero.maxHp * RUNE.healFraction));
    expect(hero.mana).toBeCloseTo(hero.maxMana * RUNE.healFraction, 5);
  });

  it("escudo: absorve dano por um tempo", () => {
    const { world, state, rune } = setup();
    rune.kind = "escudo";
    const hero = createHero("h", "H", "blue", "cavaleiro", rune.x, rune.y);
    state.players.set(hero.id, hero);
    updateRunes(world);
    expect(hero.shieldHp).toBe(RUNE.shieldAmount);
    applyDamage(world, hero, 100, "x");
    expect(hero.hp).toBe(hero.maxHp);
    expect(hero.shieldHp).toBe(RUNE.shieldAmount - 100);
  });
});
