import { describe, expect, it } from "vitest";
import {
  HEROES,
  SKILLS,
  healShieldMultiplier,
  isKnocked,
  levelMultiplier,
  skillBlockedReason,
  type HeroType,
  type SkillSlot,
} from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { LANE, newWorld, run, tick } from "../testing/world";
import { type World } from "../world";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { displace } from "./displacement";
import { castSkill } from "./skills";

// Um pouco acima do centro da lane: livre de X até a torre vermelha e além (a onda vai longe).
const Y = LANE.blue.y - 50;
const X = 1500;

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

/** Minion parado (atordoado o teste inteiro), para não andar nem bater. */
function minion(world: World, id: string, team: "blue" | "red", x: number, y = Y, hp = 2000) {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = hp;
  m.stunUntil = Infinity;
  world.state.minions.set(id, m);
  return m;
}

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity;
  world.random = () => 0.999; // sem crítico
  return world;
}

const power = (type: HeroType, slot: SkillSlot, level = 5) => HEROES[type].skills[slot].damage * levelMultiplier(level);

/** Primeiro ponto bloqueado subindo a partir de (x, y), para os testes de parede. */
function wallAbove(world: World, x: number, y: number): number {
  for (let yy = y; yy > 0; yy -= 4) if (world.grid.isBlockedAt(x, yy)) return yy;
  throw new Error("sem parede acima");
}

describe("Carcereiro", () => {
  it("Grilhões: o 3º golpe num herói prende; depois de prender, não ganha grilhão por um tempo", () => {
    const world = setup();
    const c = hero(world, "c", "carcereiro", "blue", X);
    const e = hero(world, "e", "maga", "red", X + 50);
    const hit = { type: "fisico" as const, basicAttack: true };
    applyDamage(world, e, 10, c.id, hit);
    applyDamage(world, e, 10, c.id, hit);
    expect(e.rootUntil).toBe(0);
    expect(world.shackles.get(e.id)?.stacks).toBe(2);
    applyDamage(world, e, 10, c.id, hit);
    expect(e.rootUntil).toBe(world.state.time + SKILLS.grilhoesRootSeconds * 1000);
    expect(world.events.some((ev) => ev.type === "skill" && ev.payload.kind === "grilhaoPreso")).toBe(true);
    applyDamage(world, e, 10, c.id, hit);
    expect(world.shackles.get(e.id)?.stacks).toBe(0);
    // Dano sem ser auto-ataque nem habilidade (veneno, item) não põe grilhão.
    const other = hero(world, "o", "maga", "red", X + 60, Y + 40);
    applyDamage(world, other, 10, c.id, { type: "fisico" });
    expect(world.shackles.has(other.id)).toBe(false);
  });

  it("Açoite: fere no leque à frente e cura parte do dano causado em heróis", () => {
    const world = setup();
    const c = hero(world, "c", "carcereiro", "blue", X);
    c.hp = 300;
    const e = hero(world, "e", "maga", "red", X + 150);
    const atras = minion(world, "atras", "red", X - 120);
    expect(castSkill(world, c, "Q", { x: X + 200, y: Y })).toBe(true);
    const dealt = Math.round(power("carcereiro", "Q"));
    expect(e.hp).toBe(e.maxHp - dealt);
    expect(atras.hp).toBe(atras.maxHp);
    expect(c.hp).toBe(300 + Math.round(dealt * SKILLS.acoiteHeal));
  });

  it("Elo de ferro: esticou demais, puxa o herói até o Carcereiro e atordoa", () => {
    const world = setup();
    const c = hero(world, "c", "carcereiro", "blue", X);
    const e = hero(world, "e", "maga", "red", X + 200);
    expect(castSkill(world, c, "W", { x: X + 210, y: Y })).toBe(true);
    expect(world.tethers.get(c.id)?.targetId).toBe(e.id);
    // Leva menos dano de quem está preso no elo.
    applyDamage(world, c, 100, e.id, { type: "magico" });
    expect(c.maxHp - c.hp).toBe(Math.round(100 * (1 - SKILLS.eloDamageReduction)));
    // Fugiu além do limite (teleporte): no próximo tick a corrente estica.
    e.x = X + SKILLS.eloBreakRange + 60;
    tick(world);
    expect(world.tethers.has(c.id)).toBe(false);
    expect(isKnocked(e, world.state.time)).toBe(true);
    expect(skillBlockedReason(e, "Q", world.state.time)).toBe("knocked");
    run(world, 1000);
    expect(Math.abs(e.x - (X + SKILLS.eloPullStop))).toBeLessThan(2);
    expect(e.stunUntil).toBeGreaterThan(world.state.time);
  });

  it("Elo de ferro: o tempo acabou sem esticar, o herói fica lento", () => {
    const world = setup();
    const c = hero(world, "c", "carcereiro", "blue", X);
    const e = hero(world, "e", "maga", "red", X + 100);
    expect(castSkill(world, c, "W", { x: X + 100, y: Y })).toBe(true);
    expect(e.slowUntil).toBeLessThanOrEqual(world.state.time);
    run(world, SKILLS.eloSeconds * 1000 + 100);
    expect(world.tethers.has(c.id)).toBe(false);
    expect(e.slowUntil).toBeGreaterThan(world.state.time);
    expect(e.stunUntil).toBeLessThanOrEqual(world.state.time);
  });

  it("Elo de ferro: sem herói inimigo perto da mira, não sai (nada é gasto)", () => {
    const world = setup();
    const c = hero(world, "c", "carcereiro", "blue", X);
    hero(world, "e", "maga", "red", X + SKILLS.eloCastRange + 200);
    const mana = c.mana;
    expect(castSkill(world, c, "W", { x: X + 200, y: Y })).toBe(false);
    expect(c.mana).toBe(mana);
  });

  it("Sentença: o time leva mais dano; morrendo, o Carcereiro se cura e a W volta", () => {
    const world = setup();
    const c = hero(world, "c", "carcereiro", "blue", X);
    const ally = hero(world, "a", "maga", "blue", X - 100);
    const e = hero(world, "e", "maga", "red", X + 200);
    c.hp = 200;
    c.wReadyAt = world.state.time + 10_000;
    expect(castSkill(world, c, "R", { x: X + 200, y: Y })).toBe(true);
    applyDamage(world, e, 100, ally.id, { type: "magico" });
    expect(e.maxHp - e.hp).toBe(Math.round(100 * (1 + SKILLS.sentencaDamageBonus)));
    applyDamage(world, e, 5000, ally.id, { type: "magico" });
    expect(e.dead).toBe(true);
    expect(c.hp).toBe(200 + Math.round(c.maxHp * SKILLS.sentencaHealFraction));
    expect(c.wReadyAt).toBe(world.state.time);
  });
});

