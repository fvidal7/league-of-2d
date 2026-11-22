import { describe, expect, it } from "vitest";
import {
  HEROES,
  HERO_RADIUS,
  LAYOUT,
  SKILLS,
  TILE_SIZE,
  critMultiplier,
  hasLineOfSight,
  healShieldMultiplier,
  isFlying,
  heroDamage,
  levelMultiplier,
  skillMultiplier,
  type HeroType,
  type SkillSlot,
} from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { LANE, newWorld, run, tick } from "../testing/world";
import { heroRuntime, skillTargets, type World } from "../world";
import { heroPath, landingSpot } from "./coruja";
import { orderMoveDir } from "./combat";
import { applyDamage, isValidTarget } from "./damage";
import { createHero } from "./heroLifecycle";
import { damageMultiplier } from "./heroStats";
import { fits } from "./movement";
import { castSkill } from "./skills";
import { updateVision } from "./vision";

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

/** Sem crítico (`crit` = false) ou sempre crítico. */
function setup(crit = false) {
  const world = newWorld();
  world.nextRegenAt = Infinity;
  world.random = () => (crit ? 0 : 0.999);
  return world;
}

const power = (type: HeroType, slot: SkillSlot, level = 5) => HEROES[type].skills[slot].damage * levelMultiplier(level);

/** Roda até a condição valer (ou falha depois de `maxMs`). */
function runUntil(world: World, done: () => boolean, maxMs = 5000) {
  for (let t = 0; t < maxMs && !done(); t += 50) tick(world);
  expect(done()).toBe(true);
}

describe("Malabarista", () => {
  it("Ricochete: o 3º auto-ataque pula para o inimigo mais perto com metade do dano", () => {
    const world = setup();
    const p = hero(world, "p", "malabarista", "blue", X);
    const alvo = minion(world, "alvo", "red", X + 120);
    const perto = minion(world, "perto", "red", X + 120, Y + 100);
    const hit = heroDamage(p) * damageMultiplier(p, 0);
    const rt = heroRuntime(world, p.id);
    p.targetId = alvo.id;
    runUntil(world, () => rt.ricocheteCount === 1);
    expect(p.passiveStacks).toBe(1); // uma faca girando em volta dele
    runUntil(world, () => rt.ricocheteCount === 2);
    expect(p.passiveStacks).toBe(2);
    run(world, 400); // as facas chegam
    expect(perto.hp).toBe(perto.maxHp);
    runUntil(world, () => rt.ricocheteCount === 3);
    expect(p.passiveStacks).toBe(0); // pulou: as facas voltam a contar do zero
    run(world, 800); // a faca chega e a que pulou também
    expect(alvo.hp).toBe(alvo.maxHp - 3 * Math.round(hit));
    expect(perto.hp).toBe(perto.maxHp - Math.round(hit * SKILLS.ricocheteFraction));
  });

  it("Ricochete: todo crítico pula (e a faca que pulou não crita nem pula de novo)", () => {
    const world = setup(true);
    const p = hero(world, "p", "malabarista", "blue", X);
    p.items.push("arcoCurto"); // sem item não há chance de crítico
    const alvo = minion(world, "alvo", "red", X + 120);
    const perto = minion(world, "perto", "red", X + 120, Y + 100);
    const longe = minion(world, "longe", "red", X + 120, Y + 190);
    const crit = heroDamage(p) * damageMultiplier(p, 0) * critMultiplier(p);
    const rt = heroRuntime(world, p.id);
    p.targetId = alvo.id;
    runUntil(world, () => rt.ricocheteCount === 1);
    run(world, 800);
    expect(alvo.hp).toBe(alvo.maxHp - Math.round(crit));
    expect(perto.hp).toBe(perto.maxHp - Math.round(crit * SKILLS.ricocheteFraction));
    expect(longe.hp).toBe(longe.maxHp);
  });

  it("Faca bumerangue fere na ida e na volta; o herói pego nas duas leva a volta crítica, que ricocheteia", () => {
    const world = setup();
    const p = hero(world, "p", "malabarista", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 200);
    const fora = hero(world, "fora", "cavaleiro", "red", X + 200, Y + 60); // fora da linha, perto do e (e fora do arbusto)
    const m = minion(world, "m", "red", X + 350);
    expect(castSkill(world, p, "Q", { x: X + 600, y: Y })).toBe(true);
    runUntil(world, () => world.state.projectiles.size === 0, 3000);
    const q = power("malabarista", "Q");
    const critBack = q * critMultiplier(p);
    expect(m.hp).toBe(m.maxHp - 2 * Math.round(q));
    expect(e.hp).toBe(e.maxHp - Math.round(q) - Math.round(critBack));
    expect(fora.hp).toBe(fora.maxHp - Math.round(critBack * SKILLS.ricocheteFraction));
  });

  it("Pirueta: o próximo auto-ataque sai na hora e alcança mais longe", () => {
    const world = setup();
    const p = hero(world, "p", "malabarista", "blue", X);
    const rt = heroRuntime(world, p.id);
    rt.nextAttackAt = world.state.time + 10_000; // acabou de atacar
    expect(castSkill(world, p, "W", { x: X - 600, y: Y })).toBe(true);
    run(world, 300);
    expect(Math.abs(p.x - (X - SKILLS.piruetaDistance))).toBeLessThanOrEqual(4);
    const e = hero(world, "e", "cavaleiro", "red", p.x + HEROES.malabarista.range + SKILLS.piruetaRange - 10);
    p.targetId = e.id;
    const x = p.x;
    tick(world);
    expect(world.state.projectiles.size).toBe(1); // atacou sem andar
    expect(p.x).toBe(x);
    expect(rt.piruetaUntil).toBe(0);
  });

  it("Leque de lâminas: cada auto-ataque solta facas extras em outros inimigos perto do alvo", () => {
    const world = setup();
    const p = hero(world, "p", "malabarista", "blue", X);
    const alvo = minion(world, "alvo", "red", X + 120);
    const a = minion(world, "a", "red", X + 120, Y + 120);
    const b = minion(world, "b", "red", X + 120, Y - 120);
    const c = minion(world, "c", "red", X + 120, Y + 240); // além do raio do Leque
    expect(castSkill(world, p, "R", p)).toBe(true);
    const rt = heroRuntime(world, p.id);
    p.targetId = alvo.id;
    runUntil(world, () => rt.ricocheteCount === 1);
    run(world, 800);
    const extra = Math.round(heroDamage(p) * damageMultiplier(p, 0) * SKILLS.lequeFraction);
    expect(a.hp).toBe(a.maxHp - extra);
    expect(b.hp).toBe(b.maxHp - extra);
    expect(c.hp).toBe(c.maxHp);
  });
});

