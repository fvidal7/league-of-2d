import { describe, expect, it } from "vitest";
import {
  HEROES,
  MINION,
  SKILLS,
  SKILL_UNLOCK_LEVEL,
  STATUS,
  levelMultiplier,
  skillBlockedReason,
  type HeroType,
} from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import { heroRuntime, type World } from "../world";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { LANE } from "../testing/world";
import { castSkill } from "./skills";

const Y = LANE.blue.y;
const X = 1500; // meio da lane azul, longe das torres

function hero(world: World, id: string, type: HeroType, team: "blue" | "red", x: number, y = Y, level = 5) {
  const h = createHero(id, id, team, type, x, y);
  h.level = level;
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

const power = (type: HeroType, slot: "W" | "R", level = 5) => Math.round(HEROES[type].skills[slot].damage * levelMultiplier(level));

describe("W e R liberadas por nível", () => {
  it("W só a partir do nível 3 e R só a partir do 5", () => {
    const world = setup();
    const k = hero(world, "k", "cavaleiro", "blue", X, Y, 1);
    expect(skillBlockedReason(k, "W", 0)).toBe("locked");
    expect(castSkill(world, k, "W", k)).toBe(false);
    k.level = SKILL_UNLOCK_LEVEL.W;
    expect(skillBlockedReason(k, "R", 0)).toBe("locked");
    expect(castSkill(world, k, "W", k)).toBe(true);
    k.level = SKILL_UNLOCK_LEVEL.R;
    expect(castSkill(world, k, "R", k)).toBe(true);
    expect(k.wReadyAt).toBeGreaterThan(0);
    expect(k.rReadyAt).toBeGreaterThan(0);
  });
});

describe("Cavaleiro", () => {
  it("Escudo absorve o dano antes do HP e acaba com o tempo", () => {
    const world = setup();
    const k = hero(world, "k", "cavaleiro", "blue", X);
    castSkill(world, k, "W", k);
    const shield = power("cavaleiro", "W");
    expect(k.shieldHp).toBe(shield);
    applyDamage(world, k, shield - 20, "x", { type: "verdadeiro" });
    expect(k.hp).toBe(k.maxHp);
    applyDamage(world, k, 50, "x", { type: "verdadeiro" });
    expect(k.hp).toBe(k.maxHp - 30);
    expect(k.shieldHp).toBe(0);

    castSkill(world, k, "W", k); // ainda em recarga
    run(world, SKILLS.escudoSeconds * 1000 + 100);
    const hp = k.hp;
    applyDamage(world, k, 10, "x", { type: "verdadeiro" });
    expect(k.hp).toBe(hp - 10);
  });

  it("Golpe sísmico fere em volta e atordoa: o atordoado não anda, não ataca e não usa habilidade", () => {
    const world = setup();
    const k = hero(world, "k", "cavaleiro", "blue", X);
    const near = hero(world, "near", "arqueiro", "red", X + 100);
    const far = hero(world, "far", "arqueiro", "red", X + SKILLS.sismoRadius + 60);
    near.targetId = "k";
    world.paths.set("near", [{ x: X + 400, y: Y }]);
    expect(castSkill(world, k, "R", k)).toBe(true);
    expect(near.hp).toBe(near.maxHp - power("cavaleiro", "R"));
    expect(far.hp).toBe(far.maxHp);
    expect(skillBlockedReason(near, "Q", world.state.time)).toBe("stunned");

    const hpBefore = k.hp;
    run(world, 500);
    expect(near.x).toBe(X + 100);
    expect(k.hp).toBe(hpBefore);
    run(world, SKILLS.sismoStunSeconds * 1000);
    expect(skillBlockedReason(near, "Q", world.state.time)).toBeNull();
  });
});

describe("Maga", () => {
  it("Geada fere na área e deixa lento", () => {
    const world = setup();
    const m = hero(world, "m", "maga", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 300);
    const out = minion(world, "out", "red", X + 300 + SKILLS.geadaRadius + 40);
    castSkill(world, m, "W", { x: X + 300, y: Y });
    expect(e.hp).toBe(e.maxHp - power("maga", "W"));
    expect(out.hp).toBe(MINION.melee.hp);

    world.paths.set("e", [{ x: X + 1000, y: Y }]);
    tick(world, 1000);
    expect(e.x - (X + 300)).toBeCloseTo(HEROES.cavaleiro.speed * (1 - STATUS.slowFraction), 0);
  });

  it("Meteoro marca o chão e só cai depois do atraso", () => {
    const world = setup();
    const m = hero(world, "m", "maga", "blue", X);
    const e = minion(world, "e", "red", X + 400);
    castSkill(world, m, "R", { x: X + 400, y: Y });
    expect(world.events.some((ev) => ev.type === "skill" && ev.payload.kind === "meteoroAviso")).toBe(true);
    run(world, SKILLS.meteoroDelaySeconds * 1000 - 100);
    expect(e.hp).toBe(MINION.melee.hp);
    run(world, 200);
    expect(e.dead || e.hp === MINION.melee.hp - power("maga", "R")).toBe(true);
    expect(world.delayed.length).toBe(0);
  });
});

describe("Arqueiro", () => {
  it("Passo ágil salta sem ferir ninguém e acelera o ataque", () => {
    const world = setup();
    const a = hero(world, "a", "arqueiro", "blue", X);
    const e = minion(world, "e", "red", X + 60);
    expect(castSkill(world, a, "W", { x: X + 500, y: Y })).toBe(true);
    run(world, 500);
    expect(Math.abs(a.x - (X + SKILLS.passoDistance))).toBeLessThanOrEqual(6);
    expect(e.hp).toBe(MINION.melee.hp);
    expect(heroRuntime(world, "a").hasteUntil).toBeGreaterThan(world.state.time);
  });

  it("Flecha do caçador atravessa minions e para no primeiro herói, atordoando", () => {
    const world = setup();
    const a = hero(world, "a", "arqueiro", "blue", X);
    const m = minion(world, "m", "red", X + 100);
    const h1 = hero(world, "h1", "maga", "red", X + 700);
    const h2 = hero(world, "h2", "maga", "red", X + 900);
    castSkill(world, a, "R", { x: X + 100, y: Y });
    run(world, 1000);
    expect(m.hp).toBe(MINION.melee.hp);
    expect(h1.hp).toBe(h1.maxHp - power("arqueiro", "R"));
    expect(h1.stunUntil).toBeGreaterThan(world.state.time - 1000);
    expect(h2.hp).toBe(h2.maxHp);
    expect(world.state.projectiles.size).toBe(0);
  });
});
