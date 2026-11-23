// Chat do lobby: limpa o texto, limita a frequência por jogador e guarda as últimas mensagens da sala
// (para quem entra depois). Fica fora do estado sincronizado: as mensagens vão como evento `chat`.

import { LOBBY, type ChatLine, type Team } from "@moba/shared";

/** Caracteres de controle e invisíveis (de largura zero, troca de direção do texto, quebra de linha Unicode). */
const INVISIBLE = new RegExp("[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]", "g");

/**
 * Texto aceito no chat: sem caracteres de controle, espaços seguidos viram um só, aparado e cortado
 * em LOBBY.chatMaxLength. Null se não for texto ou ficar vazio.
 */
export function cleanChatText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return [...text].slice(0, LOBBY.chatMaxLength).join("");
}

/** Chat de uma sala: o histórico e quando cada jogador mandou as últimas mensagens. */
export class LobbyChat {
  private readonly lines: ChatLine[] = [];
  private readonly sentAt = new Map<string, number[]>();
  private nextId = 1;

  /**
   * Tenta mandar uma mensagem. Devolve a linha (para a sala espalhar) ou null se o texto não vale ou
   * o jogador passou de LOBBY.chatBurst mensagens em LOBBY.chatWindowSeconds.
   */
  post(sender: { id: string; name: string; team: string }, raw: unknown, nowMs: number): ChatLine | null {
    const text = cleanChatText(raw);
    if (!text) return null;
    const windowMs = LOBBY.chatWindowSeconds * 1000;
    const recent = (this.sentAt.get(sender.id) ?? []).filter((t) => nowMs - t < windowMs);
    if (recent.length >= LOBBY.chatBurst) {
      this.sentAt.set(sender.id, recent);
      return null;
    }
    recent.push(nowMs);
    this.sentAt.set(sender.id, recent);
    const line: ChatLine = { id: this.nextId++, heroId: sender.id, name: sender.name, team: sender.team as Team, text };
    this.lines.push(line);
    if (this.lines.length > LOBBY.chatHistory) this.lines.shift();
    return line;
  }

  /** As últimas mensagens, da mais velha para a mais nova. */
  history(): ChatLine[] {
    return this.lines.map((l) => ({ ...l }));
  }

  /** O jogador saiu: esquece a contagem dele (as mensagens ficam no histórico). */
  forget(id: string): void {
    this.sentAt.delete(id);
  }
}
