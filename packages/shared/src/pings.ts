// Sinais rápidos (pings) entre aliados: o jogador marca um ponto ou uma unidade e o time vê no mapa,
// no minimapa e no feed. Não mudam nada na partida; o servidor só confere o formato, o limite de
// frequência e entrega aos aliados.

/** "sinal" é o genérico ("atenção aqui"); os outros saem da roda (PC) ou do botão de sinais (toque). */
export const PING_KINDS = ["sinal", "atacar", "recuar", "cuidado", "caminho"] as const;
export type PingKind = (typeof PING_KINDS)[number];

export function isPingKind(v: unknown): v is PingKind {
  return typeof v === "string" && (PING_KINDS as readonly string[]).includes(v);
}

/** Texto do sinal no feed. */
export const PING_LABEL: Record<PingKind, string> = {
  sinal: "Atenção aqui",
  atacar: "Atacar",
  recuar: "Recuar!",
  cuidado: "Cuidado!",
  caminho: "A caminho",
};

export const PING = {
  /** Quantos sinais um jogador pode mandar dentro de `windowMs` (o resto é descartado). */
  maxPerWindow: 3,
  windowMs: 3000,
  /** Quanto o sinal fica na tela (ms). */
  showMs: 3000,
} as const;

/** O jogador ainda pode sinalizar agora? `recent` são os horários (ms) dos sinais aceitos dele. */
export function pingAllowed(recent: readonly number[], now: number): boolean {
  return recent.filter((t) => now - t < PING.windowMs).length < PING.maxPerWindow;
}
