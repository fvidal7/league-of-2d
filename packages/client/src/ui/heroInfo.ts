// Textos dos heróis num lugar só: a tela de escolha, as dicas do HUD (PC), a ficha do herói (toque)
// e, depois, o "Como jogar". Os números vêm de balance.ts e crescem como no servidor.
import {
  HEROES,
  ITEMS,
  SKILLS,
  SKILL_NAME,
  SKILL_SLOTS,
  SKILL_UNLOCK_LEVEL,
  baseStats,
  healShieldMultiplier,
  itemBonusLines,
  skillCooldownMs,
  skillMultiplier,
  skillPower,
  type HeroLike,
  type HeroType,
  type ItemId,
  type SkillDamageType,
  type SkillSlot,
} from "@moba/shared";
import { skillIcon } from "./icons";

export interface HeroText {
  /** Função, como aparece embaixo do nome. */
  role: string;
  /** Passiva em HTML ("<b>Nome</b> — o que faz"); os 8 primeiros heróis ainda não têm. */
  passive?: string;
}

/** Função, passiva e descrição de Q/W/R de cada herói. */
export const HERO_INFO: Record<HeroType, HeroText & Record<SkillSlot, string>> = {
  cavaleiro: {
    role: "Corpo a corpo, tanque",
    Q: `avança ${SKILLS.investidaDistance} px e fere quem atropelar`,
    W: `escudo que absorve dano por ${SKILLS.escudoSeconds} s`,
    R: `golpe em volta que fere e atordoa por ${SKILLS.sismoStunSeconds} s`,
  },
  maga: {
    role: "À distância, dano explosivo",
    Q: `bola de fogo que explode em área (raio ${SKILLS.fireballRadius})`,
    W: `área de gelo que fere e deixa lento por ${SKILLS.geadaSlowSeconds} s`,
    R: `meteoro que cai ${decimal(SKILLS.meteoroDelaySeconds)} s depois numa área grande`,
  },
  arqueiro: {
    role: "À distância, dano contínuo",
    Q: `flecha de ${SKILLS.arrowLength} px que atravessa todos`,
    W: `salto curto e +${pct(SKILLS.passoAttackSpeed)}% de velocidade de ataque por ${SKILLS.passoHasteSeconds} s`,
    R: `flecha longa que para no primeiro herói e o atordoa`,
  },
  monge: {
    role: "À distância, suporte e cura",
    Q: `cura aliados numa área (ele incluso) e fere inimigos nela`,
    W: `escudo nele e nos aliados próximos por ${SKILLS.bencaoSeconds} s`,
    R: `área por ${SKILLS.santuarioSeconds} s que cura aliados e deixa inimigos lentos`,
  },
  ninja: {
    role: "Corpo a corpo, assassino",
    Q: `shuriken que para no primeiro inimigo`,
    W: `teleporte curto; o próximo ataque em até ${SKILLS.fumacaEmpowerSeconds} s fere mais`,
    R: `marca um herói e, ${decimal(SKILLS.marcaWindupSeconds)} s depois, aparece atrás dele e fere mais quanto menos vida ele tiver (atordoado antes disso, desiste)`,
  },
  samurai: {
    role: "Corpo a corpo, lutador",
    Q: `corte em arco à frente que fere todos no alcance`,
    W: `por ${SKILLS.sedeSeconds} s cura ${pct(SKILLS.sedeLifesteal)}% do dano que causar`,
    R: `atravessa ${SKILLS.milCortesDistance} px e volta, ferindo na ida e na volta`,
  },
  xama: {
    role: "À distância, controle",
    Q: `raio que salta para mais ${SKILLS.raioJumps} inimigos próximos`,
    W: `raízes numa área: fere e prende por ${decimal(SKILLS.raizesRootSeconds)} s`,
    R: `tempestade por ${SKILLS.tempestadeSeconds} s: um raio na área a cada ${decimal(SKILLS.tempestadePulseMs / 1000)} s`,
  },
  princesa: {
    role: "Corpo a corpo, suporte e tanque",
    Q: `onda em volta que deixa lento; escudo maior por herói atingido`,
    W: `luz em linha; se acertar um herói, ela avança até ele e o prende`,
    R: `área com aviso: atordoa no centro e deixa lento no resto`,
  },
  envenenador: {
    role: "À distância, desgaste e anti-cura",
    passive: `<b>Toxina</b> — o cuspe mantém o veneno no alvo; envenenado recebe ${pct(SKILLS.woundHealReduction)}% menos cura`,
    Q: `cuspe que atravessa até ${SKILLS.cuspeMaxHeroes} heróis e ${SKILLS.cuspeMaxMinions} minions e envenena por ${SKILLS.cuspePoisonSeconds} s`,
    W: `avança, some por ${decimal(SKILLS.trocaCamoSeconds)} s e deixa a casca, que estoura em veneno`,
    R: `detona o veneno de todos os inimigos envenenados por perto`,
  },
  berserker: {
    role: "Corpo a corpo, lutador",
    passive: `<b>Fúria</b> — quanto menos vida, mais dano e mais rápido ataca`,
    Q: `salta até o ponto e, ao cair, fere e deixa lento em volta`,
    W: `inimigos em volta fogem dele por ${SKILLS.gritoFearSeconds} s; ele fica mais rápido`,
    R: `por ${SKILLS.imortalSeconds} s o HP não cai abaixo de 1`,
  },
  malabarista: {
    role: "À distância, dano contínuo",
    passive: `<b>Ricochete</b> — todo ${SKILLS.ricocheteEvery}º ataque e todo crítico pulam para o inimigo mais perto com ${pct(SKILLS.ricocheteFraction)}% do dano (as facas girando em volta dele contam)`,
    Q: `faca que vai ${SKILLS.bumerangueLength} px e volta; o herói pego na ida e na volta leva a volta como crítico`,
    W: `pirueta curta; o próximo ataque sai na hora e alcança +${SKILLS.piruetaRange} px`,
    R: `por ${SKILLS.lequeSeconds} s ataca mais rápido e cada ataque solta ${SKILLS.lequeKnives} facas em inimigos perto do alvo`,
  },
  coruja: {
    role: "Corpo a corpo, assassina",
    passive: `<b>Olhos da noite</b> — vê heróis inimigos escondidos em arbusto a até ${SKILLS.olhosNoiteRadius} px`,
    Q: `avança e para no primeiro inimigo, que fica marcado: o próximo golpe nele fere mais e a cura`,
    W: `voa por ${decimal(SKILLS.vooSeconds)} s, ${pct(SKILLS.vooSpeedBonus)}% mais rápida, guiada como andando, por cima de paredes e água`,
    R: `sobe, some por ${decimal(SKILLS.mergulhoSeconds)} s e cai no ponto: atordoa no centro e deixa lento em volta`,
  },
  carcereiro: {
    role: "Corpo a corpo, tanque",
    passive: `<b>Grilhões</b> — cada golpe dele num herói põe um grilhão; no ${SKILLS.grilhoesStacks}º o herói fica preso por ${SKILLS.grilhoesRootSeconds} s`,
    Q: `chicotada da corrente num leque à frente (${SKILLS.acoiteRange} px); cura ${pct(SKILLS.acoiteHeal)}% do dano causado em heróis`,
    W: `prende a corrente num herói por ${SKILLS.eloSeconds} s; se ele se afastar mais de ${SKILLS.eloBreakRange} px, é puxado de volta e atordoado; senão, fica lento no fim`,
    R: `sentencia um herói: por ${SKILLS.sentencaSeconds} s ele leva +${pct(SKILLS.sentencaDamageBonus)}% de dano do time; se morrer, ele se cura e a W volta`,
  },
  guardia: {
    role: "À distância, suporte",
    passive: `<b>Ressaca</b> — inimigo que ela empurra contra parede, água ou torre fica atordoado por ${SKILLS.ressacaStunSeconds} s`,
    Q: `jato d'água em linha que fere inimigos e cura os aliados no caminho; ela também se cura (${pct(SKILLS.jatoSelfHealFraction)}%)`,
    W: `bolha num aliado (ou nela): escudo que, ao estourar, empurra os inimigos em volta`,
    R: `onda gigante que arrasta os inimigos até o fim (${SKILLS.maremotoLength} px) e os deixa lentos`,
  },
};

