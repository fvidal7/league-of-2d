import { describe, expect, it } from "vitest";
import { RUNE, RUNE_KINDS, captureProgress, heroMoveSpeed, type HeroType, type RuneKind, type Team } from "@moba/shared";
import { newWorld, run, tick, TICK } from "../testing/world";
import { applyDamage } from "./damage";
import { createHero, updateRegen } from "./heroLifecycle";
import { nextRuneKind, updateRunes } from "./runes";
import { currentSpeed } from "./status";

const CAPTURE_MS = RUNE.captureSeconds * 1000;

/** Partida com uma runa já no ponto (tipo escolhido) e o relógio na hora de ela aparecer. */
function setup(kind: RuneKind = "velocidade") {
  const world = newWorld({ runes: true });
  world.nextRegenAt = Infinity;
  const { state } = world;
  const rune = state.runes.get("runa")!;
  state.time = RUNE.firstSpawnSeconds * 1000;
  updateRunes(world, () => (RUNE_KINDS.indexOf(kind as RuneKind) + 0.5) / RUNE_KINDS.length);
  const add = (id: string, team: Team, dx = 0, heroType: HeroType = "cavaleiro") => {
    const hero = createHero(id, id, team, heroType, rune.x + dx, rune.y);
    state.players.set(id, hero);
    return hero;
  };
  return { world, state, rune, add };
}

