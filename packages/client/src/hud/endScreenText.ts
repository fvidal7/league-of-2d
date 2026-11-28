// Textos da tela de fim (sem o Phaser, para testar no Node).

import type { MatchSummary } from "@moba/shared";

/** Número curto para a tabela: 12.345 → "12,3 mil". */
export function shortNumber(n: number): string {
  if (n < 10_000) return String(Math.round(n));
  return `${(n / 1000).toFixed(1).replace(".", ",")} mil`;
}

/** Linha embaixo do título: por que acabou, do ponto de vista de quem vê. */
export function endReasonText(summary: Pick<MatchSummary, "endReason">, won: boolean): string {
  switch (summary.endReason) {
    case "rendicao":
      return won ? "O time inimigo se rendeu" : "Seu time se rendeu";
    case "nexus":
      return won ? "O nexus inimigo caiu" : "Seu nexus caiu";
    case "abates":
      return won ? "Seu time chegou aos abates primeiro" : "O time inimigo chegou aos abates primeiro";
    case "zona":
      return won ? "Seu time dominou a zona" : "O time inimigo dominou a zona";
    case "gemas":
      return won ? "Seu time segurou as gemas" : "O time inimigo segurou as gemas";
    case "tempo":
      return won ? "Na frente quando o tempo acabou" : "Atrás quando o tempo acabou";
    default:
      return "";
  }
}
