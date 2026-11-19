import { describe, expect, it } from "vitest";
import { HERO_RADIUS, HEROES, MINION, SKILLS, levelMultiplier, type HeroType, type SkillSlot } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import { type World } from "../world";
import { createHero } from "./heroLifecycle";
import { LANE } from "./minionLifecycle";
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

/** Roda até a luz do Chamado sumir (acertou e acabou o trecho). */
function untilProjectileGone(world: World) {
  for (let i = 0; i < 40 && world.state.projectiles.size > 0; i++) tick(world);
}

describe("Princesa", () => {
  it("Brado real fere e deixa lentos os inimigos em volta e dá escudo maior por herói atingido", () => {
    const world = setup();
    const p = hero(world, "p", "princesa", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 100);
    const m = minion(world, "m", "red", X - 90);
    const far = hero(world, "far", "cavaleiro", "red", X + SKILLS.bradoRadius + 80);
    expect(castSkill(world, p, "Q", p)).toBe(true);
    const dmg = Math.round(power("princesa", "Q"));
    expect(e.hp).toBe(e.maxHp - dmg);
    expect(m.hp).toBe(MINION.melee.hp - dmg);
    expect(e.slowUntil).toBe(world.state.time + SKILLS.bradoSlowSeconds * 1000);
    expect(m.slowUntil).toBeGreaterThan(world.state.time);
    expect(far.hp).toBe(far.maxHp);
    expect(far.slowUntil).toBe(0);
    // Um herói atingido (o minion não conta).
    expect(p.shieldHp).toBe(Math.round((SKILLS.bradoShieldBase + SKILLS.bradoShieldPerHero) * levelMultiplier(5)));
  });

  it("Chamado da coroa atravessa, fere todos e leva a Princesa até o herói atingido, que fica preso", () => {
    const world = setup();
    const p = hero(world, "p", "princesa", "blue", X);
    const m = minion(world, "m", "red", X + 150);
    const e = hero(world, "e", "maga", "red", X + 300);
    expect(castSkill(world, p, "W", { x: X + 600, y: Y })).toBe(true);
    untilProjectileGone(world);
    const dmg = Math.round(power("princesa", "W"));
    expect(m.hp).toBe(MINION.melee.hp - dmg);
    expect(e.hp).toBe(e.maxHp - dmg);
    expect(e.rootUntil).toBeGreaterThan(world.state.time + SKILLS.chamadoRootSeconds * 1000 - 1);
    expect(world.dashes.has("p")).toBe(true);
    expect(p.targetId).toBe("e");

    run(world, 400);
    expect(world.dashes.has("p")).toBe(false);
    expect(Math.abs(p.x - (e.x - HERO_RADIUS * 2))).toBeLessThanOrEqual(4);
    expect(e.x).toBe(X + 300);
  });

  it("Chamado da coroa que só acerta minion fere mas não leva a Princesa a lugar nenhum", () => {
    const world = setup();
    const p = hero(world, "p", "princesa", "blue", X);
    const m = minion(world, "m", "red", X + 150);
    expect(castSkill(world, p, "W", { x: X + 600, y: Y })).toBe(true);
    untilProjectileGone(world);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(power("princesa", "W")));
    expect(world.dashes.has("p")).toBe(false);
    expect(p.x).toBe(X);
  });

  it("Presa pelas Raízes não usa o Chamado da coroa", () => {
    const world = setup();
    const p = hero(world, "p", "princesa", "blue", X);
    p.rootUntil = world.state.time + 1000;
    const mana = p.mana;
    expect(castSkill(world, p, "W", { x: X + 300, y: Y })).toBe(false);
    expect(p.mana).toBe(mana);
  });

  it("Decreto real cai depois do aviso: atordoa no centro e deixa lento no resto da área", () => {
    const world = setup();
    const p = hero(world, "p", "princesa", "blue", X);
    const center = hero(world, "center", "cavaleiro", "red", X + 400);
    const edge = hero(world, "edge", "cavaleiro", "red", X + 400 + SKILLS.decretoRadius - 10);
    expect(castSkill(world, p, "R", { x: X + 400, y: Y })).toBe(true);
    expect(center.hp).toBe(center.maxHp);

    run(world, SKILLS.decretoDelaySeconds * 1000 + 50);
    const dmg = Math.round(power("princesa", "R"));
    expect(center.hp).toBe(center.maxHp - dmg);
    expect(edge.hp).toBe(edge.maxHp - dmg);
    expect(center.stunUntil).toBeGreaterThan(world.state.time);
    expect(center.slowUntil).toBe(0);
    expect(edge.stunUntil).toBe(0);
    expect(edge.slowUntil).toBeGreaterThan(world.state.time);
    expect(world.events.some((ev) => ev.type === "skill" && ev.payload.kind === "decreto")).toBe(true);
  });
});
