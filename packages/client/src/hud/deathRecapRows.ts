// Linhas do resumo da morte: nome, ícone e números de cada fonte de dano (sem DOM, para testar).

import { HEROES, monsterName, skillName, type DamageTag, type DamageType, type DeathRecap, type DeathRecapEntry, type HeroType } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { heroFace, skillIcon } from "../ui/icons";
import { towerName } from "./names";

/** Recorte de uma folha de sprites (quadro `frame` × `frame` em `x`, `y`), para desenhar no HTML. */
export interface SpriteIcon {
  src: string;
  x: number;
  y: number;
  frame: number;
  sheetWidth: number;
  sheetHeight: number;
}

export interface RecapRow {
  /** Imagem inteira (retrato, ícone da habilidade) ou um quadro de uma folha de sprites. */
  icon: { image: string } | { sprite: SpriteIcon };
  /** O que causou: a habilidade, "Auto-ataque", "Torre externa vermelha", "Minions à distância"... */
  title: string;
  /** Quem: "Fê · Sonya" (herói); vazio para torre, minion e monstro. */
  subtitle: string;
  /** Time de quem causou (cor do nome); "neutral" nos monstros. */
  team: string;
  amount: number;
  /** Fração do maior dano da lista (largura da barra). */
  share: number;
  hits: number;
  type: DamageType;
}

const NINJA_DIR = "assets/ninja";

/** Nome dos golpes de herói que não são Q/W/R. */
const TAG_NAME: Record<Exclude<DamageTag, "Q" | "W" | "R">, string> = {
  auto: "Auto-ataque",
  veneno: "Veneno",
  queimar: "Queimar (Pergaminho)",
  espinhos: "Espinhos (Carapaça)",
  imolacao: "Imolação (Coração)",
  passiva: "Passiva",
};

/** Nome da passiva que causa dano, por herói (a marca "passiva"). */
const PASSIVE_NAME: Partial<Record<string, string>> = { malabarista: "Ricochete" };

const MINION_NAME: Record<string, string> = {
  melee: "Minions corpo a corpo",
  ranged: "Minions à distância",
  super: "Super minion",
};

/** Quadro da torre no tileset de torres (12 colunas de 32 px); o mesmo de entities/TowerView.ts. */
const TOWER_FRAME = { blue: 12, red: 21, nexus: 33 } as const;

const MONSTER_SPRITE: Record<string, Omit<SpriteIcon, "x" | "y">> = {
  ciclope: { src: `${NINJA_DIR}/monsters/ciclope_idle.png`, frame: 50, sheetWidth: 250, sheetHeight: 50 },
  cogumelo: { src: `${NINJA_DIR}/monsters/cogumelo.png`, frame: 16, sheetWidth: 64, sheetHeight: 64 },
  fera: { src: `${NINJA_DIR}/monsters/fera.png`, frame: 16, sheetWidth: 64, sheetHeight: 64 },
  urso: { src: `${NINJA_DIR}/monsters/urso.png`, frame: 16, sheetWidth: 64, sheetHeight: 64 },
  slime: { src: `${NINJA_DIR}/monsters/slime.png`, frame: 16, sheetWidth: 64, sheetHeight: 64 },
  slimeMini: { src: `${NINJA_DIR}/monsters/slime_mini.png`, frame: 16, sheetWidth: 64, sheetHeight: 64 },
};

function heroRow(e: DeathRecapEntry): Pick<RecapRow, "icon" | "title" | "subtitle"> {
  const heroType = e.heroType ?? "";
  const heroName = HEROES[heroType as HeroType]?.displayName ?? heroType;
  const subtitle = `${e.name ?? "?"} · ${heroName}`;
  const tag = e.tag;
  if (tag === "Q" || tag === "W" || tag === "R") {
    return { icon: { image: skillIcon(heroType, tag) }, title: `${skillName(heroType, tag)} (${tag})`, subtitle };
  }
  const title = !tag ? "Outro" : tag === "passiva" ? (PASSIVE_NAME[heroType] ?? TAG_NAME.passiva) : TAG_NAME[tag];
  return { icon: { image: heroFace(heroType) }, title, subtitle };
}

function otherRow(e: DeathRecapEntry, state: MatchState, enemyTeam: string): Pick<RecapRow, "icon" | "title" | "subtitle" | "team"> {
  if (e.source === "tower") {
    const tower = state.towers.get(e.id);
    const tier = tower?.tier ?? "outer";
    const team = tower?.team ?? enemyTeam;
    const frame = tier === "nexus" ? TOWER_FRAME.nexus : team === "red" ? TOWER_FRAME.red : TOWER_FRAME.blue;
    return {
      icon: { sprite: { src: `${NINJA_DIR}/tiles/towers.png`, x: (frame % 12) * 32, y: Math.floor(frame / 12) * 32, frame: 32, sheetWidth: 384, sheetHeight: 96 } },
      title: towerName(tier, team, tower?.lane ?? ""),
      subtitle: "",
      team,
    };
  }
  if (e.source === "minion") {
    // O super minion é desenhado como o corpo a corpo.
    const sheet = e.id === "ranged" ? "ranged" : "melee";
    return {
      icon: { sprite: { src: `${NINJA_DIR}/minions/${sheet}_${enemyTeam === "red" ? "red" : "blue"}.png`, x: 0, y: 0, frame: 16, sheetWidth: 64, sheetHeight: 112 } },
      title: MINION_NAME[e.id] ?? "Minions",
      subtitle: "",
      team: enemyTeam,
    };
  }
  if (e.source === "monster") {
    const sprite = MONSTER_SPRITE[e.id] ?? MONSTER_SPRITE.ciclope!;
    return { icon: { sprite: { ...sprite, x: 0, y: 0 } }, title: monsterName(e.id), subtitle: "", team: "neutral" };
  }
  return { icon: { image: "" }, title: "Outro", subtitle: "", team: "" };
}

/** Linhas do resumo, na ordem do servidor (do maior dano para o menor). `myTeam` = time de quem morreu. */
export function recapRows(recap: DeathRecap, state: MatchState, myTeam: string): RecapRow[] {
  const enemyTeam = myTeam === "blue" ? "red" : "blue";
  const max = Math.max(1, ...recap.entries.map((e) => e.amount));
  return recap.entries.map((e) => {
    const base =
      e.source === "hero"
        ? { ...heroRow(e), team: state.players.get(e.id)?.team ?? enemyTeam }
        : otherRow(e, state, enemyTeam);
    return { ...base, amount: e.amount, share: e.amount / max, hits: e.hits, type: e.type };
  });
}

/** "físico", "mágico" ou "verdadeiro". */
export const DAMAGE_TYPE_NAME: Record<DamageType, string> = { fisico: "físico", magico: "mágico", verdadeiro: "verdadeiro" };
