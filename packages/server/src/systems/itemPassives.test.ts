import { describe, expect, it } from "vitest";
import {
  HEROES,
  ITEMS,
  ITEM_PASSIVE as P,
  LAYOUT,
  MINION,
  RESIST,
  TILE_SIZE,
  heroAbilityPower,
  heroArmor,
  heroDamage,
  heroMaxMana,
  itemBonus,
  levelMultiplier,
  skillPower,
  vampFraction,
  type HeroType,
} from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { LANE, newWorld, run, tick } from "../testing/world";
import { heroRuntime, type World } from "../world";
import { applyDamage } from "./damage";
import { createHero, killHero } from "./heroLifecycle";
import { attackPassiveDamage, attackSpeedPassive, moveSpeedScale } from "./itemPassives";
import { castSkill, skillHit } from "./skills";

const Y = LANE.blue.y;
const X = 1500; // meio da lane azul, longe das torres

function hero(world: World, id: string, type: HeroType, team: "blue" | "red", x: number, items: string[] = [], y = Y) {
  const h = createHero(id, id, team, type, x, y);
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

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity;
  world.random = () => 0.99; // sem crítico
  return world;
}

describe("passivas de lutador", () => {
  it("Retalhar: o auto-ataque em herói causa +4% do HP atual dele", () => {
    const world = setup();
    const a = hero(world, "a", "cavaleiro", "blue", X, ["carrasco"]);
    const h = hero(world, "h", "cavaleiro", "red", X + 40);
    a.targetId = "h";
    tick(world);
    expect(h.hp).toBe(3000 - Math.round(heroDamage(a) + 3000 * P.retalharHpFraction));
  });

  it("Retalhar não vale em minion", () => {
    const world = setup();
    const a = hero(world, "a", "cavaleiro", "blue", X, ["carrasco"]);
    const m = minion(world, "m", "red", X + 40);
    a.targetId = "m";
    tick(world);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(heroDamage(a)));
  });

  it("Frenesi: abaixo de 40% do HP o vampirismo dobra", () => {
    const base = { heroType: "samurai", level: 1, items: ["presaSanguinario"], maxHp: 1000 };
    const omni = ITEMS.presaSanguinario.bonus.omnivamp!;
    expect(vampFraction({ ...base, hp: 900 }, false)).toBeCloseTo(omni);
    expect(vampFraction({ ...base, hp: 300 }, false)).toBeCloseTo(omni * 2);
  });

  it("Pancada: depois de usar habilidade, o próximo auto-ataque causa +100% do dano base", () => {
    const world = setup();
    const s = hero(world, "s", "samurai", "blue", X, ["trovejante"]);
    s.level = 3;
    const m = minion(world, "m", "red", X + 40);
    expect(castSkill(world, s, "W", s)).toBe(true);
    s.targetId = "m";
    tick(world);
    const extra = HEROES.samurai.damage * levelMultiplier(3) * P.pancadaBaseFraction;
    expect(m.hp).toBe(MINION.melee.hp - Math.round(heroDamage(s) + extra));
    expect(heroRuntime(world, "s").pancadaUntil).toBe(0);
  });
});

describe("passivas de assassino", () => {
  it("Colheita: dar o último golpe num herói zera a recarga da Q e dá velocidade", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X, ["ceifadora"]);
    const v = hero(world, "v", "maga", "red", X + 300);
    n.qReadyAt = world.state.time + 5000;
    killHero(world, v, "n");
    expect(n.qReadyAt).toBe(world.state.time);
    expect(n.rushUntil).toBe(world.state.time + P.colheitaHasteSeconds * 1000);
  });

  it("Emboscada: saindo de um arbusto, o primeiro auto-ataque causa +60", () => {
    const world = setup();
    const b = LAYOUT.bushes[2]!;
    const spot = { x: ((b.left + b.right + 1) / 2) * TILE_SIZE, y: ((b.top + b.bottom + 1) / 2) * TILE_SIZE };
    const n = hero(world, "n", "ninja", "blue", spot.x, ["emboscada"], spot.y);
    tick(world);
    const m = minion(world, "m", "red", X);
    expect(attackPassiveDamage(world, n, m, 50)).toBe(P.emboscadaDamage);
    expect(attackPassiveDamage(world, n, m, 50)).toBe(0);
  });

  it("Combo: habilidade e depois auto-ataque no mesmo herói em até 2 s causa +60", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X, ["crepuscular"]);
    const h = hero(world, "h", "cavaleiro", "red", X + 40);
    const other = hero(world, "o", "cavaleiro", "red", X + 80);
    applyDamage(world, h, 10, "n", skillHit(world, "n"));
    expect(attackPassiveDamage(world, n, other, 50)).toBe(0);
    expect(attackPassiveDamage(world, n, h, 50)).toBe(P.comboDamage);
    expect(attackPassiveDamage(world, n, h, 50)).toBe(0);
  });

  it("o Combo não vale passados 2 s", () => {
    const world = setup();
    const n = hero(world, "n", "ninja", "blue", X, ["crepuscular"]);
    const h = hero(world, "h", "cavaleiro", "red", X + 300);
    applyDamage(world, h, 10, "n", skillHit(world, "n"));
    run(world, P.comboWindowMs + 100);
    expect(attackPassiveDamage(world, n, h, 50)).toBe(0);
  });
});

