// Render-se: votação do time (SURRENDER).

import { describe, expect, it } from "vitest";
import { SURRENDER, TICK_MS } from "@moba/shared";
import { MatchRecorder } from "../matchLog";
import { newWorld, run, LANE } from "../testing/world";
import type { World } from "../world";
import { addBot } from "./heroBot";
import { createHero } from "./heroLifecycle";
import { noteDrop, registerHuman } from "./leaver";
import { requestSurrender, surrenderBlockedReason } from "./surrender";

const LATE = SURRENDER.minMinutes * 60_000;

/** Dois humanos no azul e um bot; partida já no tempo mínimo. */
function setup(time = LATE) {
  const world = newWorld();
  world.state.time = time;
  const ana = createHero("ana", "Ana", "blue", "arqueiro", 600, LANE.blue.y);
  const bia = createHero("bia", "Bia", "blue", "maga", 600, LANE.blue.y);
  for (const h of [ana, bia]) {
    world.state.players.set(h.id, h);
    registerHuman(world, h.id);
  }
  addBot(world, "bot", "Bot", "blue", "monge");
  return { world, ana, bia };
}

const surrenderEvents = (world: World) => world.events.filter((e) => e.type === "surrender").map((e) => e.payload);

describe("render-se", () => {
  it("antes do tempo mínimo não abre", () => {
    const { world, ana } = setup(LATE - 1000);
    expect(surrenderBlockedReason(world, "blue")).toBe("cedo");
    expect(requestSurrender(world, ana, true)).toBe(false);
    expect(world.surrenders.size).toBe(0);
  });

  it("precisa de todos os humanos do time: com todos a favor, o time perde por rendição", () => {
    const { world, ana, bia } = setup();
    requestSurrender(world, ana, true);
    expect(world.state.phase).toBe("playing");
    expect(surrenderEvents(world)[0]).toMatchObject({ action: "start", team: "blue", heroId: "ana", yesIds: ["ana"], needed: 2 });
    requestSurrender(world, bia, true);
    expect(world.state.phase).toBe("ended");
    expect(world.state.winner).toBe("red");
    expect(world.state.endReason).toBe("rendicao");
    expect(surrenderEvents(world).map((e) => e.action)).toEqual(["start", "vote", "passed"]);
  });

  it("um não derruba a votação e começa o intervalo", () => {
    const { world, ana, bia } = setup();
    requestSurrender(world, ana, true);
    requestSurrender(world, bia, false);
    expect(world.state.phase).toBe("playing");
    expect(world.surrenders.size).toBe(0);
    const failed = surrenderEvents(world).at(-1)!;
    expect(failed).toMatchObject({ action: "failed", no: 1, cooldownUntil: LATE + SURRENDER.cooldownSeconds * 1000 });
    expect(surrenderBlockedReason(world, "blue")).toBe("intervalo");
    expect(requestSurrender(world, ana, true)).toBe(false);
  });

  it("sem resposta a tempo, falha; depois do intervalo dá para abrir outra", () => {
    const { world, ana } = setup();
    requestSurrender(world, ana, true);
    run(world, SURRENDER.voteSeconds * 1000 + TICK_MS);
    expect(world.surrenders.size).toBe(0);
    expect(surrenderEvents(world).at(-1)?.action).toBe("failed");
    run(world, SURRENDER.cooldownSeconds * 1000);
    expect(surrenderBlockedReason(world, "blue")).toBeUndefined();
    expect(requestSurrender(world, ana, true)).toBe(true);
  });

  it("quem caiu deixa de votar: os que ficaram decidem", () => {
    const { world, ana, bia } = setup();
    requestSurrender(world, ana, true);
    bia.connected = false;
    noteDrop(world, "bia");
    run(world, TICK_MS);
    expect(world.state.endReason).toBe("rendicao");
  });

  it("sozinho no time (com bots), passa na hora", () => {
    const { world, ana, bia } = setup();
    world.state.players.delete(bia.id);
    world.humans.delete(bia.id);
    requestSurrender(world, ana, true);
    expect(world.state.winner).toBe("red");
  });

  it("bot não vota, e um time só de bots não se rende", () => {
    const { world } = setup();
    const red = addBot(world, "r", "R", "red", "cavaleiro");
    expect(surrenderBlockedReason(world, "red")).toBe("sem humanos");
    expect(requestSurrender(world, red, true)).toBe(false);
  });

  it("não vota duas vezes, e 'não' sem votação aberta não abre nada", () => {
    const { world, ana } = setup();
    expect(requestSurrender(world, ana, false)).toBe(false);
    expect(world.surrenders.size).toBe(0);
    requestSurrender(world, ana, true);
    expect(requestSurrender(world, ana, false)).toBe(false);
    expect(world.surrenders.size).toBe(1);
  });

  it("o motivo vai para o registro da partida", () => {
    const { world, ana, bia } = setup();
    const recorder = new MatchRecorder("SALA");
    recorder.start(new Date());
    requestSurrender(world, ana, true);
    requestSurrender(world, bia, true);
    const log = recorder.finish(world, new Date(), world.endReason || "nexus");
    expect(log.endReason).toBe("rendicao");
    expect(log.winner).toBe("red");
  });
});
