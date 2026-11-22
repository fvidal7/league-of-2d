// Atributos novos de item: crítico, roubo de vida, vampirismo, poder de habilidade, força de cura e
// escudo, armadura, RM e penetração. Os testes trocam o bônus de um item da loja pelo do teste (o
// Machado de guerra e, quando precisam de dois itens diferentes, a Gema vital).
import { afterEach, describe, expect, it } from "vitest";
import {
  CRIT,
  HEROES,
  ITEMS,
  MINION,
  RESIST,
  SKILL_SCALING,
  heroDamage,
  levelMultiplier,
  skillPower,
  type HeroType,
  type ItemBonus,
} from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { LANE, newWorld, run, tick } from "../testing/world";
import { type World } from "../world";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { castSkill } from "./skills";

const Y = LANE.blue.y;
const X = 1500; // meio da lane azul, longe das torres

const original = ITEMS.machado.bonus;
const originalCota = ITEMS.gema.bonus;
/** Troca o bônus do Machado de guerra pelo do teste (desfeito depois de cada teste). */
function testItem(bonus: ItemBonus): string {
  ITEMS.machado.bonus = bonus;
  return "machado";
}
/** Segundo item de teste, no lugar da Gema vital. */
function otherItem(bonus: ItemBonus): string {
  ITEMS.gema.bonus = bonus;
  return "gema";
}
afterEach(() => {
  ITEMS.machado.bonus = original;
  ITEMS.gema.bonus = originalCota;
});

function hero(world: World, id: string, type: HeroType, team: "blue" | "red", x: number, items: string[] = []) {
  const h = createHero(id, id, team, type, x, Y);
  for (const item of items) h.items.push(item);
  h.maxHp = h.hp = 3000;
  h.maxMana = h.mana = 1000;
  world.state.players.set(id, h);
  return h;
}

function minion(world: World, id: string, team: "blue" | "red", x: number) {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.x = x;
  m.y = Y;
  m.hp = m.maxHp = MINION.melee.hp;
  world.state.minions.set(id, m);
  return m;
}

function setup(roll: number, towers = false) {
  const world = newWorld({ towers });
  world.nextRegenAt = Infinity;
  world.random = () => roll;
  return world;
}

describe("acerto crítico", () => {
  it("no sorteio, o auto-ataque causa o dano vezes o multiplicador (base + itens) e avisa o cliente", () => {
    const world = setup(0);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ critChance: 0.5, critDamage: 0.25 })]);
    const m = minion(world, "m", "red", X + 40);
    h.targetId = "m";
    tick(world);
    const hit = Math.round(heroDamage(h) * (CRIT.baseMultiplier + 0.25));
    expect(m.hp).toBe(MINION.melee.hp - hit);
    expect(world.events.some((ev) => ev.type === "hit" && ev.payload.targetId === "m" && ev.payload.crit === true)).toBe(true);
  });

  it("fora do sorteio, golpe normal e sem marca de crítico", () => {
    const world = setup(0.99);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ critChance: 0.5 })]);
    const m = minion(world, "m", "red", X + 40);
    h.targetId = "m";
    tick(world);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(heroDamage(h)));
    expect(world.events.some((ev) => ev.type === "hit" && ev.payload.crit)).toBe(false);
  });

  it("sem chance de crítico nunca critica", () => {
    const world = setup(0);
    const h = hero(world, "h", "cavaleiro", "blue", X);
    const m = minion(world, "m", "red", X + 40);
    h.targetId = "m";
    tick(world);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(heroDamage(h)));
  });

  it("à distância, o crítico vai junto com o projétil", () => {
    const world = setup(0);
    const h = hero(world, "h", "maga", "blue", X, [testItem({ critChance: 1 })]);
    const m = minion(world, "m", "red", X + 150);
    h.targetId = "m";
    run(world, 400);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(heroDamage(h) * CRIT.baseMultiplier));
  });
});

