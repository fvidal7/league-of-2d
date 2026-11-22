import { describe, expect, it } from "vitest";
import {
  HEROES,
  MINION,
  SKILLS,
  heroAttacksPerSecond,
  levelMultiplier,
  rageLevel,
  skillBlockedReason,
  type HeroType,
  type SkillSlot,
} from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import { heroRuntime, type World } from "../world";
import { applyDamage, healHero } from "./damage";
import { createHero } from "./heroLifecycle";
import { damageMultiplier } from "./heroStats";
import { LANE } from "../testing/world";
import { applyPoison, remainingPoison } from "./poison";
import { castSkill } from "./skills";

const Y = LANE.blue.y;
const X = 1500; // meio da lane azul, longe das torres

function hero(world: World, id: string, type: HeroType, team: "blue" | "red", x: number, y = Y, level = 5) {
  const h = createHero(id, id, team, type, x, y);
  h.level = level;
  h.maxHp = Math.round(HEROES[type].hp * levelMultiplier(level));
  h.hp = h.maxHp;
  h.maxMana = Math.round(HEROES[type].mana * levelMultiplier(level));
  h.mana = h.maxMana;
  world.state.players.set(id, h);
  return h;
}

function minion(world: World, id: string, team: "blue" | "red", x: number, y = Y) {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = MINION.melee.hp;
  world.state.minions.set(id, m);
  return m;
}

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity;
  return world;
}

const power = (type: HeroType, slot: SkillSlot, level = 5) => HEROES[type].skills[slot].damage * levelMultiplier(level);

