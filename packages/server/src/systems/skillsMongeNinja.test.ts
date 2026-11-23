import { describe, expect, it } from "vitest";
import { HEROES, MINION, SKILLS, heroDamage, levelMultiplier, type HeroType, type SkillSlot } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import { type World } from "../world";
import { createHero } from "./heroLifecycle";
import { LANE } from "../testing/world";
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

describe("Monge", () => {
  it("Palma curativa cura aliados na área e fere inimigos nela", () => {
    const world = setup();
    const mo = hero(world, "mo", "monge", "blue", X);
    const ally = hero(world, "ally", "cavaleiro", "blue", X + 300);
    const far = hero(world, "far", "cavaleiro", "blue", X + 300 + SKILLS.palmaRadius + 60);
    const enemy = hero(world, "enemy", "maga", "red", X + 330);
    ally.hp -= 200;
    far.hp -= 200;
    expect(castSkill(world, mo, "Q", { x: X + 300, y: Y })).toBe(true);
    expect(ally.hp).toBe(ally.maxHp - 200 + Math.round(power("monge", "Q")));
    expect(far.hp).toBe(far.maxHp - 200);
    expect(enemy.hp).toBe(enemy.maxHp - Math.round(power("monge", "Q") * SKILLS.palmaDamageFraction));
    expect(world.events.some((ev) => ev.type === "heal" && ev.payload.targetId === "ally")).toBe(true);
  });

  it("Palma não passa do HP máximo e não gera evento em quem está cheio", () => {
    const world = setup();
    const mo = hero(world, "mo", "monge", "blue", X);
    mo.hp -= 30;
    castSkill(world, mo, "Q", mo);
    expect(mo.hp).toBe(mo.maxHp);
    const heals = world.events.filter((ev) => ev.type === "heal");
    expect(heals).toHaveLength(1);
    expect(heals[0]!.payload).toMatchObject({ targetId: "mo", amount: 30 });
  });

  it("Bênção dá escudo nele e nos aliados próximos, não nos longe nem nos inimigos", () => {
    const world = setup();
    const mo = hero(world, "mo", "monge", "blue", X);
    const near = hero(world, "near", "arqueiro", "blue", X + 150);
    const far = hero(world, "far", "arqueiro", "blue", X + SKILLS.bencaoRadius + 80);
    const enemy = hero(world, "enemy", "arqueiro", "red", X - 100);
    expect(castSkill(world, mo, "W", mo)).toBe(true);
    const shield = Math.round(power("monge", "W"));
    expect(mo.shieldHp).toBe(shield);
    expect(near.shieldHp).toBe(shield);
    expect(far.shieldHp).toBe(0);
    expect(enemy.shieldHp).toBe(0);
  });

  it("Santuário cura aliados em pulsos, deixa inimigos lentos e some no fim", () => {
    const world = setup();
    const mo = hero(world, "mo", "monge", "blue", X);
    const ally = hero(world, "ally", "cavaleiro", "blue", X + 300);
    const enemy = hero(world, "enemy", "cavaleiro", "red", X + 340);
    ally.hp -= 400;
    expect(castSkill(world, mo, "R", { x: X + 300, y: Y })).toBe(true);
    tick(world);
    expect(enemy.slowUntil).toBeGreaterThan(world.state.time);

    run(world, SKILLS.santuarioSeconds * 1000 + 200);
    const pulses = (SKILLS.santuarioSeconds * 1000) / SKILLS.santuarioPulseMs;
    const perPulse = Math.round((power("monge", "R") * SKILLS.santuarioPulseMs) / 1000);
    expect(ally.hp).toBe(ally.maxHp - 400 + pulses * perPulse);
    expect(world.zones).toHaveLength(0);
    expect(enemy.slowUntil).toBeLessThan(world.state.time);
  });
});