describe("roubo de vida e vampirismo", () => {
  it("roubo de vida cura parte do dano do auto-ataque", () => {
    const world = setup(0.99);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ lifesteal: 0.2 })]);
    minion(world, "m", "red", X + 40);
    h.hp -= 500;
    h.targetId = "m";
    tick(world);
    expect(h.hp).toBe(3000 - 500 + Math.round(Math.round(heroDamage(h)) * 0.2));
  });

  it("roubo de vida não vale para dano de habilidade; vampirismo vale", () => {
    const world = setup(0.99);
    const a = hero(world, "a", "maga", "blue", X, [testItem({ lifesteal: 0.2 })]);
    const m = minion(world, "m", "red", X + 40);
    a.hp -= 500;
    applyDamage(world, m, 100, "a", { type: "verdadeiro" });
    expect(a.hp).toBe(2500);

    ITEMS.machado.bonus = { omnivamp: 0.1 };
    applyDamage(world, m, 100, "a", { type: "verdadeiro" });
    expect(a.hp).toBe(2510);
  });

  it("bater em torre não cura", () => {
    const world = setup(0.99, true);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ lifesteal: 0.5, omnivamp: 0.5 })]);
    h.hp -= 500;
    const tower = [...world.state.towers.values()].find((t) => t.team === "red" && t.tier === "outer")!;
    applyDamage(world, tower, 100, "h", { type: "fisico", basicAttack: true });
    expect(h.hp).toBe(2500);
  });
});

describe("poder de habilidade e dano dos itens nas habilidades", () => {
  it("habilidade mágica cresce com o poder de habilidade, não com o dano", () => {
    const base = { heroType: "maga", level: 1 };
    const q = HEROES.maga.skills.Q.damage;
    expect(skillPower({ ...base, items: [testItem({ abilityPower: 40 })] }, "Q")).toBeCloseTo(q * (1 + 40 * SKILL_SCALING.perAbilityPower));
    expect(skillPower({ ...base, items: [testItem({ damage: 40 })] }, "Q")).toBeCloseTo(q);
  });

  it("habilidade física cresce com o dano dos itens, não com o poder de habilidade", () => {
    const base = { heroType: "cavaleiro", level: 3 };
    const r = HEROES.cavaleiro.skills.R.damage * levelMultiplier(3);
    expect(skillPower({ ...base, items: [testItem({ damage: 30 })] }, "R")).toBeCloseTo(r * (1 + 30 * SKILL_SCALING.perBonusDamage));
    expect(skillPower({ ...base, items: [testItem({ abilityPower: 30 })] }, "R")).toBeCloseTo(r);
  });

  it("o dano da habilidade lançada usa o poder de habilidade", () => {
    const world = setup(0.99);
    const h = hero(world, "h", "maga", "blue", X, [testItem({ abilityPower: 50 })]);
    h.level = 3;
    const m = minion(world, "m", "red", X + 200);
    expect(castSkill(world, h, "W", m)).toBe(true);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(HEROES.maga.skills.W.damage * levelMultiplier(3) * 1.5));
  });
});

describe("força de cura e escudo", () => {
  it("o escudo do Alphonse fica maior", () => {
    const world = setup(0.99);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ healShieldPower: 0.2 })]);
    h.level = 3;
    expect(castSkill(world, h, "W", h)).toBe(true);
    expect(h.shieldHp).toBe(Math.round(HEROES.cavaleiro.skills.W.damage * levelMultiplier(3) * 1.2));
  });

  it("a Palma curativa do Monjo cura mais", () => {
    const world = setup(0.99);
    const h = hero(world, "h", "monge", "blue", X, [testItem({ healShieldPower: 0.25 })]);
    h.hp -= 1000;
    expect(castSkill(world, h, "Q", h)).toBe(true);
    expect(h.hp).toBe(2000 + Math.round(HEROES.monge.skills.Q.damage * 1.25));
  });
});

