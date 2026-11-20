import { describe, expect, it } from "vitest";
import { LOBBY } from "@moba/shared";
import { BOT_NAMES, pickBotNames } from "./botNames";

describe("nomes dos bots", () => {
  it("sorteia da lista sem repetir", () => {
    const names = pickBotNames(5, []);
    expect(new Set(names).size).toBe(5);
    for (const n of names) expect(BOT_NAMES).toContain(n);
  });

  it("não pega o nome de um jogador (sem diferenciar maiúsculas)", () => {
    for (let i = 0; i < 20; i++) expect(pickBotNames(BOT_NAMES.length - 1, ["golps"])).not.toContain("Golps");
  });

  it("acabando a lista, completa com Bot N", () => {
    const names = pickBotNames(BOT_NAMES.length + 2, ["Bot 1"]);
    expect(names).toHaveLength(BOT_NAMES.length + 2);
    expect(names.slice(-2)).toEqual(["Bot 2", "Bot 3"]);
  });

  it("todos cabem no limite de nome do lobby", () => {
    for (const n of BOT_NAMES) expect(n.length).toBeLessThanOrEqual(LOBBY.maxNameLength);
  });
});
