import type Phaser from "phaser";
import { HEROES, ITEMS, SHOP, isItemId, killBounty, netWorth, type HeroType } from "@moba/shared";
import type { Hero, MatchState } from "@moba/shared/schema";
import { $, escapeHtml, mountHtml } from "../ui/dom";
import { pingColor, towersTaken } from "./names";
import { COIN_ICON, heroFace, itemIcon } from "../ui/icons";

/** O toque que abriu o placar solta um "click" ao levantar o dedo, já em cima dele: ignora por este tempo. */
const OPEN_GRACE_MS = 400;

const TEAM_TITLE: Record<string, string> = { blue: "Time azul", red: "Time vermelho" };

function itemCells(items: Iterable<string>): string {
  const ids = [...items];
  const cells: string[] = [];
  for (let i = 0; i < SHOP.slots; i++) {
    const id = ids[i];
    cells.push(
      id && isItemId(id)
        ? `<span class="cell small" title="${ITEMS[id].name}"><img src="${itemIcon(id)}" alt="" /></span>`
        : `<span class="cell small empty"></span>`,
    );
  }
  return cells.join("");
}

/** Em sequência: quanto de ouro a mais ganha quem o abater (killBounty). */
function bountyBadge(streak: number): string {
  const bounty = killBounty(streak);
  if (bounty <= 0) return "";
  return `<small class="board-bounty" title="Sequência de ${streak} abates: vale +${bounty} de ouro">+${bounty}</small>`;
}

/** Atraso do jogador; bots (e quem um bot assumiu) não têm. */
function pingCell(h: Hero): string {
  if (h.ping <= 0 || h.botControlled) return `<span class="board-ping muted">—</span>`;
  return `<span class="board-ping" style="color:${pingColor(h.ping)}">${h.ping}</span>`;
}

/** Segundos até renascer, por cima do retrato de quem está morto. */
function respawnBadge(h: Hero, time: number): string {
  if (!h.dead || h.respawnAt <= 0) return "";
  return `<i class="board-respawn">${Math.max(0, Math.ceil((h.respawnAt - time) / 1000))}</i>`;
}

/** `watchable`: estou morto e ele é um aliado vivo (tocar leva a câmera até ele). */
function row(h: Hero, myId: string, watchable: boolean, time: number): string {
  const heroName = HEROES[h.heroType as HeroType]?.displayName ?? h.heroType;
  const watch = watchable ? ` watchable" data-watch="${escapeHtml(h.id)}" title="Ver ${escapeHtml(h.name)}` : "";
  // Ouro total = patrimônio (ouro na mão + preço dos itens), para comparar quem está mais forte.
  return `<div class="board-row${h.id === myId ? " me" : ""}${h.dead ? " dead" : ""}${watch}">
    <span class="board-face"><img src="${heroFace(h.heroType)}" alt="" /><b>${h.level}</b>${respawnBadge(h, time)}</span>
    <span class="board-name">${escapeHtml(h.name)}${h.botControlled ? " (bot)" : ""}<small>${heroName}</small></span>
    <span class="board-kd">${h.kills}/${h.deaths}/${h.assists}${bountyBadge(h.streak)}</span>
    <span class="board-cs">${h.cs}</span>
    <span class="board-gold"><img class="coin" src="${COIN_ICON}" alt="" />${netWorth(h)}</span>
    ${pingCell(h)}
    <span class="board-items">${itemCells(h.items)}</span>
  </div>`;
}

/** Placar com todos os jogadores, em HTML por cima do jogo (Tab durante a partida e na tela de fim). */
export class Scoreboard {
  private readonly panel: HTMLElement;
  private readonly body: HTMLElement;
  private lastKey = "";
  /** Quando passou a fechar com toque (o "click" do próprio toque que abriu não pode fechar). */
  private closableSince = 0;

  /**
   * `onClose`: o placar aberto pelo botão do toque fecha pelo ✕ no canto de cima. `onWatch`: morto,
   * tocar num aliado vivo (só com o placar do toque, que recebe o toque) leva a câmera até ele.
   */
  constructor(scene: Phaser.Scene, onClose: () => void, onWatch: (heroId: string) => void) {
    const root = mountHtml(
      scene,
      `<div class="panel scoreboard" hidden><button class="close board-close" data-close title="Fechar">✕</button><div data-board></div></div>`,
    );
    this.panel = $(root, ".scoreboard");
    this.body = $(root, "[data-board]");
    $(root, "[data-close]").addEventListener("click", () => {
      if (this.panel.classList.contains("closable") && performance.now() - this.closableSince > OPEN_GRACE_MS) onClose();
    });
    this.body.addEventListener("click", (e) => {
      const rowEl = (e.target as HTMLElement).closest<HTMLElement>("[data-watch]");
      if (!rowEl || performance.now() - this.closableSince <= OPEN_GRACE_MS) return;
      onWatch(rowEl.dataset.watch!);
    });
  }

  /**
   * Aberto pelo botão "Placar" do toque: ele cobre a tela (e o próprio botão), então passa a
   * receber o toque (para o jogo não pegar por trás) e mostra o ✕ para fechar. Pelo Tab segurado
   * continua sem pegar o mouse.
   */
  setClosable(closable: boolean): void {
    if (closable && !this.panel.classList.contains("closable")) this.closableSince = performance.now();
    this.panel.classList.toggle("closable", closable);
  }

  setVisible(visible: boolean): void {
    if (this.panel.hidden === !visible) return;
    this.panel.hidden = !visible;
    this.lastKey = "";
  }

  /** No fim da partida o placar fica mais baixo (o título e o botão do Phaser ficam em volta). */
  setEndScreen(end: boolean): void {
    this.panel.classList.toggle("end", end);
  }

  update(state: MatchState, myId: string): void {
    if (this.panel.hidden) return;
    const teams: Record<string, Hero[]> = { blue: [], red: [] };
    state.players.forEach((h) => teams[h.team]?.push(h));
    const me = state.players.get(myId);
    const watching = !!me?.dead && state.phase === "playing";
    const kills: Record<string, number> = { blue: state.killsBlue, red: state.killsRed };
    const towers = [...state.towers.values()];
    const html = (["blue", "red"] as const)
      .map(
        (team) => `<section class="board-team ${team}">
          <h3>${TEAM_TITLE[team]} <span>${kills[team]} abates · ${plural(towersTaken(towers, team), "torre derrubada", "torres derrubadas")}</span></h3>
          <div class="board-row head"><span></span><span>Jogador</span><span>K / D / A</span><span class="board-cs" title="Últimos golpes em minions e monstros">Minions</span><span>Ouro total</span><span class="board-ping" title="Atraso até o servidor (ms)">Ping</span><span>Itens</span></div>
          ${teams[team]!.map((h) => row(h, myId, watching && h.team === me!.team && h.id !== myId && !h.dead, state.time)).join("")}
        </section>`,
      )
      .join("");
    if (html === this.lastKey) return;
    this.lastKey = html;
    this.body.innerHTML = html;
  }
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
