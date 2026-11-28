// Papéis no mapa de 2 lanes (3v3 e 4v4), como nos MOBAs: um sozinho na lane de cima (top), a dupla
// dano + suporte na lane de baixo (bot) e um na selva. Os bots que completam a sala pegam os papéis
// que os humanos deixaram e escolhem o herói pelo papel. No mapa de 1 lane não há papéis.

import type { HeroType } from "./balance";
import { mapForMatch } from "./map";

export type Role = "top" | "jungle" | "carry" | "support";

/** Nome do papel para logs e telas. */
export const ROLE_LABEL: Record<Role, string> = {
  top: "Top",
  jungle: "Selva",
  carry: "Dano (bot)",
  support: "Suporte (bot)",
};

/**
 * Heróis de cada papel: `main` são os mais comuns; `situational` aparecem de vez em quando
 * (BOT.roleSituationalChance). Top: lutadores e tanques. Selva: assassinos, lutadores e tanques.
 * Dano: atiradores e magos. Suporte: cura, tanque ou dano.
 */
export const ROLE_HEROES: Record<Role, { main: readonly HeroType[]; situational: readonly HeroType[] }> = {
  top: { main: ["cavaleiro", "samurai", "berserker", "carcereiro"], situational: ["princesa", "envenenador", "ninja"] },
  jungle: { main: ["ninja", "samurai", "berserker", "cavaleiro", "coruja"], situational: ["carcereiro"] },
  carry: { main: ["arqueiro", "maga", "xama", "envenenador", "malabarista"], situational: ["guardia"] },
  support: { main: ["monge", "princesa", "cavaleiro", "xama", "guardia", "carcereiro"], situational: ["envenenador", "maga"] },
};

/**
 * Papéis de cada time no formato, na ordem em que os bots os preenchem (se dois humanos quiserem o
 * mesmo, sobra o fim da lista). 4v4: top, dupla no bot e selva; 3v3: top, dano no bot e selva.
 * Mapa de 1 lane: nenhum (todos na mesma lane).
 */
export function teamRoles(teamSize: number, mode = "moba"): Role[] {
  if (mapForMatch(mode, teamSize) !== "lane2") return [];
  const all: Role[] = ["top", "carry", "jungle", "support"];
  return all.slice(0, Math.min(teamSize, all.length));
}

/** Lane do papel no mapa de 2 lanes; a selva não tem. */
export function roleLane(role: Role): string | undefined {
  if (role === "top") return "top";
  if (role === "carry" || role === "support") return "bot";
  return undefined;
}

/** Quanto o herói combina com o papel: 0 = comum, 1 = situacional, 2 = fora dele. */
export function roleFit(hero: HeroType, role: Role): number {
  const pools = ROLE_HEROES[role];
  if (pools.main.includes(hero)) return 0;
  if (pools.situational.includes(hero)) return 1;
  return 2;
}

/**
 * Papéis que sobram para os bots depois dos humanos: primeiro quem escolheu um lugar no lobby
 * (Cima = top, Selva = selva, Baixo = dano ou suporte, o que combinar mais com o herói), depois quem
 * escolheu "tanto faz", no papel livre que mais combina com o herói dele.
 */
export function rolesLeftForBots(roles: readonly Role[], humans: readonly { heroType: string; lanePick: string }[]): Role[] {
  const free = [...roles];
  const take = (r: Role) => {
    const i = free.indexOf(r);
    if (i < 0) return false;
    free.splice(i, 1);
    return true;
  };
  const fit = (h: { heroType: string }, r: Role) => roleFit(h.heroType as HeroType, r);
  for (const h of humans) {
    if (h.lanePick === "top") take("top");
    else if (h.lanePick === "jungle") take("jungle");
    else if (h.lanePick === "bot") {
      const order: Role[] = fit(h, "support") < fit(h, "carry") ? ["support", "carry"] : ["carry", "support"];
      order.some(take);
    }
  }
  for (const h of humans) {
    if (h.lanePick) continue;
    const best = [...free].sort((a, b) => fit(h, a) - fit(h, b))[0];
    if (best) take(best);
  }
  return free;
}