/** Com que atributo de item as habilidades do herói crescem (ver SKILL_SCALING). */
export const SKILL_TYPE_TEXT: Record<SkillDamageType, string> = {
  fisico: "Habilidades <b>físicas</b>: crescem com o dano dos itens.",
  magico: "Habilidades <b>mágicas</b>: crescem com o poder de habilidade.",
};

/** Um número da habilidade (dano, cura, escudo...) já no nível e com os itens. */
export interface SkillAmount {
  label: string;
  value: string;
}

/** O que cada número cresce: `power` = dano da habilidade (skillPower); `scale` = skillMultiplier; `heal` = força de cura e escudo. */
interface Ctx {
  power: number;
  scale: number;
  heal: number;
}

const r = Math.round;
const amount = (label: string, value: number | string): SkillAmount => ({ label, value: typeof value === "number" ? String(r(value)) : value });
const damage = ({ power }: Ctx) => [amount("Dano", power)];

/**
 * Os números de cada habilidade, como o servidor calcula (`server/src/systems/skills.ts`), sem os
 * bônus do momento (Bênção do Ciclope, Fúria). Habilidade sem número não aparece.
 */
const AMOUNTS: Record<HeroType, Partial<Record<SkillSlot, (c: Ctx) => SkillAmount[]>>> = {
  cavaleiro: { Q: damage, W: (c) => [amount("Escudo", c.power * c.heal)], R: damage },
  maga: { Q: damage, W: damage, R: damage },
  arqueiro: { Q: damage, R: damage },
  monge: {
    Q: (c) => [amount("Cura", c.power * c.heal), amount("Dano", c.power * SKILLS.palmaDamageFraction)],
    W: (c) => [amount("Escudo", c.power * c.heal)],
    R: (c) => [amount("Cura por segundo", c.power * c.heal)],
  },
  ninja: {
    Q: damage,
    W: (c) => [amount("Dano a mais no ataque", c.power)],
    R: (c) => [amount("Dano", `${r(c.power)} + ${pct(SKILLS.marcaMissingHpFraction)}% do HP que falta`)],
  },
  samurai: { Q: damage, R: (c) => [amount("Dano por passada", c.power)] },
  xama: {
    Q: (c) => [amount("Dano no 1º alvo", c.power)],
    W: damage,
    R: (c) => [amount("Dano por raio", c.power)],
  },
  princesa: {
    Q: (c) => [
      amount("Dano", c.power),
      amount("Escudo", `${r(SKILLS.bradoShieldBase * c.scale * c.heal)} + ${r(SKILLS.bradoShieldPerHero * c.scale * c.heal)} por herói`),
    ],
    W: damage,
    R: damage,
  },
  envenenador: {
    Q: (c) => [amount("Dano", c.power), amount("Veneno por segundo", SKILLS.cuspePoisonDps * c.scale)],
    W: (c) => [amount("Veneno da nuvem por segundo", c.power)],
    R: (c) => [amount("Dano", `${r(c.power)} + ${decimal(SKILLS.erupcaoRemaining)}× o veneno que faltava`)],
  },
  berserker: { Q: damage },
  malabarista: { Q: (c) => [amount("Dano por passada", c.power)] },
  coruja: {
    Q: (c) => [amount("Dano", c.power), amount("Marca", `+${r(SKILLS.rasanteMarkDamage * c.scale)} de dano, cura ${r(SKILLS.rasanteMarkHeal * c.scale * c.heal)}`)],
    R: damage,
  },
  carcereiro: { Q: damage },
  guardia: {
    Q: (c) => [amount("Dano", c.power), amount("Cura nos aliados", SKILLS.jatoHeal * c.scale * c.heal)],
    W: (c) => [amount("Escudo", c.power * c.heal)],
    R: damage,
  },
};

