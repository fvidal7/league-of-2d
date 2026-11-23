// Dicas curtas do jogo: a tela de carregamento sorteia uma. As dicas da primeira partida (6.4 do plano
// beta) e o "Como jogar" (6.1) vão usar a mesma lista.

export interface Tip {
  text: string;
  /** Só no PC (teclado e mouse) ou só no toque; sem isso, vale para os dois. */
  only?: "pc" | "touch";
}

export const TIPS: readonly Tip[] = [
  { text: "Dê o último golpe nos minions inimigos: cada um vale 20 de ouro (o super minion, 50)." },
  { text: "Torres priorizam quem ataca um herói aliado perto delas. Cuidado ao mergulhar." },
  { text: "Dentro de um arbusto você fica invisível para o time inimigo até atacar ou chegar perto de alguém." },
  { text: "A runa aparece aos 1:00 na ilha do rio de baixo. Fique no círculo sem inimigos para capturar." },
  { text: "O Ciclope desperta aos 3:00. Quem dá o último golpe ganha a Bênção para o time todo." },
  { text: "Os acampamentos da selva voltam mais fortes, e dão mais ouro e XP, a cada vez que são limpos." },
  { text: "Na base, a vida e a mana voltam rápido e a loja funciona. Morto, também dá para comprar." },
  { text: "A torre interna fica protegida enquanto a externa da mesma lane estiver de pé." },
  { text: "Quem está em sequência de abates vale mais ouro: encerrar a sequência dele compensa." },
  { text: "Envenenado recebe menos cura. Fuja do Switch quando estiver com bolhas verdes." },
  { text: "Pedir a habilidade um pouco antes da recarga acabar funciona: ela sai assim que puder." },
  { text: "B volta para a base em 5 s. Levar dano, andar ou atacar cancela.", only: "pc" },
  { text: "Segure Q, W ou R para ver a mira e solte para lançar no cursor.", only: "pc" },
  { text: "A + clique no chão anda até lá atacando o que aparecer no caminho.", only: "pc" },
  { text: "Segure Tab para ver o placar; F1 mostra todos os controles.", only: "pc" },
  { text: "Alt ou G + clique manda um sinal para o time. Arrastar abre a roda de sinais.", only: "pc" },
  { text: "Arraste o botão de uma habilidade para mirar; tocar lança sozinho no alvo mais provável.", only: "touch" },
  { text: "Arraste o botão de Atacar para escolher e travar o alvo.", only: "touch" },
  { text: "O botão Minion ataca o minion com menos vida no alcance: bom para o último golpe.", only: "touch" },
];

/** Uma dica sorteada para o tipo de controle (`random` de 0 a 1, para testar). */
export function randomTip(touch: boolean, random: number = Math.random()): string {
  const fits = TIPS.filter((t) => !t.only || t.only === (touch ? "touch" : "pc"));
  return fits[Math.min(fits.length - 1, Math.floor(random * fits.length))]!.text;
}