describe("Envenenador", () => {
  it(`Cuspe venenoso atravessa o minion e o 1º herói e para no ${SKILLS.cuspeMaxHeroes}º; fere na hora e envenena`, () => {
    const world = setup();
    const p = hero(world, "p", "envenenador", "blue", X);
    const m = minion(world, "m", "red", X + 100);
    const e = hero(world, "e", "cavaleiro", "red", X + 160);
    const e2 = hero(world, "e2", "maga", "red", X + 230);
    const behind = minion(world, "atras", "red", X + 290);
    expect(castSkill(world, p, "Q", { x: X + 600, y: Y })).toBe(true);
    run(world, 300);
    const hit = Math.round(power("envenenador", "Q"));
    expect(m.hp).toBe(MINION.melee.hp - hit);
    expect(e.hp).toBe(e.maxHp - hit);
    expect(e2.hp).toBe(e2.maxHp - hit);
    expect(behind.hp).toBe(MINION.melee.hp); // parou no 2º herói
    expect(world.state.projectiles.size).toBe(0);
    expect(m.poisonUntil).toBeGreaterThan(world.state.time);
    expect(e.poisonUntil).toBeGreaterThan(world.state.time);
    expect(e2.poisonUntil).toBeGreaterThan(world.state.time);

    run(world, SKILLS.cuspePoisonSeconds * 1000 + 200);
    const perTick = Math.round((SKILLS.cuspePoisonDps * levelMultiplier(5) * SKILLS.poisonTickMs) / 1000);
    const ticks = (SKILLS.cuspePoisonSeconds * 1000) / SKILLS.poisonTickMs;
    expect(m.hp).toBe(MINION.melee.hp - hit - perTick * ticks);
    expect(world.poisons.has("m")).toBe(false);
  });

  it(`Cuspe venenoso para no ${SKILLS.cuspeMaxMinions}º minion`, () => {
    const world = setup();
    const p = hero(world, "p", "envenenador", "blue", X);
    const ms = [0, 1, 2, 3].map((i) => minion(world, `m${i}`, "red", X + 80 + i * 40));
    const e = hero(world, "e", "cavaleiro", "red", X + 260);
    expect(castSkill(world, p, "Q", { x: X + 600, y: Y })).toBe(true);
    run(world, 300);
    const hit = Math.round(power("envenenador", "Q"));
    for (const m of ms.slice(0, SKILLS.cuspeMaxMinions)) expect(m.hp, m.id).toBe(MINION.melee.hp - hit);
    expect(ms[SKILLS.cuspeMaxMinions]!.hp).toBe(MINION.melee.hp);
    expect(e.hp).toBe(e.maxHp);
    expect(world.state.projectiles.size).toBe(0);
  });

  it("veneno não acumula (fica o mais forte) e corta a cura do herói enquanto dura", () => {
    const world = setup();
    hero(world, "p", "envenenador", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 300);
    applyPoison(world, e, 20, 4, "p");
    applyPoison(world, e, 10, 8, "p"); // mais fraco: ignorado
    expect(world.poisons.get("e")!.dps).toBe(20);
    expect(e.poisonUntil).toBe(world.state.time + 4000);
    applyPoison(world, e, 30, 2, "p"); // mais forte: fica no lugar, sem encurtar
    expect(world.poisons.get("e")!.dps).toBe(30);
    expect(e.poisonUntil).toBe(world.state.time + 4000);

    e.hp = e.maxHp - 200;
    expect(healHero(world, e, 100, "e")).toBe(Math.round(100 * (1 - SKILLS.woundHealReduction)));
    e.hp = e.maxHp - 400; // o veneno de 30/s tira uns 120 até acabar
    run(world, 4500);
    expect(world.poisons.has("e")).toBe(false);
    const before = e.hp;
    expect(healHero(world, e, 100, "e")).toBe(100);
    expect(e.hp).toBe(before + 100);
  });

  it("Toxina: o cuspe (ataque básico) em alvo envenenado segura o veneno", () => {
    const world = setup();
    const p = hero(world, "p", "envenenador", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 150);
    applyPoison(world, e, 20, 0.5, "p");
    p.targetId = "e";
    run(world, 300);
    expect(e.poisonUntil).toBeGreaterThanOrEqual(world.state.time + SKILLS.toxinaRenewSeconds * 1000 - 300);
  });

  it("Troca de pele: avança camuflado, deixa a casca e quem o atacava passa a bater nela", () => {
    const world = setup();
    const p = hero(world, "p", "envenenador", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X - 40);
    e.targetId = "p";
    expect(castSkill(world, p, "W", { x: X + 400, y: Y })).toBe(true);
    expect(p.hidden).toBe(true);
    expect(world.state.decoys.size).toBe(1);
    const decoy = [...world.state.decoys.values()][0]!;
    expect(decoy.x).toBe(X);
    expect(decoy.ownerId).toBe("p");
    expect(e.targetId).toBe(decoy.id);

    // O golpe do Cavaleiro estoura a casca, que solta a nuvem de veneno em cima dele.
    run(world, 600);
    expect(world.state.decoys.size).toBe(0);
    expect(world.zones.some((z) => z.kind === "nuvem")).toBe(true);
    expect(e.poisonUntil).toBeGreaterThan(world.state.time);
    expect(p.x).toBeGreaterThan(X + SKILLS.trocaDistance - 10);
    // Camuflado: nem o herói inimigo perto nem o golpe o revelam.
    expect(p.hidden).toBe(true);
    expect(p.hp).toBe(p.maxHp);

    run(world, SKILLS.trocaCamoSeconds * 1000);
    e.x = p.x - 40; // perto dele, fora do arbusto: a camuflagem acabou
    tick(world);
    expect(p.hidden).toBe(false);
  });

  it("a casca estoura sozinha no fim do tempo; atacar desfaz a camuflagem", () => {
    const world = setup();
    const p = hero(world, "p", "envenenador", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 300);
    expect(castSkill(world, p, "W", { x: X + 400, y: Y })).toBe(true);
    run(world, 400);
    expect(p.hidden).toBe(true);
    p.targetId = "e";
    run(world, 200);
    expect(p.hidden).toBe(false);

    run(world, SKILLS.cascaSeconds * 1000);
    expect(world.state.decoys.size).toBe(0);
    expect(world.zones.some((z) => z.kind === "nuvem")).toBe(true);
  });

  it("Erupção detona o veneno dos inimigos por perto e corta a cura; sem ninguém envenenado não sai", () => {
    const world = setup();
    const p = hero(world, "p", "envenenador", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 300);
    const m = minion(world, "m", "red", X + 200);
    const mana = p.mana;
    expect(castSkill(world, p, "R", p)).toBe(false);
    expect(p.mana).toBe(mana);

    applyPoison(world, e, 20, 4, "p");
    applyPoison(world, m, 20, 4, "p");
    const left = remainingPoison(world, "e");
    expect(castSkill(world, p, "R", p)).toBe(true);
    const dmg = Math.round(power("envenenador", "R") + SKILLS.erupcaoRemaining * left);
    expect(e.hp).toBe(e.maxHp - dmg);
    expect(m.hp).toBe(MINION.melee.hp - dmg);
    expect(world.poisons.size).toBe(0);
    expect(e.poisonUntil).toBeLessThanOrEqual(world.state.time);
    expect(e.woundUntil).toBe(world.state.time + SKILLS.erupcaoWoundSeconds * 1000);
  });
});

