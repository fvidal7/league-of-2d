import { describe, expect, it } from "vitest";
import { PING } from "@moba/shared";
import { Minion } from "@moba/shared/schema";
import { LANE, newWorld, run } from "../testing/world";
import { createHero } from "./heroLifecycle";
import { acceptPing } from "./pings";

const Y = LANE.blue.y;

function setup() {
  const world = newWorld();
  const me = createHero("eu", "eu", "blue", "maga", 1500, Y);
  const enemy = createHero("ini", "ini", "red", "arqueiro", 1700, Y);
  world.state.players.set("eu", me);
  world.state.players.set("ini", enemy);
  return { world, me, enemy };
}

const at = (kind: "sinal" | "atacar" = "sinal", targetId = "") => ({ kind, x: 1600, y: Y, targetId });

describe("sinais rápidos", () => {
  it("monta o sinal com o ponto e quem sinalizou", () => {
    const { world, me } = setup();
    expect(acceptPing(world, me, at())).toEqual({ kind: "sinal", heroId: "eu", x: 1600, y: Y, targetId: "" });
  });

  it("marcando uma unidade, vale a posição dela no servidor", () => {
    const { world, me, enemy } = setup();
    const ping = acceptPing(world, me, at("atacar", "ini"));
    expect(ping?.targetId).toBe("ini");
    expect(ping?.x).toBe(Math.round(enemy.x));
  });

  it("herói inimigo escondido no arbusto não vira alvo (não entrega onde ele está)", () => {
    const { world, me, enemy } = setup();
    enemy.hidden = true;
    const ping = acceptPing(world, me, at("atacar", "ini"));
    expect(ping?.targetId).toBe("");
    expect(ping?.x).toBe(1600);
  });

  it("alvo morto ou que não existe vira só o ponto", () => {
    const { world, me } = setup();
    const m = new Minion();
    m.id = "m1";
    m.dead = true;
    world.state.minions.set("m1", m);
    expect(acceptPing(world, me, at("atacar", "m1"))?.targetId).toBe("");
    expect(acceptPing(world, me, at("atacar", "nada"))?.targetId).toBe("");
  });

  it("morto também sinaliza", () => {
    const { world, me } = setup();
    me.dead = true;
    expect(acceptPing(world, me, at())).not.toBeNull();
  });

  it("limita a frequência por jogador e libera depois da janela", () => {
    const { world, me, enemy } = setup();
    for (let i = 0; i < PING.maxPerWindow; i++) expect(acceptPing(world, me, at())).not.toBeNull();
    expect(acceptPing(world, me, at())).toBeNull();
    // O limite é de cada um.
    expect(acceptPing(world, enemy, at())).not.toBeNull();
    run(world, PING.windowMs);
    expect(acceptPing(world, me, at())).not.toBeNull();
  });

  it("ponto fora do mapa fica na borda", () => {
    const { world, me } = setup();
    const ping = acceptPing(world, me, { kind: "sinal", x: -50, y: 1e9, targetId: "" });
    expect(ping?.x).toBe(0);
    expect(ping?.y).toBe(world.grid.heightPx - 1);
  });
});