describe("Coruja", () => {
  it("Rasante para no primeiro inimigo e o marca; o próximo golpe nele gasta a marca (dano a mais e cura)", () => {
    const world = setup();
    const p = hero(world, "p", "coruja", "blue", X);
    const e = hero(world, "e", "cavaleiro", "red", X + 150);
    const atras = hero(world, "atras", "cavaleiro", "red", X + 220);
    p.hp = p.maxHp - 300;
    expect(castSkill(world, p, "Q", { x: X + 600, y: Y })).toBe(true);
    const rt = heroRuntime(world, p.id);
    runUntil(world, () => !world.dashes.has(p.id), 1000);
    const q = Math.round(power("coruja", "Q"));
    expect(atras.hp).toBe(atras.maxHp);
    expect(p.x).toBeLessThan(e.x);
    expect(rt.markId).toBe(e.id);
    expect(p.targetId).toBe(e.id);

    // Colada nele, o auto-ataque sai logo e gasta a marca.
    runUntil(world, () => rt.markUntil === 0, 2000);
    const now = world.state.time;
    const atk = Math.round(heroDamage(p) * damageMultiplier(p, now));
    const bonus = Math.round(SKILLS.rasanteMarkDamage * skillMultiplier(p) * damageMultiplier(p, now));
    expect(e.hp).toBe(e.maxHp - q - atk - bonus);
    expect(p.hp).toBe(p.maxHp - 300 + Math.round(SKILLS.rasanteMarkHeal * skillMultiplier(p) * healShieldMultiplier(p)));
  });

  it("Olhos da noite: vê quem está no arbusto de bem mais longe que os outros heróis", () => {
    const world = setup();
    const b = LAYOUT.bushes[2]!;
    const spot = { x: ((b.left + b.right + 1) / 2) * TILE_SIZE, y: ((b.top + b.bottom + 1) / 2) * TILE_SIZE };
    const escondido = hero(world, "r", "cavaleiro", "red", spot.x, spot.y);
    const outro = hero(world, "b", "maga", "blue", spot.x - 250, spot.y);
    updateVision(world);
    expect(escondido.hidden).toBe(true);
    world.state.players.delete(outro.id);
    hero(world, "c", "coruja", "blue", spot.x - 250, spot.y);
    updateVision(world);
    expect(escondido.hidden).toBe(false);
  });

  /** Um ponto livre com parede ou água no caminho reto até outro ponto livre a `reach` px. */
  function crossing(world: World, reach: number) {
    for (let y = 64; y < world.map.heightPx - 64; y += 16) {
      for (let x = 900; x < 2300; x += 16) {
        const to = { x: x + reach, y };
        if (fits(world.grid, x, y, HERO_RADIUS) && fits(world.grid, to.x, to.y, HERO_RADIUS) && !hasLineOfSight(world.grid, { x, y }, to)) {
          return { from: { x, y }, to };
        }
      }
    }
    throw new Error("sem travessia no mapa");
  }

  it("Voo: guiada como andando, passa reto por cima da água, mais rápida, e pousa do outro lado", () => {
    const world = setup();
    const { from, to } = crossing(world, 300);
    const p = hero(world, "p", "coruja", "blue", from.x, from.y);
    expect(castSkill(world, p, "W", p)).toBe(true);
    expect(isFlying(p, world.state.time + 1)).toBe(true);
    // O comando de andar (clique) voando vira linha reta.
    const path = heroPath(world, p, to);
    expect(path).toEqual([to]);
    world.paths.set(p.id, path);
    expect(castSkill(world, p, "Q", to)).toBe(false); // voando não usa habilidade
    run(world, 300);
    const speed = HEROES.coruja.speed * (1 + SKILLS.vooSpeedBonus);
    expect(p.x - from.x).toBeCloseTo((speed * 300) / 1000, -1);
    run(world, SKILLS.vooSeconds * 1000);
    expect(isFlying(p, world.state.time)).toBe(false);
    expect(p.x).toBeCloseTo(to.x, 0);
    expect(p.y).toBeCloseTo(to.y, 0);
    expect(fits(world.grid, p.x, p.y, HERO_RADIUS - 6)).toBe(true);
  });

  it("Voo pelo WASD/joystick também atravessa a água", () => {
    const world = setup();
    const { from, to } = crossing(world, 300);
    const p = hero(world, "p", "coruja", "blue", from.x, from.y);
    expect(castSkill(world, p, "W", p)).toBe(true);
    orderMoveDir(world, p, { x: 1, y: 0 });
    run(world, 1500);
    orderMoveDir(world, p, { x: 0, y: 0 });
    run(world, SKILLS.vooSeconds * 1000);
    expect(p.x).toBeGreaterThan(to.x - 40);
    expect(fits(world.grid, p.x, p.y, HERO_RADIUS - 6)).toBe(true);
  });

  it("Voo acabando em cima da água: pousa no chão livre mais perto", () => {
    const world = setup();
    const water = (() => {
      for (let y = 64; y < world.map.heightPx - 64; y += 16) {
        for (let x = 1400; x < 1800; x += 8) {
          if (world.grid.isBlockedAt(x, y) && world.grid.isBlockedAt(x, y - 40) && world.grid.isBlockedAt(x, y + 40)) return { x, y };
        }
      }
      return undefined;
    })();
    expect(water).toBeDefined();
    const p = hero(world, "p", "coruja", "blue", water!.x, water!.y);
    expect(castSkill(world, p, "W", p)).toBe(true);
    run(world, SKILLS.vooSeconds * 1000 + 100);
    expect(fits(world.grid, p.x, p.y, HERO_RADIUS - 6)).toBe(true);
    expect(Math.hypot(p.x - water!.x, p.y - water!.y)).toBeLessThanOrEqual(SKILLS.vooLandingSearch);
  });

  it("Mergulho: pouso em água ou parede: o chão livre mais perto, voltando pela linha", () => {
    const world = setup();
    const water = (() => {
      for (let x = 1400; x < 1800; x += 8) if (world.grid.isBlockedAt(x, 150)) return { x, y: 150 };
      return undefined;
    })();
    expect(water).toBeDefined();
    const start = { x: water!.x - 300, y: water!.y };
    // Começa num ponto livre na mesma linha.
    while (!fits(world.grid, start.x, start.y, HERO_RADIUS)) start.x -= 8;
    const spot = landingSpot(world, start, water!);
    expect(fits(world.grid, spot.x, spot.y, HERO_RADIUS - 6)).toBe(true);
    expect(spot.y).toBeCloseTo(start.y, 5);
    expect(spot.x).toBeLessThan(water!.x);
  });

  it("Mergulho: some no ar (nada acerta) e cai no ponto, atordoando o centro e deixando lento em volta", () => {
    const world = setup();
    const p = hero(world, "p", "coruja", "blue", X);
    const alvo = hero(world, "alvo", "cavaleiro", "red", X + 400);
    const borda = hero(world, "borda", "cavaleiro", "red", X + 400, Y + 100);
    expect(castSkill(world, p, "R", { x: X + 400, y: Y })).toBe(true);
    tick(world);
    expect(p.hidden).toBe(true);
    expect(isValidTarget(world.state, alvo, p)).toBe(false);
    expect(skillTargets(world.state, "red").some((t) => t.unit.id === p.id)).toBe(false);
    const hp = p.hp;
    applyDamage(world, p, 500, alvo.id, { type: "fisico" });
    expect(p.hp).toBe(hp);
    expect(castSkill(world, p, "Q", alvo)).toBe(false);

    run(world, SKILLS.mergulhoSeconds * 1000);
    expect(p.airborneUntil).toBe(0);
    expect(world.dashes.has(p.id)).toBe(false);
    updateVision(world);
    expect(p.hidden).toBe(false);
    // Pousa encostada no alvo (o chão dele é livre), com o golpe na área.
    expect(Math.hypot(p.x - (X + 400), p.y - Y)).toBeLessThan(HERO_RADIUS); // a separação a afasta um pouco dele
    const r = Math.round(power("coruja", "R"));
    expect(alvo.hp).toBe(alvo.maxHp - r);
    expect(borda.hp).toBe(borda.maxHp - r);
    expect(alvo.stunUntil).toBeGreaterThan(world.state.time);
    expect(borda.stunUntil).toBe(0);
    expect(borda.slowUntil).toBeGreaterThan(world.state.time);
  });
});
