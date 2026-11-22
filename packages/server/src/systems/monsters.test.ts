import { describe, expect, it } from "vitest";
import { HEROES, MONSTER, NEUTRAL_TEAM } from "@moba/shared";
import { newWorld, run, tick } from "../testing/world";
import { gameGrid } from "../grid";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { castSkill } from "./skills";

/** Partida com o Ciclope já de pé e dois heróis azuis e um vermelho. */
function setup() {
  const world = newWorld({ monsters: true });
  world.nextRegenAt = Infinity; // sem regeneração nem ouro passivo atrapalhando as contas
  const { state } = world;
  const monster = state.monsters.get("ciclope")!;
  state.time = MONSTER.firstSpawnSeconds * 1000;
  tick(world); // nasce
  world.events.length = 0;
  // Heróis no chão do covil, ao alcance do Ciclope.
  const a = createHero("a", "A", "blue", "cavaleiro", monster.x - 70, monster.y);
  const b = createHero("b", "B", "blue", "maga", monster.x + 120, monster.y);
  const r = createHero("r", "R", "red", "arqueiro", monster.x, monster.y + 80);
  for (const h of [a, b, r]) state.players.set(h.id, h);
  return { world, state, monster, a, b, r };
}

describe("Ciclope (monstro épico)", () => {
  it("é neutro, começa escondido e nasce em MONSTER.firstSpawnSeconds", () => {
    const world = newWorld({ monsters: true });
    const monster = world.state.monsters.get("ciclope")!;
    expect(monster.team).toBe(NEUTRAL_TEAM);
    expect(monster.dead).toBe(true);
    run(world, 1000);
    expect(monster.dead).toBe(true);
    world.state.time = MONSTER.firstSpawnSeconds * 1000 - 50;
    tick(world);
    expect(monster.dead).toBe(false);
    expect(monster.hp).toBe(MONSTER.hp);
    expect(world.events.some((e) => e.type === "monster" && e.payload.kind === "spawn")).toBe(true);
  });

  it("bloqueia o caminho no centro do covil", () => {
    const { monster } = setup();
    expect(gameGrid.isBlockedAt(monster.x, monster.y)).toBe(true);
  });

  it("não ataca quem só passa perto", () => {
    const { world, a, r } = setup();
    run(world, 3000);
    expect(a.hp).toBe(a.maxHp);
    expect(r.hp).toBe(r.maxHp);
  });

  it("revida em quem o feriu e larga quando o herói se afasta, recuperando o HP aos poucos", () => {
    const { world, monster, a, r } = setup();
    a.targetId = monster.id;
    run(world, 2000);
    expect(monster.hp).toBeLessThan(MONSTER.hp);
    expect(monster.targetId).toBe("a");
    expect(a.hp).toBeLessThan(a.maxHp);
    expect(r.hp).toBe(r.maxHp); // o vermelho não fez nada

    // Foge para longe do covil: o Ciclope esquece e se cura, rápido mas não de uma vez.
    a.targetId = "";
    a.x = monster.x - MONSTER.leashRadius - 100;
    monster.hp = MONSTER.hp / 2;
    tick(world);
    expect(monster.targetId).toBe("");
    expect(monster.hp).toBeGreaterThan(MONSTER.hp / 2);
    expect(monster.hp).toBeLessThan(MONSTER.hp);
    run(world, 1000 / MONSTER.recoverHpFractionPerSecond);
    expect(monster.hp).toBe(MONSTER.hp);
  });

  it("esquece quem parou de bater há MONSTER.forgetSeconds", () => {
    const { world, monster, a } = setup();
    applyDamage(world, monster, 100, a.id, { type: "verdadeiro" });
    tick(world);
    expect(monster.targetId).toBe("a");
    run(world, MONSTER.forgetSeconds * 1000 + 100);
    expect(monster.targetId).toBe("");
    // Depois de esquecer, recupera aos poucos (100 de dano volta em bem menos de 1 s).
    run(world, 500);
    expect(monster.hp).toBe(MONSTER.hp);
  });

  it("golpe no chão: avisa e fere quem ficou na área depois do atraso", () => {
    const { world, monster, a, b } = setup();
    b.x = monster.x + MONSTER.slamRadius + 60; // fora da área do golpe, mas ainda brigando
    const hpB = b.hp;
    a.targetId = monster.id; // o Cavaleiro bate sem parar (e vira o alvo, por estar mais perto)
    applyDamage(world, monster, 1, b.id, { type: "verdadeiro" });
    run(world, 4000);
    applyDamage(world, monster, 1, b.id, { type: "verdadeiro" }); // a Maga cutuca de vez em quando, para não ser esquecida
    const slamWarned = () => world.events.some((e) => e.type === "skill" && e.payload.kind === "golpeAviso");
    while (!slamWarned()) tick(world);
    expect(world.state.time).toBeLessThanOrEqual(MONSTER.firstSpawnSeconds * 1000 + MONSTER.slamEverySeconds * 1000 + 200);
    const beforeSlamA = a.hp;
    run(world, MONSTER.slamDelaySeconds * 1000);
    expect(world.events.some((e) => e.type === "skill" && e.payload.kind === "golpe")).toBe(true);
    // a levou o golpe (além de algum ataque comum); b, fora da área e sem ser o alvo, nada.
    expect(a.hp).toBeLessThanOrEqual(beforeSlamA - MONSTER.slamDamage);
    expect(b.hp).toBe(hpB);
  });

  it("último golpe: ouro e XP para o time todo, Bênção para os vivos e volta depois de um tempo", () => {
    const { world, state, monster, a, b, r } = setup();
    b.dead = true;
    const goldA = a.gold;
    const goldB = b.gold;
    const goldR = r.gold;
    applyDamage(world, monster, MONSTER.hp, a.id, { type: "verdadeiro" });
    expect(monster.dead).toBe(true);
    expect(a.gold).toBe(goldA + MONSTER.goldPerHero);
    expect(b.gold).toBe(goldB + MONSTER.goldPerHero); // morto também ganha
    expect(r.gold).toBe(goldR);
    expect(a.level > 1 || a.xp > 0).toBe(true);
    expect(a.epicBuffUntil).toBe(state.time + MONSTER.buffSeconds * 1000);
    expect(b.epicBuffUntil).toBe(0);
    expect(r.epicBuffUntil).toBe(0);
    const slain = world.events.find((e) => e.type === "monster" && e.payload.kind === "slain");
    expect(slain?.payload).toMatchObject({ team: "blue", killerId: "a" });

    state.time = monster.respawnAt - 50;
    tick(world);
    expect(monster.dead).toBe(false);
    expect(monster.hp).toBe(MONSTER.hp);
  });

  it("a Bênção aumenta o dano do auto-ataque e some quando o herói morre", () => {
    const { world, state, a, r } = setup();
    r.x = a.x + 40;
    r.y = a.y;
    a.epicBuffUntil = state.time + 10_000;
    a.targetId = r.id;
    tick(world);
    expect(r.maxHp - r.hp).toBeCloseTo(HEROES.cavaleiro.damage * (1 + MONSTER.buffDamage), 5);
    applyDamage(world, a, a.hp + 1000, r.id, { type: "verdadeiro" });
    expect(a.epicBuffUntil).toBe(0);
  });

  it("morrer para o Ciclope não conta abate para o outro time", () => {
    const { world, state, monster, a } = setup();
    applyDamage(world, a, a.hp + 1000, monster.id, { type: "verdadeiro" });
    expect(a.dead).toBe(true);
    expect(state.killsRed).toBe(0);
    expect(state.killsBlue).toBe(0);
    expect(world.events.some((e) => e.type === "kill" && e.payload.killerId === monster.id)).toBe(true);
  });

  it("o aviso de derrota do Ciclope sai depois das subidas de nível", () => {
    const { world, monster, a } = setup();
    applyDamage(world, monster, MONSTER.hp, a.id, { type: "verdadeiro" });
    const types = world.events.map((e) => e.type);
    expect(types.lastIndexOf("monster")).toBeGreaterThan(types.lastIndexOf("levelUp"));
  });

  it("habilidades acertam o Ciclope", () => {
    const { world, monster, b } = setup();
    expect(castSkill(world, b, "Q", monster)).toBe(true); // Bola de fogo no centro do covil
    run(world, 1500);
    expect(monster.hp).toBeLessThan(MONSTER.hp);
  });
});
