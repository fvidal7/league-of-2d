import Phaser from "phaser";

/**
 * Monta um pedaço de HTML na camada #ui (por cima do canvas) enquanto a cena estiver ativa.
 * Ao desligar a cena, o HTML é removido sozinho.
 */
export function mountHtml(scene: Phaser.Scene, html: string): HTMLElement {
  const host = document.getElementById("ui");
  if (!host) throw new Error("Elemento #ui não existe no index.html");
  const root = document.createElement("div");
  root.className = "ui-root";
  root.style.display = "contents";
  root.innerHTML = html;
  host.appendChild(root);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => root.remove());
  return root;
}

/** Busca um elemento pelo seletor dentro de `root`, falhando alto se não existir. */
export function $<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Elemento "${selector}" não encontrado`);
  return el;
}

/** Escapa texto vindo de jogadores (nomes) antes de pôr no HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}
