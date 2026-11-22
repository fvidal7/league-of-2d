// Nomes dos bots: cada partida sorteia da lista, sem repetir nem pegar o nome de um jogador.
// Quando a lista acaba (mais bots que nomes), o resto vira "Bot N".

/** Bot que joga de Solane sempre se chama assim (homenagem); os outros bots não usam esse nome. */
export const SOLANE_BOT_NAME = "Balonelson";

export const BOT_NAMES: readonly string[] = [
  "Golps",
  "Alan_Vascao4ever",
  "Patricia",
  "Robzcleidson",
  "Zimbabue",
  "Pierce da ANDRZ",
];

/**
 * Sorteia `count` nomes da lista, pulando os já usados na sala (sem diferenciar maiúsculas).
 * Faltando nome, completa com "Bot N" (também sem repetir).
 */
export function pickBotNames(count: number, taken: Iterable<string>, rng: () => number = Math.random): string[] {
  const used = new Set([...taken].map((n) => n.trim().toLowerCase()));
  const pool = BOT_NAMES.filter((n) => !used.has(n.toLowerCase()));
  // Fisher-Yates: embaralha e pega do começo.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const out = pool.slice(0, count);
  for (let n = 1; out.length < count; n++) {
    const name = `Bot ${n}`;
    if (!used.has(name.toLowerCase()) && !out.includes(name)) out.push(name);
  }
  return out;
}
