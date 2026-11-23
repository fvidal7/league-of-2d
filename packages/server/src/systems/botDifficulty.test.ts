import { describe, expect, it } from "vitest";
import { BOT_DIFFICULTY, type BotDifficulty, type HeroType } from "@moba/shared";
import type { Tower } from "@moba/shared/schema";
import { LANE, newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { addBot } from "./heroBot";
import { createHero } from "./heroLifecycle";

const Y = LANE.blue.y;
const MID_X = 1600;

/** Bot vermelho no meio da lane e um herói azul parado a `gap` px à esquerda dele. */
function setup(difficulty: BotDifficulty, heroType: HeroType = "arqueiro", gap = 150, towers = false) {
  const world = newWorld({ towers });
  world.state.botDifficulty = difficulty;
  world.nextRegenAt = Infinity;
  const bot = addBot(world, "bot", "Bot", "red", heroType);
  bot.x = MID_X;
  bot.y = Y;
  const enemy = createHero("p", "P", "blue", "cavaleiro", MID_X - gap, Y);
  world.state.players.set("p", enemy);
  return { world, bot, enemy };
}

function blueOuter(world: World): Tower {
  return [...world.state.towers.values()].find((t) => t.team === "blue" && t.tier === "outer")!;
}

describe("dificuldade dos bots", () => {
  it("o fácil pensa mais devagar que o normal, e o difícil mais rápido", () => {
    const next = (d: BotDifficulty) => {
      const { world } = setup(d, "arqueiro", 600);
      tick(world);
      return world.bots.get("bot")!.nextThinkAt;
    };
    expect(next("facil") - next("normal")).toBe(BOT_DIFFICULTY.facil.thinkMs - BOT_DIFFICULTY.normal.thinkMs);
    expect(next("dificil") - next("normal")).toBe(BOT_DIFFICULTY.dificil.thinkMs - BOT_DIFFICULTY.normal.thinkMs);
  });

  it("topa briga a partir de fightMinHp: com 55% da vida o normal vai, o fácil não", () => {
    for (const [d, fights] of [["normal", true], ["facil", false]] as const) {
      const { world, bot, enemy } = setup(d);
      bot.hp = Math.round(bot.maxHp * 0.55);
      tick(world);
      expect(bot.targetId === enemy.id, d).toBe(fights);
    }
  });

  it("o fácil às vezes deixa a habilidade passar e só pensa nela de novo depois de skillHoldMs", () => {
    const { world, bot } = setup("facil");
    world.random = () => 0.99; // sempre recusa
    tick(world);
    expect(bot.qReadyAt).toBe(0);
    const hold = world.bots.get("bot")!.skillHold?.Q ?? 0;
    expect(hold).toBeGreaterThan(world.state.time);

    world.random = () => 0; // agora aceitaria, mas ainda está segurando
    run(world, BOT_DIFFICULTY.facil.thinkMs + 50);
    if (world.state.time < hold) expect(bot.qReadyAt).toBe(0);
    run(world, BOT_DIFFICULTY.facil.skillHoldMs + BOT_DIFFICULTY.facil.thinkMs);
    expect(bot.qReadyAt).toBeGreaterThan(0);

    const normal = setup("normal");
    normal.world.random = () => 0.99;
    tick(normal.world);
    expect(normal.bot.qReadyAt).toBeGreaterThan(0);
  });

  it("o difícil mira a Bola de fogo onde o alvo vai estar; o normal, onde ele está", () => {
    const aimY = (d: BotDifficulty) => {
      // Fora do raio de briga no primeiro pensamento: só anota onde ele está.
      const { world, enemy } = setup(d, "maga", 330);
      tick(world);
      // Andou para perto e para baixo antes do próximo pensamento.
      enemy.x += 60;
      enemy.y += 30;
      run(world, BOT_DIFFICULTY[d].thinkMs + 50);
      const fireball = [...world.state.projectiles.values()].find((p) => p.kind === "fireball");
      expect(fireball, d).toBeDefined();
      return fireball!.targetY - enemy.y;
    };
    expect(aimY("normal")).toBeCloseTo(0, 0);
    expect(aimY("dificil")).toBeGreaterThan(20);
  });

  it("o difícil persegue debaixo da torre quem morre antes de levar 2 tiros; o normal não", () => {
    const dive = (d: BotDifficulty, enemyHp: number) => {
      const world = newWorld({ towers: true });
      world.state.botDifficulty = d;
      world.nextRegenAt = Infinity;
      const tower = blueOuter(world);
      const bot = addBot(world, "bot", "Bot", "red", "arqueiro");
      bot.x = tower.x + 275;
      bot.y = tower.y;
      const enemy = createHero("p", "P", "blue", "cavaleiro", tower.x + 70, tower.y);
      enemy.hp = enemyHp;
      world.state.players.set("p", enemy);
      tick(world);
      return bot.targetId === enemy.id;
    };
    expect(dive("dificil", 30)).toBe(true);
    expect(dive("normal", 30)).toBe(false);
    // Com a vida cheia não dá tempo antes da torre: nem o difícil vai.
    expect(dive("dificil", 845)).toBe(false);
  });
});