describe("armadura, resistência mágica e penetração", () => {
  const taken = (resist: number) => RESIST.formula / (RESIST.formula + resist);

  it("armadura reduz o auto-ataque (físico); RM não", () => {
    const world = setup(0.99);
    const a = hero(world, "a", "cavaleiro", "red", X + 40);
    const armored = hero(world, "h", "cavaleiro", "blue", X, [testItem({ armor: 50 })]);
    a.targetId = "h";
    tick(world);
    expect(armored.hp).toBe(3000 - Math.round(heroDamage(a) * taken(50)));

    const world2 = setup(0.99);
    const a2 = hero(world2, "a", "cavaleiro", "red", X + 40);
    const mr = hero(world2, "h", "cavaleiro", "blue", X, [testItem({ magicResist: 50 })]);
    a2.targetId = "h";
    tick(world2);
    expect(mr.hp).toBe(3000 - Math.round(heroDamage(a2)));
  });

  it("RM reduz habilidade mágica; armadura reduz habilidade física", () => {
    const world = setup(0.99);
    const maga = hero(world, "m", "maga", "red", X + 200);
    maga.level = 3;
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ magicResist: 100 })]);
    expect(castSkill(world, maga, "W", h)).toBe(true);
    expect(h.hp).toBe(3000 - Math.round(HEROES.maga.skills.W.damage * levelMultiplier(3) * taken(100)));

    const world2 = setup(0.99);
    const samurai = hero(world2, "s", "samurai", "red", X + 60);
    const h2 = hero(world2, "h", "cavaleiro", "blue", X, [testItem({ armor: 100 })]);
    expect(castSkill(world2, samurai, "Q", h2)).toBe(true);
    expect(h2.hp).toBe(3000 - Math.round(HEROES.samurai.skills.Q.damage * taken(100)));
  });

  it("veneno é mágico", () => {
    const world = setup(0.99);
    hero(world, "s", "envenenador", "red", X + 300);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ magicResist: 100 })]);
    applyDamage(world, h, 100, "s", { type: "magico" });
    expect(h.hp).toBe(3000 - Math.round(100 * taken(100)));
  });

  it("penetração de armadura tira um valor fixo; penetração mágica, uma fração", () => {
    const world = setup(0.99);
    hero(world, "a", "ninja", "red", X + 300, [testItem({ armorPen: 20, magicPen: 0.5 })]);
    const h = hero(world, "h", "cavaleiro", "blue", X, [otherItem({ armor: 50, magicResist: 60 })]);
    applyDamage(world, h, 100, "a", { type: "fisico" });
    expect(h.hp).toBe(3000 - Math.round(100 * taken(30)));
    applyDamage(world, h, 100, "a", { type: "magico" });
    expect(h.hp).toBe(3000 - Math.round(100 * taken(30)) - Math.round(100 * taken(30)));
  });

  it("penetração maior que a armadura não faz levar mais que o dano", () => {
    const world = setup(0.99);
    hero(world, "a", "ninja", "red", X + 300, [testItem({ armorPen: 80 })]);
    const h = hero(world, "h", "cavaleiro", "blue", X, [otherItem({ armor: 20 })]);
    applyDamage(world, h, 100, "a", { type: "fisico" });
    expect(h.hp).toBe(2900);
  });

  it("dano verdadeiro passa inteiro; minion não tem armadura", () => {
    const world = setup(0.99);
    hero(world, "a", "ninja", "red", X + 300);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ armor: 100, magicResist: 100 })]);
    applyDamage(world, h, 100, "a", { type: "verdadeiro" });
    expect(h.hp).toBe(2900);
    const m = minion(world, "m", "red", X + 500);
    applyDamage(world, m, 100, "h", { type: "fisico" });
    expect(m.hp).toBe(MINION.melee.hp - 100);
  });

  it("a armadura soma com a redução de dano dos itens de tanque", () => {
    const world = setup(0.99);
    hero(world, "a", "ninja", "red", X + 300);
    const h = hero(world, "h", "cavaleiro", "blue", X, [testItem({ armor: 100, damageReduction: 0.1 })]);
    applyDamage(world, h, 100, "a", { type: "fisico" });
    expect(h.hp).toBe(3000 - Math.round(100 * taken(100) * 0.9));
  });
});