const runeEvents = (world: ReturnType<typeof newWorld>, action: string) =>
  world.events.filter((e) => e.type === "rune" && e.payload.action === action);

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
    expect(runeEvents(world, "spawn")).toHaveLength(1);
  });

  it("nunca sorteia o mesmo tipo duas vezes seguidas", () => {
    for (const previous of RUNE_KINDS) {
      for (const r of [0, 0.5, 0.999]) expect(nextRuneKind(previous, () => r)).not.toBe(previous);
    }
  });

  it("captura depois de RUNE.captureSeconds sozinho no círculo; outra volta RUNE.respawnSeconds depois", () => {
    const { world, state, rune, add } = setup();
    add("a", "blue", RUNE.captureRadius - 10);
    run(world, CAPTURE_MS - 500);
    expect(rune.kind).toBe("velocidade");
    expect(rune.capTeam).toBe("blue");
    expect(captureProgress(rune, state.time)).toBeGreaterThan(0.8);
    expect(runeEvents(world, "capturing")).toHaveLength(1);
    run(world, 500 + TICK);
    expect(rune.kind).toBe("");
    expect(runeEvents(world, "taken")[0]?.payload).toMatchObject({ kind: "velocidade", team: "blue" });
    expect(rune.respawnAt).toBeGreaterThan(state.time + RUNE.respawnSeconds * 1000 - 2 * TICK);

    state.time = rune.respawnAt - 1;
    tick(world);
    expect(rune.kind).not.toBe("");
    expect(rune.kind).not.toBe("velocidade"); // não repete
    expect(rune.capTeam).toBe("");
  });

  it("mais aliados no círculo não aceleram", () => {
    const { world, rune, add } = setup();
    add("a", "blue");
    add("b", "blue", 20);
    add("c", "blue", -20);
    run(world, CAPTURE_MS - 500);
    expect(rune.kind).toBe("velocidade");
  });

  it("fora do círculo e morto não contam", () => {
    const { world, rune, add } = setup();
    add("longe", "blue", RUNE.captureRadius + 30);
    add("morto", "red").dead = true;
    run(world, CAPTURE_MS * 2);
    expect(rune.kind).toBe("velocidade");
    expect(rune.capTeam).toBe("");
  });

  it("com os dois times dentro o progresso pausa", () => {
    const { world, state, rune, add } = setup();
    add("a", "blue");
    run(world, 2000);
    add("b", "red", 20);
    tick(world);
    const before = captureProgress(rune, state.time);
    run(world, 3000);
    expect(captureProgress(rune, state.time)).toBeCloseTo(before, 5);
    expect(rune.capRate).toBe(0);
    expect(rune.capTeam).toBe("blue");
  });

  it("vazio, o progresso cai na mesma velocidade e zera", () => {
    const { world, state, rune, add } = setup();
    const a = add("a", "blue");
    run(world, 2000);
    const before = captureProgress(rune, state.time);
    a.x += 500;
    run(world, 1000);
    expect(captureProgress(rune, state.time)).toBeCloseTo(before - 1 / RUNE.captureSeconds, 1);
    run(world, 3000);
    expect(rune.capTeam).toBe("");
    expect(captureProgress(rune, state.time)).toBe(0);
  });

  it("o outro time sozinho zera o progresso do adversário e depois captura", () => {
    const { world, state, rune, add } = setup();
    const a = add("a", "blue");
    run(world, 2000);
    a.x += 500;
    add("b", "red");
    run(world, 1000);
    expect(rune.capTeam).toBe("blue"); // ainda caindo
    run(world, 1500);
    expect(rune.capTeam).toBe("red");
    run(world, CAPTURE_MS);
    expect(rune.kind).toBe("");
    expect(runeEvents(world, "taken")[0]?.payload).toMatchObject({ team: "red" });
    expect(state.players.get("b")!.speedUntil).toBeGreaterThan(state.time);
  });

  it("o aviso de captura sai uma vez por time a cada runa", () => {
    const { world, add } = setup();
    const a = add("a", "blue");
    for (let i = 0; i < 3; i++) {
      run(world, 500);
      a.x += 500;
      run(world, 1000);
      a.x -= 500;
    }
    expect(runeEvents(world, "capturing")).toHaveLength(1);
  });

  it("o efeito vale para o time inteiro, mortos também, e morrer não tira", () => {
    const { world, state, rune, add } = setup();
    add("a", "blue");
    const away = add("longe", "blue", 2000);
    const dead = add("morto", "blue", 2500);
    dead.dead = true;
    const enemy = add("inimigo", "red", 3000);
    run(world, CAPTURE_MS + TICK);
    expect(rune.kind).toBe("");
    for (const h of [away, dead]) expect(h.speedUntil).toBeGreaterThan(state.time + RUNE.buffSeconds * 1000 - 500);
    expect(enemy.speedUntil).toBe(0);
    applyDamage(world, away, away.hp + 1000, "x", { type: "verdadeiro" });
    expect(away.dead).toBe(true);
    expect(away.speedUntil).toBeGreaterThan(state.time);
  });

  it("velocidade: anda RUNE.speedBonus mais rápido", () => {
    const { world, state, add } = setup("velocidade");
    const hero = add("a", "blue", 0, "maga");
    run(world, CAPTURE_MS + TICK);
    expect(currentSpeed(state.time, hero, true)).toBeCloseTo(heroMoveSpeed(hero) * (1 + RUNE.speedBonus), 5);
  });

  it("cura: regenera RUNE.regenFraction do HP e da mana por segundo", () => {
    const { world, state, add } = setup("cura");
    const hero = add("a", "blue");
    run(world, CAPTURE_MS + TICK);
    expect(state.time < hero.runeRegenUntil).toBe(true);
    hero.hp = 100;
    hero.mana = 0;
    world.nextRegenAt = 0;
    updateRegen(world);
    const base = 100 + 2; // REGEN.hpPerSecond
    expect(hero.hp).toBeCloseTo(base + hero.maxHp * RUNE.regenFraction, 5);
    expect(hero.mana).toBeCloseTo(4 + hero.maxMana * RUNE.regenFraction, 5);
  });

  it("escudo: leva RUNE.damageReduction a menos de dano", () => {
    const { world, add } = setup("escudo");
    const hero = add("a", "blue");
    run(world, CAPTURE_MS + TICK);
    const hp = hero.hp;
    applyDamage(world, hero, 100, "x", { type: "verdadeiro" });
    expect(hp - hero.hp).toBe(Math.round(100 * (1 - RUNE.damageReduction)));
  });
});
