import { describe, expect, it } from "vitest";
import { BOT, MINION, TOWER, distance, getSpawnPoint, laneMap, type HeroType } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { addBot } from "./heroBot";
import { createHero } from "./heroLifecycle";
import { LANE } from "./minionLifecycle";

const LANE_Y = LANE.blue.y;
const MID_X = 1600;

function addMinion(world: World, id: string, team: "blue" | "red", x: number, y = LANE_Y): Minion {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = MINION.melee.hp;
  world.state.minions.set(id, m);
  world.minions.set(id, { nextAttackAt: 0, repathAt: 0, laneOffset: 0, mode: "lane" });
  return m;
}

/** Bot vermelho no meio da lane, longe das torres. */
function setup(heroType: HeroType = "arqueiro", towers = false) {
  const world = newWorld({ towers });
  const bot = addBot(world, "bot", "Bot", "red", heroType);
  bot.x = MID_X;
  bot.y = LANE_Y;
  return { world, bot };
}

describe("bot", () => {
  it("farma: ataca o minion inimigo por perto, de preferência o que morre no próximo golpe", () => {
    const { world, bot } = setup();
    addMinion(world, "m1", "blue", MID_X - 150);
    const weak = addMinion(world, "m2", "blue", MID_X - 250);
    weak.hp = 10;
    tick(world);
    expect(bot.targetId).toBe("m2");
  });

  it("luta com o herói inimigo por perto e usa a Q nele", () => {
    const { world, bot } = setup("maga");
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", MID_X - 200, LANE_Y));
    tick(world);
    expect(bot.targetId).toBe("p");
    expect(bot.qReadyAt).toBeGreaterThan(0); // soltou a bola de fogo
    expect(bot.mana).toBeLessThan(bot.maxMana);
  });

  it("Monge machucado usa a Palma curativa nele mesmo", () => {
    const { world, bot } = setup("monge");
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", MID_X - 200, LANE_Y));
    bot.hp = Math.round(bot.maxHp * (BOT.healBelowHp - 0.05));
    const hp = bot.hp;
    tick(world);
    expect(bot.qReadyAt).toBeGreaterThan(0);
    expect(bot.hp).toBeGreaterThan(hp);
  });

  it("Ninja usa a Marca da morte no herói inimigo machucado", () => {
    const { world, bot } = setup("ninja");
    const enemy = createHero("p", "P", "blue", "maga", MID_X - 250, LANE_Y);
    enemy.hp = Math.round(enemy.maxHp * (BOT.markBelowHp - 0.1));
    world.state.players.set("p", enemy);
    bot.level = 5;
    tick(world);
    expect(bot.rReadyAt).toBeGreaterThan(0);
    expect(distance(bot, enemy)).toBeLessThan(60);
  });

  it("machucado, foge do herói inimigo em vez de brigar", () => {
    const { world, bot } = setup();
    const enemy = createHero("p", "P", "blue", "arqueiro", MID_X - 200, LANE_Y);
    world.state.players.set("p", enemy);
    bot.hp = bot.maxHp * (BOT.cautiousHp - 0.05);
    run(world, 1500);
    expect(bot.targetId).toBe("");
    expect(distance(bot, enemy)).toBeGreaterThan(200 + 40);
  });

  it("com vida muito baixa vai para a base e não briga", () => {
    const { world, bot } = setup();
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", MID_X - 200, LANE_Y));
    bot.hp = bot.maxHp * (BOT.fleeHp - 0.05);
    const base = getSpawnPoint(laneMap, "red");
    const before = distance(bot, base);
    run(world, 1000);
    expect(bot.targetId).toBe("");
    expect(distance(bot, base)).toBeLessThan(before - 50);
  });

  it("recua quando vários minions inimigos estão batendo nele", () => {
    const { world, bot } = setup("cavaleiro");
    const a = addMinion(world, "a", "blue", MID_X - 30);
    const b = addMinion(world, "b", "blue", MID_X - 30, LANE_Y + 30);
    a.targetId = b.targetId = "bot";
    const startX = bot.x;
    tick(world);
    tick(world);
    run(world, 1000);
    expect(bot.x).toBeGreaterThan(startX + 60); // vermelho recua para a direita
  });

  it("não entra sozinho no alcance da torre inimiga", () => {
    const { world, bot } = setup("arqueiro", true);
    const outer = world.state.towers.get("outer_blue")!;
    // Um minion inimigo bem na frente da torre, como isca.
    addMinion(world, "isca", "blue", outer.x + 60, outer.y);
    bot.x = outer.x + TOWER.range + 120;
    bot.y = outer.y;
    run(world, 4000);
    expect(distance(bot, outer)).toBeGreaterThan(TOWER.range);
    expect(bot.hp).toBe(bot.maxHp);
  });

  it("sem nada por perto, acompanha a própria onda logo atrás do minion da frente", () => {
    const { world, bot } = setup();
    // Minion aliado (vermelho anda para a esquerda) parado mais à frente.
    const front = addMinion(world, "aliado", "red", MID_X - 400);
    world.minions.get("aliado")!.nextAttackAt = Infinity;
    world.minions.delete("aliado"); // fica parado: sem IA
    run(world, 4000);
    expect(Math.abs(bot.x - (front.x + BOT.followBehind))).toBeLessThan(40);
  });
});
