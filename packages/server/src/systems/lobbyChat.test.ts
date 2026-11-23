import { describe, expect, it } from "vitest";
import { LOBBY } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { createHero } from "./heroLifecycle";
import { canKick } from "./lobby";
import { LobbyChat, cleanChatText } from "./lobbyChat";

const ANA = { id: "a", name: "Ana", team: "blue" };

describe("chat do lobby", () => {
  it("limpa o texto: sem controle nem invisíveis, espaços juntos e no máximo o tamanho", () => {
    expect(cleanChatText("  oi\n\n  gente\t!  ")).toBe("oi gente !");
    expect(cleanChatText("a​b‮c")).toBe("a b c");
    expect(cleanChatText("   ")).toBeNull();
    expect(cleanChatText(42)).toBeNull();
    expect([...cleanChatText("é".repeat(500))!]).toHaveLength(LOBBY.chatMaxLength);
  });

  it("limita a frequência por jogador e libera depois da janela", () => {
    const chat = new LobbyChat();
    for (let i = 0; i < LOBBY.chatBurst; i++) expect(chat.post(ANA, `m${i}`, i)).not.toBeNull();
    expect(chat.post(ANA, "demais", 100)).toBeNull();
    // Outro jogador não é afetado.
    expect(chat.post({ id: "b", name: "Beto", team: "red" }, "oi", 100)).not.toBeNull();
    expect(chat.post(ANA, "agora sim", LOBBY.chatWindowSeconds * 1000 + 1)).not.toBeNull();
  });

  it("guarda as últimas mensagens em ordem, com id crescente", () => {
    const chat = new LobbyChat();
    const total = LOBBY.chatHistory + 3;
    for (let i = 0; i < total; i++) chat.post({ ...ANA, id: `p${i}` }, `m${i}`, 0);
    const lines = chat.history();
    expect(lines).toHaveLength(LOBBY.chatHistory);
    expect(lines[0]!.text).toBe("m3");
    expect(lines.at(-1)).toMatchObject({ id: total, heroId: `p${total - 1}`, name: "Ana", team: "blue", text: `m${total - 1}` });
  });
});

describe("tirar da sala", () => {
  function room() {
    const state = new MatchState();
    for (const id of ["dono", "b", "boneco"]) state.players.set(id, createHero(id, id, "blue", "cavaleiro", 0, 0));
    state.hostId = "dono";
    return state;
  }
  const rules = { ignoreIds: new Set(["boneco"]) };

  it("só o dono, só no lobby, nunca ele mesmo nem quem não está na sala", () => {
    const state = room();
    expect(canKick(state, "dono", "b", rules)).toBe(true);
    expect(canKick(state, "b", "dono", rules)).toBe(false);
    expect(canKick(state, "dono", "dono", rules)).toBe(false);
    expect(canKick(state, "dono", "ninguem", rules)).toBe(false);
    expect(canKick(state, "dono", "boneco", rules)).toBe(false);
    state.phase = "playing";
    expect(canKick(state, "dono", "b", rules)).toBe(false);
  });
});
