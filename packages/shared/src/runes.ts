// Contas da captura da runa, iguais no servidor (que decide) e no cliente (que desenha o anel).

/** Campos de captura de uma runa (ver Rune no schema). */
export interface RuneCapture {
  capTeam: string;
  capProgress: number;
  capAt: number;
  capRate: number;
}

/** Progresso da captura (0 a 1) no horário `time`. */
export function captureProgress(rune: RuneCapture, time: number): number {
  if (!rune.capTeam) return 0;
  const p = rune.capProgress + (rune.capRate * Math.max(0, time - rune.capAt)) / 1000;
  return Math.max(0, Math.min(1, p));
}
