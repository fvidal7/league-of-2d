import { RTT, type ServerEvents } from "@moba/shared";
import { sendCommand, type MatchRoom } from "./connection";

/**
 * Mede o atraso até o servidor (ver RTT): a cada `RTT.intervalMs` manda o relógio local e, na
 * resposta, guarda quanto levou a volta. A medida seguinte leva o valor junto, para o servidor pôr
 * no placar. Criado pela cena da partida, que o para ao fechar.
 */
export class RttMeter {
  /** Último atraso de ida e volta medido, em ms (0 = ainda nenhum). */
  ms = 0;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly off: () => void;

  constructor(private readonly room: MatchRoom) {
    this.off = room.onMessage("rtt", (e: ServerEvents["rtt"]) => {
      const took = performance.now() - e.t;
      // Resposta de antes de recarregar a página (outro relógio) ou absurda: ignora.
      if (took >= 0 && took < 60_000) this.ms = took;
    });
    this.timer = setInterval(() => this.send(), RTT.intervalMs);
    this.send();
  }

  stop(): void {
    clearInterval(this.timer);
    this.off();
  }

  private send(): void {
    // Sem conexão (caiu, reconectando): espera a próxima.
    if (this.room.connection?.isOpen === false) return;
    sendCommand(this.room, "rtt", { t: performance.now(), ping: Math.round(this.ms) });
  }
}