describe("Guardiã das marés", () => {
  it("Jato d'água: fere o inimigo, cura o aliado no caminho e cura ela com 60%", () => {
    const world = setup();
    const g = hero(world, "g", "guardia", "blue", X);
    g.hp = 100;
    const ally = hero(world, "a", "maga", "blue", X + 150);
    ally.hp = 100;
    const e = hero(world, "e", "maga", "red", X + 350);
    expect(castSkill(world, g, "Q", { x: X + 400, y: Y })).toBe(true);
    run(world, 600);
    expect(e.hp).toBe(e.maxHp - Math.round(power("guardia", "Q")));
    const heal = SKILLS.jatoHeal * levelMultiplier(5) * healShieldMultiplier(g);
    expect(ally.hp).toBe(100 + Math.round(heal));
    // Só a cura do lançamento (o feixe não a cura de novo).
    expect(g.hp).toBe(100 + Math.round(heal * SKILLS.jatoSelfHealFraction));
  });

  it("Bolha: escudo no aliado mirado; quando quebra, empurra os inimigos em volta", () => {
    const world = setup();
    const g = hero(world, "g", "guardia", "blue", X);
    const ally = hero(world, "a", "maga", "blue", X + 300);
    const e = hero(world, "e", "samurai", "red", X + 360);
    expect(castSkill(world, g, "W", { x: X + 290, y: Y })).toBe(true);
    expect(ally.shieldHp).toBe(Math.round(power("guardia", "W") * healShieldMultiplier(g)));
    expect(world.bubbles.has(ally.id)).toBe(true);
    // Quebra o escudo: a bolha estoura no tick e o inimigo vai para longe dela.
    applyDamage(world, ally, ally.shieldHp + 20, e.id, { type: "fisico" });
    run(world, 500);
    expect(world.bubbles.has(ally.id)).toBe(false);
    expect(e.x).toBeGreaterThan(X + 360 + SKILLS.bolhaPushDistance - 10);
  });

  it("Maremoto: leva o inimigo junto até o fim da onda e o deixa lento", () => {
    const world = setup();
    const g = hero(world, "g", "guardia", "blue", X);
    const e = hero(world, "e", "maga", "red", X + 150);
    const m = minion(world, "m", "red", X + 250, Y - 40);
    expect(castSkill(world, g, "R", { x: X + 500, y: Y })).toBe(true);
    run(world, 1600);
    expect(e.hp).toBe(e.maxHp - Math.round(power("guardia", "R")));
    expect(Math.abs(e.x - (X + SKILLS.maremotoLength))).toBeLessThan(2);
    expect(Math.abs(m.x - (X + SKILLS.maremotoLength))).toBeLessThan(2);
    expect(e.slowUntil).toBeGreaterThan(world.state.time);
  });

  it("Ressaca: empurrado contra a parede fica atordoado (puxão comum não)", () => {
    const world = setup();
    const g = hero(world, "g", "guardia", "blue", X);
    const wall = wallAbove(world, X, Y);
    const e = hero(world, "e", "maga", "red", X, wall + 60);
    displace(world, e, { x: X, y: wall - 200 }, 700, { sourceId: g.id, slam: true });
    run(world, 600);
    expect(e.y).toBeGreaterThan(wall);
    expect(e.stunUntil).toBeGreaterThan(world.state.time);

    const f = hero(world, "f", "maga", "red", X + 100, wall + 60);
    displace(world, f, { x: X + 100, y: wall - 200 }, 700, { sourceId: g.id });
    run(world, 600);
    expect(f.stunUntil).toBe(0);
    expect(isKnocked(f, world.state.time)).toBe(false);
  });
});
