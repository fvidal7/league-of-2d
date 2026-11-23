// Ajudas de texto sem o Phaser (testáveis no Node).

/** Escapa texto vindo de jogadores (nomes) antes de pôr no HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}
