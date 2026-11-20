import { describe, expect, it } from "vitest";
import { GOLD, HERO_ATTACK, HEROES, REGEN, getSpawnPoint, laneMap } from "@moba/shared";
import { TICK, newWorld, run, tick } from "../testing/world";
import { orderAttack, orderMoveDir } from "./combat";
import { isValidTarget } from "./damage";
import { createHero, respawnSeconds } from "./heroLifecycle";

const LANE_Y = getSpawnPoint(laneMap, "blue").y;

/** Dois heróis no meio da lane, sem torres por perto. */
function setup(attackerType: "cavaleiro" | "maga" | "arqueiro" = "cavaleiro", gap = 40) {
  const world = newWorld();
  const { state } = world;
  const a = createHero("a", "A", "blue", attackerType, 1500, LANE_Y);
  const b = createHero("b", "B", "red", "cavaleiro", 1500 + gap, LANE_Y);
  state.players.set("a", a);
  state.players.set("b", b);
  return { state, world, a, b };
}

describe("auto-ataque", () => {
  it("corpo a corpo no alcance: dano na hora e respeita a velocidade de ataque", () => {
    const { world, a, b } = setup();
    world.nextRegenAt = Infinity; // isola o teste da regeneração
    a.targetId = "b";
    tick(world);
    expect(b.hp).toBe(b.maxHp - HEROES.cavaleiro.damage);
    // 0.9 ataques/s: o segundo golpe só sai ~1111 ms depois do primeiro.
    run(world, 1000);
    expect(b.hp).toBe(b.maxHp - HEROES.cavaleiro.damage);
    run(world, 150);
    expect(b.hp).toBe(b.maxHp - 2 * HEROES.cavaleiro.damage);
    expect(world.events.filter((e) => e.type === "hit")).toHaveLength(2);
  });

  it("fora de alcance: persegue até alcançar e então ataca", () => {
    const { world, a, b } = setup("cavaleiro", 300);
    a.targetId = "b";
    tick(world);
    expect(b.hp).toBe(b.maxHp);
    expect(world.paths.has("a")).toBe(true);
    run(world, 2000);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(HEROES.cavaleiro.range);
    expect(b.hp).toBeLessThan(b.maxHp);
  });

  it("à distância: solta projétil e o dano só entra quando ele chega", () => {
    const { state, world, a, b } = setup("maga", 170);
    a.targetId = "b";
    tick(world);
    expect(state.projectiles.size).toBe(1);
    expect(b.hp).toBe(b.maxHp);
    run(world, 400);
    expect(state.projectiles.size).toBe(0);
    expect(b.hp).toBe(b.maxHp - HEROES.maga.damage);
  });

  it("à distância no alcance: fica parado e continua atacando, sem chegar perto", () => {
    const { world, a, b } = setup("arqueiro", 150);
    world.nextRegenAt = Infinity;
    b.hp = b.maxHp = 100000; // não morre durante o teste
    a.targetId = "b";
    const startX = a.x;
    run(world, 3000);
    expect(a.x).toBe(startX);
    expect(a.targetId).toBe("b");
    expect(world.events.filter((e) => e.type === "hit").length).toBeGreaterThanOrEqual(2);
  });

  it("à distância fora do alcance: anda só até o alcance e para lá", () => {
    const { world, a, b } = setup("arqueiro", 400);
    b.hp = b.maxHp = 100000;
    a.targetId = "b";
    run(world, 3000);
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    expect(d).toBeLessThanOrEqual(HEROES.arqueiro.range + 20);
    expect(d).toBeGreaterThan(HEROES.arqueiro.range - 40);
    expect(world.events.some((e) => e.type === "hit")).toBe(true);
  });

  it("o ataque básico do Arqueiro é uma flecha; o da Maga, o projétil comum", () => {
    const kindOf = (type: "maga" | "arqueiro") => {
      const { state, world, a } = setup(type, 170);
      a.targetId = "b";
      tick(world);
      return [...state.projectiles.values()][0]?.kind;
    };
    expect(kindOf("arqueiro")).toBe("basicArrow");
    expect(kindOf("maga")).toBe("ranged");
  });

  it("não ataca aliado nem alvo morto", () => {
    const { world, a, b } = setup();
    b.team = "blue";
    expect(isValidTarget(world.state, a, b)).toBe(false);
    b.team = "red";
    b.dead = true;
    expect(isValidTarget(world.state, a, b)).toBe(false);
  });
});

