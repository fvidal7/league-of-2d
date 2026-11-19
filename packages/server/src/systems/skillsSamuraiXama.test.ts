import { describe, expect, it } from "vitest";
import { HEROES, MINION, SKILLS, heroDamage, levelMultiplier, type HeroType, type SkillSlot } from "@moba/shared";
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

describe("Samurai", () => {
  it("Corte em arco fere os inimigos no leque à frente, não os de trás nem os longe", () => {
    const world = setup();
    const s = hero(world, "s", "samurai", "blue", X);
    const front = hero(world, "front", "maga", "red", X + 100);
    const side = minion(world, "side", "red", X + 70, Y + 50);
    const behind = hero(world, "behind", "maga", "red", X - 100);
    const far = minion(world, "far", "red", X + SKILLS.corteRange + 80);
    expect(castSkill(world, s, "Q", { x: X + 400, y: Y })).toBe(true);
    const dmg = Math.round(power("samurai", "Q"));
    expect(front.hp).toBe(front.maxHp - dmg);
    expect(side.hp).toBe(MINION.melee.hp - dmg);
    expect(behind.hp).toBe(behind.maxHp);
    expect(far.hp).toBe(MINION.melee.hp);
  });

  it("Sede de batalha cura parte do dano do auto-ataque enquanto dura", () => {
    const world = setup();
    const s = hero(world, "s", "samurai", "blue", X);
    const m = minion(world, "m", "red", X + 40);
    s.hp -= 300;
    expect(castSkill(world, s, "W", s)).toBe(true);
    expect(s.lifestealUntil).toBe(world.state.time + SKILLS.sedeSeconds * 1000);
    s.targetId = "m";
    tick(world);
    const hit = Math.round(heroDamage(s));
    expect(m.hp).toBe(MINION.melee.hp - hit);
    expect(s.hp).toBe(s.maxHp - 300 + Math.round(hit * SKILLS.sedeLifesteal));
    expect(world.events.some((ev) => ev.type === "heal" && ev.payload.targetId === "s")).toBe(true);
  });

  it("Sem a Sede de batalha o auto-ataque não cura", () => {
    const world = setup();
    const s = hero(world, "s", "samurai", "blue", X);
    minion(world, "m", "red", X + 40);
    s.hp -= 300;
    s.targetId = "m";
    tick(world);
    expect(s.hp).toBe(s.maxHp - 300);
  });

  it("Mil cortes vai até a ponta, volta ao ponto de partida e fere nas duas passadas", () => {
    const world = setup();
    const s = hero(world, "s", "samurai", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 150);
    const off = hero(world, "off", "cavaleiro", "red", X + 150, Y + 120);
    expect(castSkill(world, s, "R", { x: X + 600, y: Y })).toBe(true);
    run(world, 1000);
    expect(world.dashes.has("s")).toBe(false);
    expect(Math.abs(s.x - X)).toBeLessThanOrEqual(1);
    expect(e.hp).toBe(e.maxHp - 2 * Math.round(power("samurai", "R")));
    expect(off.hp).toBe(off.maxHp);
  });

  it("Preso pelas Raízes não usa Mil cortes, mas usa o Corte em arco", () => {
    const world = setup();
    const s = hero(world, "s", "samurai", "blue", X);
    s.rootUntil = world.state.time + 1000;
    const mana = s.mana;
    expect(castSkill(world, s, "R", { x: X + 300, y: Y })).toBe(false);
    expect(s.mana).toBe(mana);
    expect(castSkill(world, s, "Q", { x: X + 300, y: Y })).toBe(true);
  });
});

describe("Xamã do trovão", () => {
  it("Raio em cadeia acerta o alvo e salta para os próximos, mais fraco a cada salto", () => {
    const world = setup();
    const x = hero(world, "x", "xama", "blue", X);
    const first = hero(world, "first", "cavaleiro", "red", X + 300);
    const m1 = minion(world, "m1", "red", X + 450);
    const m2 = minion(world, "m2", "red", X + 600);
    const m3 = minion(world, "m3", "red", X + 1000);
    expect(castSkill(world, x, "Q", { x: X + 320, y: Y + 20 })).toBe(true);
    const p = power("xama", "Q");
    const f = SKILLS.raioJumpFalloff;
    expect(first.hp).toBe(first.maxHp - Math.round(p));
    expect(m1.hp).toBe(MINION.melee.hp - Math.round(p * f));
    expect(m2.hp).toBe(MINION.melee.hp - Math.round(p * f * f));
    expect(m3.hp).toBe(MINION.melee.hp);
    const bolts = world.events.filter((ev) => ev.type === "skill" && ev.payload.kind === "raio");
    expect(bolts).toHaveLength(1 + SKILLS.raioJumps);
    expect(bolts[0]!.payload).toMatchObject({ fromX: X, fromY: Y, x: X + 300, y: Y });
  });

  it("Raio em cadeia sem inimigo perto do ponto, ou fora do alcance, não acontece e não gasta nada", () => {
    const world = setup();
    const x = hero(world, "x", "xama", "blue", X);
    hero(world, "longe", "maga", "red", X + SKILLS.raioCastRange + 120);
    hero(world, "escondido", "maga", "red", X + 200).hidden = true;
    const mana = x.mana;
    expect(castSkill(world, x, "Q", { x: X + 200, y: Y })).toBe(false);
    expect(castSkill(world, x, "Q", { x: X + SKILLS.raioCastRange + 120, y: Y })).toBe(false);
    expect(x.mana).toBe(mana);
    expect(x.qReadyAt).toBe(0);
  });

  it("Raízes ferem e prendem: o inimigo não anda nem avança até soltar", () => {
    const world = setup();
    const x = hero(world, "x", "xama", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 300);
    expect(castSkill(world, x, "W", { x: X + 300, y: Y })).toBe(true);
    expect(e.hp).toBe(e.maxHp - Math.round(power("xama", "W")));
    expect(e.rootUntil).toBe(world.state.time + SKILLS.raizesRootSeconds * 1000);

    expect(castSkill(world, e, "Q", { x: X + 600, y: Y })).toBe(false);
    world.paths.set("e", [{ x: X + 600, y: Y }]);
    run(world, 500);
    expect(e.x).toBe(X + 300);

    run(world, SKILLS.raizesRootSeconds * 1000);
    expect(e.x).toBeGreaterThan(X + 300);
  });

  it("Tempestade fere em pulsos quem fica dentro e some no fim", () => {
    const world = setup();
    const x = hero(world, "x", "xama", "blue", X);
    const inside = hero(world, "in", "cavaleiro", "red", X + 400);
    const outside = hero(world, "out", "cavaleiro", "red", X + 400 + SKILLS.tempestadeRadius + 60);
    expect(castSkill(world, x, "R", { x: X + 400, y: Y })).toBe(true);
    run(world, SKILLS.tempestadeSeconds * 1000 + 200);
    const pulses = (SKILLS.tempestadeSeconds * 1000) / SKILLS.tempestadePulseMs;
    expect(inside.hp).toBe(inside.maxHp - pulses * Math.round(power("xama", "R")));
    expect(outside.hp).toBe(outside.maxHp);
    expect(world.zones).toHaveLength(0);
    const strikes = world.events.filter((ev) => ev.type === "skill" && ev.payload.kind === "trovao");
    expect(strikes.length).toBeGreaterThan(0);
  });
});
