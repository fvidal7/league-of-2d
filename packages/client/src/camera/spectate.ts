// Câmera de quem está morto: Espaço (ou um toque no retrato de um aliado, no placar) leva a câmera
// aos aliados vivos, um de cada vez.

/** Evento do jogo (HUD → partida): leva a câmera de quem está morto até este aliado. Arg: id do herói. */
export const SPECTATE_EVENT = "camera:spectate";

/** O mínimo de um herói que a escolha precisa (o Hero do estado serve). */
export interface SpectateHero {
  id: string;
  team: string;
  dead: boolean;
}

/** Aliados vivos (sem o próprio herói), na ordem do estado. */
export function livingAllies(heroes: Iterable<SpectateHero>, myId: string, myTeam: string): string[] {
  const ids: string[] = [];
  for (const h of heroes) if (h.id !== myId && h.team === myTeam && !h.dead) ids.push(h.id);
  return ids;
}

/**
 * Próximo aliado vivo depois de `current` (o primeiro, se `current` não é um deles); dá a volta.
 * `undefined` quando não há aliado vivo.
 */
export function nextSpectateTarget(
  heroes: Iterable<SpectateHero>,
  myId: string,
  myTeam: string,
  current: string,
): string | undefined {
  const ids = livingAllies(heroes, myId, myTeam);
  if (ids.length === 0) return undefined;
  const at = ids.indexOf(current);
  return ids[(at + 1) % ids.length];
}