describe("Berserker", () => {
  it("Fúria: mais dano e ataques mais rápidos quanto menos HP", () => {
    const world = setup();
    const b = hero(world, "b", "berserker", "blue", X);
    expect(rageLevel(b)).toBe(0);
    expect(damageMultiplier(b, world.state.time)).toBe(1);
    b.hp = Math.round(b.maxHp * SKILLS.furiaFullHp);
    expect(rageLevel(b)).toBeCloseTo(1, 2);
    expect(damageMultiplier(b, world.state.time)).toBeCloseTo(1 + SKILLS.furiaDamage, 2);

    hero(world, "e", "cavaleiro", "red", X + 40);
    b.targetId = "e";
    tick(world);
    const rt = heroRuntime(world, "b");
    const expected = 1000 / heroAttacksPerSecond(b, SKILLS.furiaAttackSpeed * rageLevel(b));
    expect(rt.nextAttackAt - world.state.time).toBeCloseTo(expected, 0);
  });

  it("Salto brutal: cai no ponto, fere e deixa lento quem está em volta", () => {
    const world = setup();
    const b = hero(world, "b", "berserker", "blue", X);
    const e = hero(world, "e", "maga", "red", X + 200);
    const far = hero(world, "far", "maga", "red", X + 200 + SKILLS.saltoRadius + 80);
    expect(castSkill(world, b, "Q", { x: e.x, y: e.y })).toBe(true);
    run(world, 600);
    expect(world.dashes.has("b")).toBe(false);
    // Caiu em cima dele: a separação entre unidades empurra os dois um pouco.
    expect(Math.abs(b.x - (X + 200))).toBeLessThanOrEqual(24);
    expect(e.hp).toBe(e.maxHp - Math.round(power("berserker", "Q")));
    expect(e.slowUntil).toBeGreaterThan(world.state.time);
    expect(far.hp).toBe(far.maxHp);
  });

  it("Grito aterrorizante: inimigos em volta fogem, não atacam nem usam habilidade; ele fica mais rápido", () => {
    const world = setup();
    const b = hero(world, "b", "berserker", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 60);
    const m = minion(world, "m", "red", X - 60);
    e.targetId = "b";
    expect(castSkill(world, b, "W", b)).toBe(true);
    expect(skillBlockedReason(e, "Q", world.state.time)).toBe("feared");
    expect(b.rushUntil).toBe(world.state.time + SKILLS.gritoHasteSeconds * 1000);

    run(world, 800);
    // Fogem, mas devagar (fração da própria velocidade).
    expect(e.x).toBeGreaterThan(X + 100);
    expect(e.x).toBeLessThan(X + 60 + HEROES.cavaleiro.speed * 0.8 * SKILLS.fearFleeSpeed + 30);
    expect(m.x).toBeLessThan(X - 80);
    expect(b.hp).toBe(b.maxHp);
    expect(e.targetId).toBe("b"); // a ordem volta quando o medo passa
    expect(m.fearUntil).toBe(e.fearUntil - SKILLS.gritoFearSeconds * 1000 + SKILLS.gritoMinionFearSeconds * 1000);
  });

  it("Fúria imortal: o HP não cai abaixo de 1 enquanto dura", () => {
    const world = setup();
    const b = hero(world, "b", "berserker", "blue", X);
    hero(world, "e", "cavaleiro", "red", X + 300);
    expect(castSkill(world, b, "R", b)).toBe(true);
    applyDamage(world, b, 99999, "e", { type: "verdadeiro" });
    expect(b.dead).toBe(false);
    expect(b.hp).toBe(1);

    run(world, SKILLS.imortalSeconds * 1000 + 50);
    applyDamage(world, b, 10, "e", { type: "verdadeiro" });
    expect(b.dead).toBe(true);
  });
});