describe("passivas de atirador", () => {
  it("Tiro triplo: a cada 3 auto-ataques, um causa +50%", () => {
    const world = setup();
    const a = hero(world, "a", "arqueiro", "blue", X, ["tresPenas"]);
    const m = minion(world, "m", "red", X + 100);
    expect(attackPassiveDamage(world, a, m, 40)).toBe(0);
    expect(attackPassiveDamage(world, a, m, 40)).toBe(0);
    expect(attackPassiveDamage(world, a, m, 40)).toBe(40 * P.tiroTriploBonus);
  });

  it("Saciar: com o HP cheio, o roubo de vida vira escudo", () => {
    const world = setup();
    const a = hero(world, "a", "cavaleiro", "blue", X, ["sanguessuga"]);
    minion(world, "m", "red", X + 40);
    a.targetId = "m";
    tick(world);
    const lifesteal = Math.round(heroDamage(a)) * ITEMS.sanguessuga.bonus.lifesteal!;
    expect(a.hp).toBe(3000);
    expect(a.shieldHp).toBe(Math.round(Math.min(P.saciarShieldMax, lifesteal)));
  });
});

describe("passivas de mago", () => {
  it("Amplificar e Fonte arcana aumentam o poder de habilidade", () => {
    const grim = { heroType: "maga", level: 1, items: ["grimorio"] };
    expect(heroAbilityPower(grim)).toBeCloseTo(ITEMS.grimorio.bonus.abilityPower! * (1 + P.amplificarFraction));
    const caj = { heroType: "maga", level: 1, items: ["cajado"] };
    expect(heroAbilityPower(caj)).toBeCloseTo(ITEMS.cajado.bonus.abilityPower! + heroMaxMana(caj) * P.fonteArcanaManaFraction);
  });

  it("Queimar: dano de habilidade queima 3% do HP máximo do alvo em 3 s", () => {
    const world = setup();
    const maga = hero(world, "m", "maga", "blue", X, ["pergaminho"]);
    maga.level = 3;
    const h = hero(world, "h", "cavaleiro", "red", X + 200);
    expect(castSkill(world, maga, "W", h)).toBe(true);
    const hit = Math.round(skillPower(maga, "W"));
    expect(h.hp).toBe(3000 - hit);
    run(world, P.queimarSeconds * 1000 + 100);
    expect(h.hp).toBe(3000 - hit - 3000 * P.queimarMaxHpFraction);
    expect(world.burns.size).toBe(0);
  });
});