/** Números da habilidade com o nível e os itens do herói. */
export function skillAmounts(hero: HeroLike, slot: SkillSlot): SkillAmount[] {
  const fn = AMOUNTS[hero.heroType as HeroType]?.[slot];
  if (!fn) return [];
  return fn({ power: skillPower(hero, slot), scale: skillMultiplier(hero), heal: healShieldMultiplier(hero) });
}

/** Recarga (com a redução dos itens) e mana. */
export function skillCostLine(hero: HeroLike, slot: SkillSlot): string {
  const sk = baseStats(hero.heroType).skills[slot];
  return `${decimal(skillCooldownMs(hero, slot) / 1000)} s · ${sk.manaCost} mana`;
}

/** Ficha de uma habilidade (dica do PC, ficha do toque e tela de escolha). */
export function skillHtml(hero: HeroLike, slot: SkillSlot, opts: { icon?: boolean; key?: string } = {}): string {
  const type = hero.heroType as HeroType;
  const unlock = SKILL_UNLOCK_LEVEL[slot];
  const locked = hero.level < unlock ? ` · <span class="locked">libera no nível ${unlock}</span>` : "";
  const amounts = skillAmounts(hero, slot)
    .map((a) => `<li>${a.label}: <b>${a.value}</b></li>`)
    .join("");
  return `${opts.icon ? `<img class="skill-icon" src="${skillIcon(type, slot)}" alt="" />` : ""}
    <div><b><span class="key">${opts.key ?? slot}</span> ${SKILL_NAME[type]?.[slot] ?? slot}</b>
    <small>${skillCostLine(hero, slot)}${locked}</small>
    <p>${HERO_INFO[type]?.[slot] ?? ""}</p>
    ${amounts ? `<ul class="skill-amounts">${amounts}</ul>` : ""}</div>`;
}