describe("Ninja sombrio", () => {
  it("Shuriken para no primeiro inimigo do caminho", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X);
    const m = minion(world, "m", "red", X + 150);
    const h = hero(world, "h", "maga", "red", X + 300);
    expect(castSkill(world, n, "Q", { x: X + 500, y: Y })).toBe(true);
    run(world, 800);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(power("ninja", "Q")));
    expect(h.hp).toBe(h.maxHp);
    expect(world.state.projectiles.size).toBe(0);
  });

  it("Bomba de fumaça teleporta na hora até o ponto, limitada ao alcance", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X);
    expect(castSkill(world, n, "W", { x: X + 100, y: Y })).toBe(true);
    expect(n.x).toBe(X + 100);

    const world2 = setup();
    const n2 = hero(world2, "n", "ninja", "blue", X);
    castSkill(world2, n2, "W", { x: X + 900, y: Y });
    expect(Math.abs(n2.x - (X + SKILLS.fumacaDistance))).toBeLessThanOrEqual(4);
  });

  it("Depois da fumaça, só o próximo ataque básico causa o dano extra", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X);
    const m = minion(world, "m", "red", X + 140);
    castSkill(world, n, "W", { x: X + 100, y: Y });
    n.targetId = "m";
    tick(world);
    const basic = heroDamage(n);
    const first = Math.round(basic + power("ninja", "W"));
    expect(m.hp).toBe(MINION.melee.hp - first);
    run(world, 1000);
    expect(m.hp).toBe(MINION.melee.hp - first - Math.round(basic));
  });

  it("Marca da morte aparece atrás do herói mirado e fere mais quanto menos vida ele tiver", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 300);
    e.hp -= 200;
    expect(castSkill(world, n, "R", { x: X + 320, y: Y + 30 })).toBe(true);
    // Primeiro só a marca: todos veem quem foi marcado e de onde vem.
    expect(e.hp).toBe(e.maxHp - 200);
    expect(world.events.some((ev) => ev.type === "skill" && ev.payload.kind === "marcaAviso" && ev.payload.targetId === "e")).toBe(true);
    run(world, SKILLS.marcaWindupSeconds * 1000 - 100);
    expect(e.hp).toBe(e.maxHp - 200);
    expect(n.x).toBe(X);
    world.events.length = 0;
    run(world, 150);
    // O golpe (depois dele o Ninja continua batendo, então confere pelo evento).
    const damage = Math.round(power("ninja", "R") + 200 * SKILLS.marcaMissingHpFraction);
    const hits = world.events.filter((ev) => ev.type === "hit" && ev.payload.targetId === "e").map((ev) => ev.payload);
    expect(hits[0]).toMatchObject({ sourceId: "n", amount: damage });
    expect(n.x).toBeGreaterThan(e.x);
    expect(n.targetId).toBe("e");
  });

  it("Marca da morte: atordoar o Ninja antes do golpe cancela, e a recarga fica", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 300);
    expect(castSkill(world, n, "R", { x: X + 300, y: Y })).toBe(true);
    n.stunUntil = world.state.time + 1000;
    run(world, SKILLS.marcaWindupSeconds * 1000 + 200);
    expect(e.hp).toBe(e.maxHp);
    expect(n.x).toBe(X);
    expect(n.rReadyAt).toBeGreaterThan(world.state.time);
    expect(world.dashes.has("n")).toBe(false);
  });

  it("Marca da morte sem herói perto do ponto, ou fora do alcance, não acontece e não gasta nada", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X);
    hero(world, "longe", "maga", "red", X + SKILLS.marcaCastRange + 100);
    hero(world, "aliado", "maga", "blue", X + 200);
    const mana = n.mana;
    expect(castSkill(world, n, "R", { x: X + 200, y: Y })).toBe(false);
    expect(castSkill(world, n, "R", { x: X + SKILLS.marcaCastRange + 100, y: Y })).toBe(false);
    expect(n.mana).toBe(mana);
    expect(n.rReadyAt).toBe(0);
  });
});
