// Textos do "Como jogar" do menu inicial: objetivo, mapa, controles do esquema em uso e dicas.
// Os números vêm do balance.ts, para o texto não ficar velho quando o balanceamento mudar.

import { CAMP, GOLD, MONSTER, RECALL, RUNE, SKILL_UNLOCK_LEVEL, SURRENDER, WAVE, XP } from "@moba/shared";
import { escapeHtml } from "./text";
import { TIPS } from "./tips";

/** Uma aba do Como jogar: id, título e o HTML do conteúdo. */
export interface HowToSection {
  id: "objetivo" | "mapa" | "controles" | "dicas";
  title: string;
  html: string;
}

/** Linhas de controle (tecla ou gesto, o que faz), como em `controlsHelp`. */
export type ControlLines = readonly (readonly [string, string])[];

/** Segundos em "m:ss" (60 → "1:00"). */
export function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const list = (items: readonly string[]) => `<ul class="howto-list">${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

function objective(touch: boolean): string {
  const recall = touch ? "o botão de base" : "a tecla B";
  return list([
    "Dois times: o <b class=\"team-blue\">azul</b> começa à esquerda e o <b class=\"team-red\">vermelho</b> à direita. " +
      "<b>Vence quem destruir o nexus inimigo</b>, o cristal no fundo da base dele.",
    "As torres caem em ordem: a interna fica protegida enquanto a externa da mesma lane estiver de pé, e o nexus " +
      "enquanto todas as internas do time estiverem de pé. O escudo azul em volta mostra quem ainda não leva dano.",
    `A cada ${WAVE.intervalSeconds} s sai uma onda de minions de cada base. Deixe eles apanharem da torre inimiga ` +
      "primeiro: a torre prioriza quem ataca um herói perto dela.",
    `Ouro: ${GOLD.start} no começo, ${GOLD.minionLastHit} por último golpe em minion, ${GOLD.heroKill} por abate, ` +
      `${GOLD.towerPerTeamMember} por torre para o time todo e um pouco por segundo. A loja só funciona na base ou morto.`,
    `Habilidades: Q desde o nível ${SKILL_UNLOCK_LEVEL.Q}, W a partir do ${SKILL_UNLOCK_LEVEL.W} e R a partir do ` +
      `${SKILL_UNLOCK_LEVEL.R}. O nível máximo é ${XP.maxLevel}.`,
    `Machucado? Use ${recall} para voltar para casa em ${RECALL.channelSeconds} s: na base a vida e a mana voltam rápido.`,
    `A partir de ${clock(SURRENDER.minMinutes * 60)}, o time pode votar para se render pelo menu da partida.`,
  ]);
}

function map(): string {
  return list([
    "<b>Formatos:</b> 1v1 e 2v2 numa lane só; 3v3 e 4v4 em duas lanes (cima e baixo), com a selva no meio.",
    "<b>Base e loja:</b> o retângulo contornado em dourado atrás do muro. Lá a vida e a mana voltam rápido e a loja funciona.",
    "<b>Lanes e torres:</b> cada time tem uma torre externa e uma interna em cada lane e o nexus na base. " +
      "Derrubar a interna inimiga faz as suas ondas daquela lane trazerem um super minion; a partir de " +
      `${clock(WAVE.superForAllMinutes * 60)} as ondas dos dois times trazem.`,
    `<b>Runa:</b> aparece aos ${clock(RUNE.firstSpawnSeconds)} na ilha do rio de baixo. Fique ${RUNE.captureSeconds} s ` +
      `no círculo sem inimigo dentro: o time inteiro ganha velocidade, regeneração ou proteção por ${RUNE.buffSeconds} s.`,
    `<b>Ciclope:</b> desperta aos ${clock(MONSTER.firstSpawnSeconds)} no covil, a ilha do lago acima da ponte. ` +
      `O último golpe dá ${MONSTER.goldPerHero} de ouro a cada um do time e a Bênção por ${MONSTER.buffSeconds} s: ` +
      "mais dano, mais dano em torres e minions mais fortes perto de você. Não tente sozinho.",
    `<b>Acampamentos:</b> monstros neutros da selva (a partir de ${clock(CAMP.firstSpawnSeconds.lane1!)}). ` +
      `Dão ouro e XP e voltam ${CAMP.respawnSeconds} s depois de limpos, cada vez mais fortes.`,
    "<b>Arbustos:</b> dentro de um você some para o time inimigo até atacar, usar habilidade ou alguém chegar perto.",
  ]);
}

function controls(touch: boolean, title: string, lines: ControlLines): string {
  const rows = lines.map(([key, what]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(what)}</dd>`).join("");
  const note = touch ? "" : `<p class="hint">Troque o esquema (mouse ou WASD) nas Configurações.</p>`;
  return `<h3>${escapeHtml(title)}</h3><dl class="controls-list">${rows}</dl>${note}`;
}

function tips(touch: boolean): string {
  const fits = TIPS.filter((t) => !t.only || t.only === (touch ? "touch" : "pc"));
  return list(fits.map((t) => escapeHtml(t.text)));
}

/** As abas do Como jogar para o aparelho (toque ou PC) e os controles do esquema em uso. */
export function howToPlaySections(
  touch: boolean,
  controlsHelp: { title: string; lines: ControlLines },
): HowToSection[] {
  return [
    { id: "objetivo", title: "Objetivo", html: objective(touch) },
    { id: "mapa", title: "Mapa", html: map() },
    { id: "controles", title: "Controles", html: controls(touch, controlsHelp.title, controlsHelp.lines) },
    { id: "dicas", title: "Dicas", html: tips(touch) },
  ];
}