/** Passiva, ou o aviso de que não tem, e o tipo das habilidades. */
export function passiveHtml(type: HeroType): string {
  const info = HERO_INFO[type];
  return `${info.passive ? `<p class="passive">Passiva: ${info.passive}</p>` : `<p class="passive muted">Sem passiva.</p>`}
    <p class="passive">${SKILL_TYPE_TEXT[HEROES[type].skillType]}</p>`;
}

/** Dica do retrato: nome, função, passiva e tipo das habilidades. */
export function heroTipHtml(type: HeroType): string {
  return `<h4>${HEROES[type].displayName}</h4><p class="tip-role">${HERO_INFO[type].role}</p>${passiveHtml(type)}`;
}

/** Ficha inteira (toque): passiva e Q/W/R com ícone e os números de agora. */
export function heroSheetHtml(hero: HeroLike, keys?: (slot: SkillSlot) => string): string {
  const type = hero.heroType as HeroType;
  const skills = SKILL_SLOTS.map((slot) => `<li>${skillHtml(hero, slot, { icon: true, key: keys?.(slot) })}</li>`).join("");
  return `<p class="tip-role">${HERO_INFO[type].role} · nível ${hero.level}</p>${passiveHtml(type)}<ul class="hero-skills">${skills}</ul>`;
}

/** Dica de um item: nome, atributos e passiva (o mesmo texto da loja). */
export function itemTipHtml(id: ItemId): string {
  const item = ITEMS[id];
  const bonus = itemBonusLines(id)
    .map((line) => `<li>${line}</li>`)
    .join("");
  return `<h4>${item.name}</h4><ul class="detail-bonus">${bonus}</ul>${
    item.passive ? `<p class="passive"><b>${item.passive.name}:</b> ${item.passive.text}.</p>` : ""
  }`;
}

/** Número com vírgula e no máximo 1 casa (1.5 → "1,5"; 6 → "6"). */
export function decimal(n: number): string {
  return String(Math.round(n * 10) / 10).replace(".", ",");
}

function pct(fraction: number): number {
  return Math.round(fraction * 100);
}