describe("morte e respawn", () => {
  it("abate: conta kill, dá ouro, agenda respawn e para o atacante", () => {
    const { state, world, a, b } = setup();
    world.nextRegenAt = Infinity; // sem ouro passivo, só o do abate
    b.hp = 10;
    a.targetId = "b";
    tick(world);
    expect(b.dead).toBe(true);
    expect(b.hp).toBe(0);
    expect(b.deaths).toBe(1);
    expect(a.kills).toBe(1);
    expect(a.gold).toBe(GOLD.heroKill);
    expect(state.killsBlue).toBe(1);
    expect(b.respawnAt).toBe(state.time + respawnSeconds(b.level) * 1000);
    tick(world);
    expect(a.targetId).toBe("");
  });

  it("projétil some se o alvo morrer antes de chegar", () => {
    const { state, world, a, b } = setup("maga", 170);
    a.targetId = "b";
    tick(world);
    b.dead = true;
    b.respawnAt = Infinity;
    tick(world);
    expect(state.projectiles.size).toBe(0);
    expect(world.projectiles.size).toBe(0);
  });

  it("renasce na base com vida cheia depois do tempo", () => {
    const { state, world, a, b } = setup();
    b.hp = 1;
    a.targetId = "b";
    tick(world);
    run(world, respawnSeconds(1) * 1000 - TICK);
    expect(b.dead).toBe(true);
    run(world, TICK * 2);
    expect(b.dead).toBe(false);
    expect(b.hp).toBe(b.maxHp);
    const spawn = getSpawnPoint(laneMap, "red");
    expect([b.x, b.y]).toEqual([spawn.x, spawn.y]);
    expect(state.players.get("b")).toBe(b);
  });
});

describe("regeneração", () => {
  it("recupera HP e mana uma vez por segundo, sem passar do máximo", () => {
    const { world, a } = setup();
    a.hp = a.maxHp - 3;
    a.mana = 0;
    tick(world); // primeiro pulso
    expect(a.hp).toBe(a.maxHp - 3 + REGEN.hpPerSecond);
    expect(a.mana).toBe(REGEN.manaPerSecond);
    run(world, 500);
    expect(a.mana).toBe(REGEN.manaPerSecond);
    run(world, 600);
    expect(a.hp).toBe(a.maxHp);
    expect(a.mana).toBe(2 * REGEN.manaPerSecond);
  });

  it("na própria base recupera HP e mana mais rápido, um pulso por segundo", () => {
    const { world, a } = setup();
    const spawn = getSpawnPoint(laneMap, "blue");
    a.x = spawn.x;
    a.y = spawn.y;
    a.hp = 100;
    a.mana = 0;
    const pulse = REGEN.hpPerSecond + a.maxHp * REGEN.baseHpFractionPerSecond;
    const manaPulse = REGEN.manaPerSecond + a.maxMana * REGEN.baseManaFractionPerSecond;
    tick(world);
    expect(a.hp).toBeCloseTo(100 + pulse);
    expect(a.mana).toBeCloseTo(manaPulse);
    run(world, 1000);
    expect(a.hp).toBeCloseTo(100 + 2 * pulse);
    expect(a.hp).toBeLessThan(a.maxHp);
    expect(a.mana).toBeCloseTo(2 * manaPulse);
  });
});

describe("kite: ataque andando e pausa depois do golpe", () => {
  it("depois de um golpe o herói fica parado um instante antes de seguir o caminho", () => {
    const { world, a } = setup("arqueiro", 150);
    a.targetId = "b";
    tick(world);
    const x0 = a.x;
    // Manda andar para longe logo depois do golpe: espera a pausa e então anda.
    a.targetId = "";
    world.paths.set("a", [{ x: a.x - 400, y: a.y }]);
    tick(world);
    expect(a.x).toBe(x0);
    run(world, HERO_ATTACK.moveLockMaxMs + TICK);
    expect(a.x).toBeLessThan(x0);
  });

  it("andando pelo joystick, pedir ataque não para o herói: bate uma vez no alcance e segue andando", () => {
    const { state, world, a, b } = setup("arqueiro", 150);
    world.nextRegenAt = Infinity;
    orderMoveDir(world, a, { x: -1, y: 0 });
    expect(orderAttack(world, a, "b")).toBe(true);
    expect(world.steer.has("a")).toBe(true);
    tick(world);
    expect(state.projectiles.size).toBe(1);
    expect(a.targetId).toBe("");
    const x0 = a.x;
    run(world, 600);
    expect(a.x).toBeLessThan(x0 - 50);
    // Um golpe só por pedido.
    run(world, 1500);
    expect(b.hp).toBe(b.maxHp - HEROES.arqueiro.damage);
  });

  it("andando e fora de alcance: não persegue; soltar a direção vira ataque normal", () => {
    const { world, a } = setup("cavaleiro", 300);
    orderMoveDir(world, a, { x: 0, y: 1 });
    orderAttack(world, a, "b");
    tick(world);
    expect(world.paths.has("a")).toBe(false);
    expect(a.targetId).toBe("b");
    orderMoveDir(world, a, { x: 0, y: 0 });
    tick(world);
    expect(world.paths.has("a")).toBe(true);
  });

  it("o pedido feito andando expira se o alvo não chega ao alcance", () => {
    const { world, a } = setup("cavaleiro", 600);
    orderMoveDir(world, a, { x: 0, y: 1 });
    orderAttack(world, a, "b");
    run(world, HERO_ATTACK.steerAttackGraceMs + 2 * TICK);
    expect(a.targetId).toBe("");
  });

  it("mudar de direção andando mantém o ataque pedido; começar a andar cancela o alvo", () => {
    const { world, a } = setup("cavaleiro", 600);
    a.targetId = "b";
    orderMoveDir(world, a, { x: 0, y: 1 });
    expect(a.targetId).toBe("");
    orderAttack(world, a, "b");
    orderMoveDir(world, a, { x: 1, y: 0 });
    expect(a.targetId).toBe("b");
  });
});
