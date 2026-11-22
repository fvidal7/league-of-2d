import { describe, expect, it } from "vitest";
import { HEROES, INPUT_BUFFER, type HeroType } from "@moba/shared";
import { LANE, newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { clearCastBuffer, requestCast } from "./castBuffer";
import { createHero } from "./heroLifecycle";
import { castSkill } from "./skills";
import { stun } from "./status";

const Y = LANE.blue.y;
const X = 1500; // meio da lane azul, longe das torres
const AIM = { x: X + 200, y: Y };

function hero(world: World, type: HeroType = "maga") {
  const h = createHero("m", "m", "blue", type, X, Y);
  h.level = 5; // W e R liberadas
  world.state.players.set("m", h);
  return h;
}

function setup() {
  const world = newWorld();
  world.nextRegenAt = Infinity; // mana exata
  return world;
}

const manaAfterOneQ = HEROES.maga.mana - HEROES.maga.skills.Q.manaCost;

describe("habilidade pedida um pouco antes de poder sair", () => {
  it("recarga acabando: guarda o pedido e lança assim que volta", () => {
    const world = setup();
    const m = hero(world);
    expect(castSkill(world, m, "Q", AIM)).toBe(true);
    // Faltando menos que a janela para a recarga acabar.
    run(world, m.qReadyAt - world.state.time - INPUT_BUFFER.castMs / 2);
    expect(requestCast(world, m, "Q", AIM)).toBe(false);
    expect(world.castBuffer.has("m")).toBe(true);
    run(world, INPUT_BUFFER.castMs);
    expect(world.castBuffer.has("m")).toBe(false);
    expect(m.mana).toBe(manaAfterOneQ - HEROES.maga.skills.Q.manaCost);
    expect(m.qReadyAt).toBeGreaterThan(world.state.time);
  });

  it("recarga longe de acabar: descarta como antes", () => {
    const world = setup();
    const m = hero(world);
    castSkill(world, m, "Q", AIM);
    expect(requestCast(world, m, "Q", AIM)).toBe(false);
    expect(world.castBuffer.has("m")).toBe(false);
  });

  it("atordoado quase no fim: sai quando o atordoar passa", () => {
    const world = setup();
    const m = hero(world);
    stun(world, m, INPUT_BUFFER.castMs / 2 / 1000);
    expect(requestCast(world, m, "Q", AIM)).toBe(false);
    expect(world.castBuffer.has("m")).toBe(true);
    run(world, INPUT_BUFFER.castMs);
    expect(m.mana).toBe(manaAfterOneQ);
  });

  it("sem mana não guarda", () => {
    const world = setup();
    const m = hero(world);
    m.mana = 0;
    expect(requestCast(world, m, "Q", AIM)).toBe(false);
    expect(world.castBuffer.has("m")).toBe(false);
  });

  it("o pedido mais novo substitui o guardado e o stop desiste", () => {
    const world = setup();
    const m = hero(world);
    castSkill(world, m, "Q", AIM);
    castSkill(world, m, "W", AIM);
    m.qReadyAt = m.wReadyAt = world.state.time + INPUT_BUFFER.castMs / 2;
    requestCast(world, m, "Q", AIM);
    requestCast(world, m, "W", AIM);
    expect(world.castBuffer.get("m")?.slot).toBe("W");
    clearCastBuffer(world, "m");
    run(world, INPUT_BUFFER.castMs);
    expect(m.wReadyAt).toBeLessThanOrEqual(world.state.time);
  });

  it("vence depois da janela sem lançar", () => {
    const world = setup();
    const m = hero(world);
    castSkill(world, m, "Q", AIM);
    m.qReadyAt = world.state.time + INPUT_BUFFER.castMs / 2;
    requestCast(world, m, "Q", AIM);
    // A recarga é empurrada para longe (ex.: outra regra) e o pedido vence.
    m.qReadyAt = world.state.time + 10_000;
    run(world, INPUT_BUFFER.castMs + 100);
    expect(world.castBuffer.has("m")).toBe(false);
    expect(m.mana).toBe(manaAfterOneQ);
  });

  it("no meio de um avanço, guarda e lança quando ele acaba", () => {
    const world = setup();
    const c = hero(world, "cavaleiro");
    expect(castSkill(world, c, "Q", AIM)).toBe(true);
    expect(world.dashes.has("m")).toBe(true);
    const before = c.mana;
    tick(world);
    expect(requestCast(world, c, "W", AIM)).toBe(false);
    expect(world.castBuffer.has("m")).toBe(true);
    run(world, INPUT_BUFFER.castMs);
    expect(c.mana).toBe(before - HEROES.cavaleiro.skills.W.manaCost);
  });
});