describe("passivas de tanque", () => {
  const taken = (resist: number) => RESIST.formula / (RESIST.formula + resist);

  it("Espinhos: quem acerta auto-ataque nele leva dano mágico e fica com cura reduzida", () => {
    const world = setup();
    const a = hero(world, "a", "cavaleiro", "blue", X);
    const t = hero(world, "t", "cavaleiro", "red", X + 40, ["ourico"]);
    a.targetId = "t";
    tick(world);
    expect(a.hp).toBe(3000 - Math.round(P.espinhosDamage + heroArmor(t) * P.espinhosArmorFraction));
    expect(a.woundUntil).toBe(world.state.time + P.espinhosWoundSeconds * 1000);
  });

  it("Espinhos não voltam de habilidade", () => {
    const world = setup();
    const a = hero(world, "a", "cavaleiro", "blue", X);
    const t = hero(world, "t", "cavaleiro", "red", X + 40, ["ourico"]);
    applyDamage(world, t, 100, "a", skillHit(world, "a"));
    expect(a.hp).toBe(3000);
  });

  it("Aura gélida: herói inimigo perto ataca 15% mais devagar", () => {
    const world = setup();
    const a = hero(world, "a", "arqueiro", "blue", X);
    const t = hero(world, "t", "cavaleiro", "red", X + 100, ["bastiao"]);
    expect(attackSpeedPassive(world, a)).toBeCloseTo(-P.auraGelidaAttackSpeed);
    t.x = X + P.auraGelidaRadius + 50;
    expect(attackSpeedPassive(world, a)).toBe(0);
  });

  it("Imolação: inimigos perto levam dano por segundo", () => {
    const world = setup();
    const t = hero(world, "t", "cavaleiro", "blue", X, ["colosso"]);
    const m = minion(world, "m", "red", X + 60);
    const far = minion(world, "f", "red", X + 400);
    tick(world);
    expect(m.hp).toBe(MINION.melee.hp - Math.round(P.imolacaoDamage + t.maxHp * P.imolacaoMaxHpFraction));
    expect(far.hp).toBe(MINION.melee.hp);
  });
});

describe("passivas de suporte", () => {
  it("Sacrifício: aliado que cai abaixo de 25% do HP ganha escudo, uma vez a cada 60 s", () => {
    const world = setup();
    const g = hero(world, "g", "monge", "blue", X, ["relicario"]);
    const ally = hero(world, "a", "cavaleiro", "blue", X + 100);
    hero(world, "e", "cavaleiro", "red", X + 300);
    applyDamage(world, ally, 2400, "e", { type: "verdadeiro" });
    expect(ally.shieldHp).toBe(Math.round(P.sacrificioShield + g.maxHp * P.sacrificioShieldMaxHp));
    ally.shieldHp = 0;
    applyDamage(world, ally, 10, "e", { type: "verdadeiro" });
    expect(ally.shieldHp).toBe(0);
  });

  it("Inspirar: aliado com escudo do Monjo ganha vel. de ataque e dano", () => {
    const world = setup();
    const monk = hero(world, "m", "monge", "blue", X, ["flauta"]);
    monk.level = 3;
    const ally = hero(world, "a", "cavaleiro", "blue", X + 100);
    const enemy = minion(world, "x", "red", X + 500);
    expect(castSkill(world, monk, "W", monk)).toBe(true);
    expect(attackSpeedPassive(world, ally)).toBeCloseTo(P.inspirarAttackSpeed);
    expect(attackPassiveDamage(world, ally, enemy, 40)).toBe(P.inspirarDamage);
    // Ele mesmo não fica Inspirado.
    expect(attackSpeedPassive(world, monk)).toBe(0);
  });

  it("Aura da vanguarda: aliados perto ganham armadura e RM", () => {
    const world = setup();
    hero(world, "v", "princesa", "blue", X, ["vanguarda"]);
    const ally = hero(world, "a", "cavaleiro", "blue", X + 100);
    hero(world, "e", "cavaleiro", "red", X + 300);
    applyDamage(world, ally, 100, "e", { type: "fisico" });
    expect(ally.hp).toBe(3000 - Math.round(100 * taken(P.vanguardaResist)));
  });

  function taken(resist: number) {
    return RESIST.formula / (RESIST.formula + resist);
  }
});

describe("Botas aladas", () => {
  it("Andarilho: 5 s sem causar nem levar dano, anda 15% mais rápido", () => {
    const world = setup();
    const h = hero(world, "h", "monge", "blue", X, ["botasAladas"]);
    hero(world, "e", "cavaleiro", "red", X + 300);
    expect(moveSpeedScale(world, "h")).toBeCloseTo(1 + P.andarilhoSpeed);
    applyDamage(world, h, 10, "e", { type: "fisico" });
    expect(moveSpeedScale(world, "h")).toBe(1);
    run(world, P.andarilhoIdleSeconds * 1000);
    expect(moveSpeedScale(world, "h")).toBeCloseTo(1 + P.andarilhoSpeed);
  });

  it("sem as Botas aladas, velocidade normal", () => {
    const world = setup();
    hero(world, "h", "monge", "blue", X, ["botas"]);
    expect(moveSpeedScale(world, "h")).toBe(1);
    expect(itemBonus(["botasAladas"]).speed).toBe(45);
  });
});
