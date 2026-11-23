import type Phaser from "phaser";
import { sfx } from "../audio/sfx";
import { loadCameraLock, loadControlScheme, loadQuickAttack, skillKey, type ControlScheme } from "../input/controls";
import { isTouchMode } from "../input/touch";
import { $, mountHtml } from "../ui/dom";

/** Linhas da lista: tecla (ou gesto) e o que faz. */
type Line = readonly [string, string];

const COMMON: readonly Line[] = [
  ["B", "voltar para a base (de novo: desiste)"],
  ["1", "poção de vida"],
  ["I", "loja (na base ou morto)"],
  ["Tab (segurar)", "placar"],
  ["Alt ou G + clique", "sinal para o time (arrastar abre a roda)"],
  ["Esc", "menu da partida"],
  ["F1", "esta lista"],
  ["F8", "relatar um problema"],
  ["M", "liga/desliga o som"],
  ["Scroll", "zoom"],
];

function skills(scheme: ControlScheme): Line {
  const keys = (["Q", "W", "R"] as const).map((s) => skillKey(s, scheme)).join(" / ");
  return [keys, "habilidades (segurar mostra a mira; soltar lança no cursor)"];
}

/** Controles do esquema de mouse (com as opções de ataque rápido e câmera presa do menu inicial). */
function mouseLines(): Line[] {
  const quick = loadQuickAttack();
  const lock = loadCameraLock();
  return [
    ["Botão direito", "andar / atacar (segurando, o herói segue o cursor)"],
    quick ? ["A", "atacar andando até o cursor"] : ["A + clique esquerdo", "atacar andando até o ponto"],
    skills("mouse"),
    ["S", "parar"],
    ["Arrastar (esquerdo ou meio)", lock ? "espiar o mapa (ao soltar, a câmera volta ao herói)" : "mover a câmera"],
    ...(lock ? [] : [["Espaço", "centralizar no herói"] as Line]),
    ["Espaço (morto)", "câmera nos aliados vivos, um de cada vez"],
    ["Y", `câmera presa no herói (agora ${lock ? "ligada" : "desligada"})`],
    ...COMMON,
  ];
}

function wasdLines(): Line[] {
  return [
    ["WASD ou setas", "andar"],
    ["Clique no inimigo", "atacar (sem parar de andar)"],
    ["Botão direito no chão", "andar até o ponto"],
    skills("wasd"),
    ["Botão do meio (arrastar)", "espiar o mapa (ao soltar, a câmera volta ao herói)"],
    ["Espaço (morto)", "câmera nos aliados vivos, um de cada vez"],
    ...COMMON,
  ];
}

const TOUCH_LINES: readonly Line[] = [
  ["Joystick (esquerda)", "andar"],
  ["Atacar", "ataca o alvo mais perto (arrastar mira e trava o alvo)"],
  ["Minion", "último golpe no minion ou monstro com menos vida"],
  ["Q / W / R", "tocar lança no alvo; arrastar mira; soltar em Cancelar desiste"],
  ["Poção e base", "botões pequenos ao lado do Q"],
  ["Sinais", "botão acima da poção: Recuar, Cuidado, Atacar, A caminho"],
  ["Arrastar no mapa", "espiar (ao soltar, a câmera volta); pinça: zoom"],
  ["Placar (morto)", "tocar num aliado vivo leva a câmera até ele"],
  ["Loja, Placar, ···", "canto de cima à direita"],
];

/** Título e linhas do esquema em uso. */
export function controlsHelp(): { title: string; lines: readonly Line[] } {
  if (isTouchMode()) return { title: "Controles (toque)", lines: TOUCH_LINES };
  return loadControlScheme() === "wasd"
    ? { title: "Controles (teclado WASD)", lines: wasdLines() }
    : { title: "Controles (mouse)", lines: mouseLines() };
}

const SEEN_KEY = "moba:partidasJogadas";

/** Partidas jogadas até o fim neste navegador (o "F1: controles" some depois da primeira). */
export function loadMatchesPlayed(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function countMatchPlayed(): void {
  try {
    localStorage.setItem(SEEN_KEY, String(loadMatchesPlayed() + 1));
  } catch {
    // sem storage: o aviso continua aparecendo
  }
}

/** Painel com os controles do esquema em uso (F1 ou "Controles" no menu da partida). O jogo continua por trás. */
export class ControlsPanel {
  private readonly panel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly list: HTMLElement;

  constructor(scene: Phaser.Scene) {
    const root = mountHtml(
      scene,
      `<div class="panel narrow controls-help" hidden>
        <div class="shop-head">
          <h2 data-title>Controles</h2>
          <button data-close title="Fechar (Esc)">✕</button>
        </div>
        <dl class="controls-list" data-list></dl>
      </div>`,
    );
    this.panel = $(root, ".controls-help");
    this.title = $(root, "[data-title]");
    this.list = $(root, "[data-list]");
    $(root, "[data-close]").addEventListener("click", () => this.setOpen(false));
    this.panel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") this.setOpen(false);
    });
  }

  get open(): boolean {
    return !this.panel.hidden;
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  setOpen(open: boolean): void {
    if (this.open === open) return;
    sfx.play("click");
    if (open) this.render();
    this.panel.hidden = !open;
  }

  /** Refeito a cada abertura: o esquema e as opções (Y) podem ter mudado. */
  private render(): void {
    const { title, lines } = controlsHelp();
    this.title.textContent = title;
    this.list.innerHTML = lines.map(([key, what]) => `<dt>${key}</dt><dd>${what}</dd>`).join("");
  }
}
