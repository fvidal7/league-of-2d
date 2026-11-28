// Habilidades dos heróis.
//   Cavaleiro: Q Investida · W Escudo · R Golpe sísmico
//   Maga:      Q Bola de fogo · W Geada · R Meteoro
//   Arqueiro:  Q Flecha perfurante · W Passo ágil · R Flecha do caçador
//   Monge:     Q Palma curativa · W Bênção · R Santuário
//   Ninja:     Q Shuriken · W Bomba de fumaça · R Marca da morte
//   Samurai:   Q Corte em arco · W Sede de batalha · R Mil cortes
//   Xamã:      Q Raio em cadeia · W Raízes · R Tempestade
//   Princesa:  Q Brado real · W Chamado da coroa · R Decreto real
//   Envenenador: Q Cuspe venenoso · W Troca de pele · R Erupção (passiva Toxina, em projectiles.ts)
//   Berserker: Q Salto brutal · W Grito aterrorizante · R Fúria imortal (passiva Fúria, em heroStats.ts)
//   Malabarista: Q Faca bumerangue · W Pirueta · R Leque de lâminas (passiva Ricochete; facas em malabarista.ts)
//   Coruja:    Q Rasante · W Voo · R Mergulho da meia-noite (passiva Olhos da noite, em vision.ts; marca em coruja.ts)
//   Carcereiro: Q Açoite · W Elo de ferro · R Sentença (passiva Grilhões; elo e sentença em carcereiro.ts)
//   Guardiã:   Q Jato d'água · W Bolha · R Maremoto (passiva Ressaca em displacement.ts; bolha e onda em guardia.ts)

import {
  HERO_RADIUS,
  SKILLS,
  baseStats,
  direction,
  distanceToSegment,
  hasLineOfSight,
  isIncapacitated,
  healShieldMultiplier,
  isRooted,
  minionRadius,
  skillBlockedReason,
  skillCooldownMs,
  skillMultiplier,
  skillPower,
  type SkillSlot,
  type SkillEffect,
  type Vec2,
} from "@moba/shared";
import { Projectile, type Hero, type Minion, type Unit } from "@moba/shared/schema";
import { alliedHeroes, heroRuntime, isHero, nextId, skillTargets, withCastSlot, type Dash, type HitInfo, type World } from "../world";
import { applyDamage, healHero } from "./damage";
import { jailTarget, sentence, startTether } from "./carcereiro";
import { landingSpot, markUnit, startFlight } from "./coruja";
import { createDecoy } from "./decoys";
import { fear } from "./fear";
import { bubbleTarget, startBubble } from "./guardia";
import { damageMultiplier, heroStats } from "./heroStats";
import { onSkillCast } from "./itemPassives";
import { applyPoison, clearPoison, remainingPoison } from "./poison";
import { cancelRecall } from "./recall";
import { root, shield, slow, stun } from "./status";
import { revealHero } from "./vision";

/** Folga lateral do deslocamento contra paredes (um pouco menor que o corpo do herói). */
const DASH_CLEARANCE = HERO_RADIUS - 6;
const DASH_STEP = 4;
/** Deslocamento mais curto que isso (encostado em obstáculo) não acontece e não gasta nada. */
const MIN_DASH = 16;

export type SkillshotKind =
  | "fireball"
  | "arrow"
  | "cacador"
  | "shuriken"
  | "chamado"
  | "cuspeVenenoso"
  | "bumerangue"
  | "jato"
  | "maremoto";

/** Tenta usar a habilidade mirando em `aim`. Devolve false se não pôde (e nada é gasto). */
export function castSkill(world: World, hero: Hero, slot: SkillSlot, aim: Vec2): boolean {
  const { state } = world;
  if (state.phase !== "playing" || world.dashes.has(hero.id)) return false;
  if (skillBlockedReason(hero, slot, state.time)) return false;

  const power = skillPower(hero, slot) * damageMultiplier(hero, state.time);
  const before = { projectiles: new Set(world.projectiles.keys()), delayed: world.delayed.length, zones: world.zones.length };
  const cast = withCastSlot(world, slot, () => SKILL_IMPL[`${hero.heroType}:${slot}`]?.(world, hero, aim, power) ?? false);
  if (!cast) return false;
  markCastOrigin(world, hero, slot, before);
  onSkillCast(world, hero);
  cancelRecall(hero);
  revealHero(world, hero.id);
  hero.mana -= heroStats(hero).skills[slot].manaCost;
  const readyAt = state.time + skillCooldownMs(hero, slot);
  if (slot === "Q") hero.qReadyAt = readyAt;
  else if (slot === "W") hero.wReadyAt = readyAt;
  // Na arena a ultimate não tem recarga: gasta a carga, que enche de novo brigando.
  else if (world.map.arena) hero.ultCharge = 0;
  else hero.rReadyAt = readyAt;
  return true;
}

type SkillImpl = (world: World, hero: Hero, aim: Vec2, power: number) => boolean;

/**
 * O que a habilidade deixou para agir depois (projétil, avanço, queda com atraso, área no chão) guarda
 * de qual habilidade veio, para os golpes dele irem para o resumo da morte com ela. Marca tudo o que
 * nasceu durante o lançamento, sem cada habilidade precisar lembrar.
 */
function markCastOrigin(
  world: World,
  hero: Hero,
  slot: SkillSlot,
  before: { projectiles: Set<string>; delayed: number; zones: number },
): void {
  for (const [id, rt] of world.projectiles) if (!before.projectiles.has(id)) rt.slot = slot;
  const dash = world.dashes.get(hero.id);
  if (dash) dash.slot = slot;
  for (const d of world.delayed.slice(before.delayed)) d.slot = slot;
  for (const z of world.zones.slice(before.zones)) z.slot = slot;
}

/**
 * Golpe de habilidade: físico ou mágico conforme o herói que lançou (`skillType`). Sem herói (golpe
 * no chão do Ciclope), físico.
 */
export function skillHit(world: World, sourceId: string): HitInfo {
  const hero = world.state.players.get(sourceId);
  const hit: HitInfo = { type: hero ? baseStats(hero.heroType).skillType : "fisico", skill: true };
  if (world.castSlot) hit.tag = world.castSlot;
  return hit;
}

const SKILL_IMPL: Record<string, SkillImpl> = {
  "cavaleiro:Q": (world, hero, aim, power) => startDash(world, hero, aim, SKILLS.investidaDistance, power, "investida"),
  "cavaleiro:W": (world, hero, _aim, power) => {
    shield(world, hero, power * healShieldMultiplier(hero), SKILLS.escudoSeconds, hero.id);
    effect(world, "escudo", hero, hero, 0);
    return true;
  },
  "cavaleiro:R": (world, hero, _aim, power) => {
    areaBlast(world, hero.id, hero.team, hero, SKILLS.sismoRadius, power, (unit) => stun(world, unit, SKILLS.sismoStunSeconds));
    effect(world, "sismo", hero, hero, SKILLS.sismoRadius);
    return true;
  },

  "maga:Q": (world, hero, aim, power) => {
    spawnSkillshot(world, hero, "fireball", clampToRange(hero, aim, SKILLS.fireballCastRange), SKILLS.fireballSpeed, power, false);
    return true;
  },
  "maga:W": (world, hero, aim, power) => {
    const at = clampToRange(hero, aim, SKILLS.geadaCastRange);
    areaBlast(world, hero.id, hero.team, at, SKILLS.geadaRadius, power, (unit) => slow(world, unit, SKILLS.geadaSlowSeconds));
    effect(world, "geada", hero, at, SKILLS.geadaRadius);
    return true;
  },
  "maga:R": (world, hero, aim, power) => {
    const at = clampToRange(hero, aim, SKILLS.meteoroCastRange);
    world.delayed.push({
      at: world.state.time + SKILLS.meteoroDelaySeconds * 1000,
      sourceId: hero.id,
      team: hero.team,
      x: at.x,
      y: at.y,
      radius: SKILLS.meteoroRadius,
      damage: power,
    });
    effect(world, "meteoroAviso", hero, at, SKILLS.meteoroRadius);
    return true;
  },

  "arqueiro:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.arrowLength, y: hero.y + dir.y * SKILLS.arrowLength };
    spawnSkillshot(world, hero, "arrow", target, SKILLS.arrowSpeed, power, true);
    return true;
  },
  "arqueiro:W": (world, hero, aim) => {
    if (!startDash(world, hero, aim, SKILLS.passoDistance, 0, "passo")) return false;
    heroRuntime(world, hero.id).hasteUntil = world.state.time + SKILLS.passoHasteSeconds * 1000;
    return true;
  },
  "arqueiro:R": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.cacadorLength, y: hero.y + dir.y * SKILLS.cacadorLength };
    spawnSkillshot(world, hero, "cacador", target, SKILLS.cacadorSpeed, power, true);
    return true;
  },

  "monge:Q": (world, hero, aim, power) => {
    const at = clampToRange(hero, aim, SKILLS.palmaCastRange);
    const heal = power * healShieldMultiplier(hero);
    for (const ally of alliedHeroes(world.state, hero.team, at, SKILLS.palmaRadius)) healHero(world, ally, heal, hero.id);
    areaBlast(world, hero.id, hero.team, at, SKILLS.palmaRadius, power * SKILLS.palmaDamageFraction);
    effect(world, "palma", hero, at, SKILLS.palmaRadius);
    return true;
  },
  "monge:W": (world, hero, _aim, power) => {
    for (const ally of alliedHeroes(world.state, hero.team, hero, SKILLS.bencaoRadius)) {
      shield(world, ally, power * healShieldMultiplier(hero), SKILLS.bencaoSeconds, hero.id);
    }
    effect(world, "bencao", hero, hero, SKILLS.bencaoRadius);
    return true;
  },
  "monge:R": (world, hero, aim, power) => {
    const at = clampToRange(hero, aim, SKILLS.santuarioCastRange);
    const now = world.state.time;
    world.zones.push({
      kind: "santuario",
      sourceId: hero.id,
      team: hero.team,
      x: at.x,
      y: at.y,
      radius: SKILLS.santuarioRadius,
      until: now + SKILLS.santuarioSeconds * 1000,
      nextPulseAt: now,
      pulseMs: SKILLS.santuarioPulseMs,
      healPerPulse: (power * healShieldMultiplier(hero) * SKILLS.santuarioPulseMs) / 1000,
      damagePerPulse: 0,
    });
    effect(world, "santuario", hero, at, SKILLS.santuarioRadius);
    return true;
  },

  "ninja:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.shurikenLength, y: hero.y + dir.y * SKILLS.shurikenLength };
    spawnSkillshot(world, hero, "shuriken", target, SKILLS.shurikenSpeed, power, false);
    return true;
  },
  "ninja:W": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const wanted = Math.min(SKILLS.fumacaDistance, Math.hypot(aim.x - hero.x, aim.y - hero.y));
    const end = dashEnd(world, hero, dir, wanted);
    if (Math.hypot(end.x - hero.x, end.y - hero.y) < MIN_DASH) return false;
    effect(world, "fumaca", hero, end, 0);
    teleport(world, hero, end);
    // Igual aos deslocamentos: a ordem anterior acaba (senão voltaria correndo atrás do alvo).
    hero.targetId = "";
    const rt = heroRuntime(world, hero.id);
    rt.empoweredUntil = world.state.time + SKILLS.fumacaEmpowerSeconds * 1000;
    rt.empoweredDamage = power;
    return true;
  },
  "ninja:R": (world, hero, aim, power) => {
    const target = markTarget(world, hero, aim);
    if (!target) return false;
    // Primeiro a marca (o alvo vê de onde vem); o golpe sai depois, em `strikeMark`.
    const now = world.state.time;
    hero.targetId = "";
    world.paths.delete(hero.id);
    world.attackMoves.delete(hero.id);
    world.dashes.set(hero.id, {
      end: { x: hero.x, y: hero.y },
      speed: 0,
      damage: 0,
      hitIds: new Set(),
      arriveAt: now + SKILLS.marcaWindupSeconds * 1000,
      mark: { targetId: target.id, damage: power },
    });
    world.events.push({
      type: "skill",
      payload: { kind: "marcaAviso", heroId: hero.id, x: target.x, y: target.y, radius: 0, fromX: hero.x, fromY: hero.y, targetId: target.id },
    });
    return true;
  },

  "samurai:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    for (const unit of coneTargets(world, hero, dir, SKILLS.corteRange, SKILLS.corteAngle)) applyDamage(world, unit, power, hero.id, skillHit(world, hero.id));
    const tip = { x: hero.x + dir.x * SKILLS.corteRange, y: hero.y + dir.y * SKILLS.corteRange };
    effect(world, "corte", hero, tip, SKILLS.corteRange, hero);
    return true;
  },
  "samurai:W": (world, hero) => {
    hero.lifestealUntil = world.state.time + SKILLS.sedeSeconds * 1000;
    effect(world, "sede", hero, hero, 0);
    return true;
  },
  "samurai:R": (world, hero, aim, power) => {
    const start = { x: hero.x, y: hero.y };
    if (!startDash(world, hero, aim, SKILLS.milCortesDistance, power, "milCortes", SKILLS.milCortesSpeed)) return false;
    // Volta para onde estava: quem ficou no caminho leva o corte das duas passadas.
    const dash = world.dashes.get(hero.id);
    if (dash) dash.returnTo = start;
    return true;
  },

  "xama:Q": (world, hero, aim, power) => {
    const first = chainStart(world, hero, aim);
    if (!first) return false;
    const hit = new Set<string>();
    let from: Vec2 = { x: hero.x, y: hero.y };
    let unit: Unit | undefined = first;
    let damage = power;
    for (let i = 0; unit && i <= SKILLS.raioJumps; i++) {
      hit.add(unit.id);
      const at = { x: unit.x, y: unit.y };
      effect(world, "raio", hero, at, 0, from);
      applyDamage(world, unit, damage, hero.id, skillHit(world, hero.id));
      from = at;
      damage *= SKILLS.raioJumpFalloff;
      unit = nearestEnemy(world, hero.team, at, SKILLS.raioJumpRadius, (u) => !hit.has(u.id));
    }
    return true;
  },
  "xama:W": (world, hero, aim, power) => {
    const at = clampToRange(hero, aim, SKILLS.raizesCastRange);
    areaBlast(world, hero.id, hero.team, at, SKILLS.raizesRadius, power, (unit) => root(world, unit, SKILLS.raizesRootSeconds));
    effect(world, "raizes", hero, at, SKILLS.raizesRadius);
    return true;
  },
  "xama:R": (world, hero, aim, power) => {
    const at = clampToRange(hero, aim, SKILLS.tempestadeCastRange);
    const now = world.state.time;
    world.zones.push({
      kind: "tempestade",
      sourceId: hero.id,
      team: hero.team,
      x: at.x,
      y: at.y,
      radius: SKILLS.tempestadeRadius,
      until: now + SKILLS.tempestadeSeconds * 1000,
      nextPulseAt: now,
      pulseMs: SKILLS.tempestadePulseMs,
      healPerPulse: 0,
      damagePerPulse: power,
    });
    effect(world, "tempestade", hero, at, SKILLS.tempestadeRadius);
    return true;
  },

  "princesa:Q": (world, hero, _aim, power) => {
    // Escudo maior por herói inimigo pego na onda (contados antes do dano, para valer quem morrer).
    let heroes = 0;
    for (const { unit, radius } of skillTargets(world.state, hero.team)) {
      if (isHero(world.state, unit) && Math.hypot(unit.x - hero.x, unit.y - hero.y) <= SKILLS.bradoRadius + radius) heroes++;
    }
    areaBlast(world, hero.id, hero.team, hero, SKILLS.bradoRadius, power, (unit) => slow(world, unit, SKILLS.bradoSlowSeconds));
    const amount = (SKILLS.bradoShieldBase + SKILLS.bradoShieldPerHero * heroes) * skillMultiplier(hero) * healShieldMultiplier(hero);
    shield(world, hero, amount, SKILLS.bradoShieldSeconds, hero.id);
    effect(world, "brado", hero, hero, SKILLS.bradoRadius);
    return true;
  },
  "princesa:W": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.chamadoLength, y: hero.y + dir.y * SKILLS.chamadoLength };
    spawnSkillshot(world, hero, "chamado", target, SKILLS.chamadoSpeed, power, true);
    return true;
  },
  "princesa:R": (world, hero, aim, power) => {
    const at = clampToRange(hero, aim, SKILLS.decretoCastRange);
    world.delayed.push({
      effect: "decreto",
      at: world.state.time + SKILLS.decretoDelaySeconds * 1000,
      sourceId: hero.id,
      team: hero.team,
      x: at.x,
      y: at.y,
      radius: SKILLS.decretoRadius,
      damage: power,
      stunRadius: SKILLS.decretoCenterRadius,
      stunSeconds: SKILLS.decretoStunSeconds,
      slowSeconds: SKILLS.decretoSlowSeconds,
    });
    effect(world, "decretoAviso", hero, at, SKILLS.decretoRadius);
    return true;
  },

  "envenenador:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.cuspeLength, y: hero.y + dir.y * SKILLS.cuspeLength };
    const id = spawnSkillshot(world, hero, "cuspeVenenoso", target, SKILLS.cuspeSpeed, power, true);
    const rt = world.projectiles.get(id);
    if (rt) rt.poisonDps = SKILLS.cuspePoisonDps * skillScale(hero, "Q", power);
    return true;
  },
  "envenenador:W": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const end = dashEnd(world, hero, dir, SKILLS.trocaDistance);
    if (Math.hypot(end.x - hero.x, end.y - hero.y) < MIN_DASH) return false;
    const start = { x: hero.x, y: hero.y };
    const decoy = createDecoy(world, hero, power);
    // Quem estava batendo nele passa a bater na casca (é o que ele vê).
    world.state.players.forEach((h) => {
      if (h.targetId === hero.id && h.team !== hero.team) h.targetId = decoy.id;
    });
    hero.targetId = "";
    world.paths.delete(hero.id);
    world.dashes.set(hero.id, { end, speed: SKILLS.trocaSpeed, damage: 0, hitIds: new Set() });
    const rt = heroRuntime(world, hero.id);
    rt.camoFrom = world.state.time;
    rt.camoUntil = world.state.time + SKILLS.trocaCamoSeconds * 1000;
    hero.hidden = true; // já no mesmo patch em que a casca aparece
    effect(world, "troca", hero, end, 0, start);
    return true;
  },
  "envenenador:R": (world, hero, _aim, power) => {
    const { state } = world;
    const targets: (Hero | Minion)[] = [];
    for (const { unit, radius } of skillTargets(state, hero.team)) {
      if (remainingPoison(world, unit.id) <= 0) continue;
      if (Math.hypot(unit.x - hero.x, unit.y - hero.y) > SKILLS.erupcaoRange + radius) continue;
      const affected = state.players.get(unit.id) ?? state.minions.get(unit.id);
      if (affected) targets.push(affected);
    }
    // Ninguém envenenado por perto: não sai (e não gasta nada).
    if (targets.length === 0) return false;
    for (const unit of targets) {
      const damage = power + SKILLS.erupcaoRemaining * remainingPoison(world, unit.id);
      clearPoison(world, unit);
      // Inimigo escondido num arbusto não aparece pelo efeito.
      if (!(isHero(state, unit) && unit.hidden)) effect(world, "erupcao", hero, unit, 0, hero);
      applyDamage(world, unit, damage, hero.id, skillHit(world, hero.id));
      if (isHero(state, unit) && !unit.dead) unit.woundUntil = Math.max(unit.woundUntil, state.time + SKILLS.erupcaoWoundSeconds * 1000);
    }
    return true;
  },

  "berserker:Q": (world, hero, aim, power) => {
    const landing = { radius: SKILLS.saltoRadius, damage: power, slowSeconds: SKILLS.saltoSlowSeconds };
    const dir = direction(hero, aim);
    const wanted = Math.min(SKILLS.saltoDistance, Math.hypot(aim.x - hero.x, aim.y - hero.y));
    const end = dir ? dashEnd(world, hero, dir, wanted) : { x: hero.x, y: hero.y };
    hero.targetId = "";
    world.paths.delete(hero.id);
    if (Math.hypot(end.x - hero.x, end.y - hero.y) < MIN_DASH) {
      // Mira colada nele (ou parede na frente): bate no chão ali mesmo.
      land(world, hero, landing);
      return true;
    }
    world.dashes.set(hero.id, { end, speed: SKILLS.saltoSpeed, damage: 0, hitIds: new Set(), landing });
    effect(world, "salto", hero, end, SKILLS.saltoRadius);
    return true;
  },
  "berserker:W": (world, hero) => {
    const { state } = world;
    for (const { unit, radius } of skillTargets(state, hero.team)) {
      if (Math.hypot(unit.x - hero.x, unit.y - hero.y) > SKILLS.gritoRadius + radius) continue;
      const h = state.players.get(unit.id);
      const m = h ? undefined : state.minions.get(unit.id);
      if (h) fear(world, h, SKILLS.gritoFearSeconds, hero.id, hero);
      else if (m) fear(world, m, SKILLS.gritoMinionFearSeconds, hero.id, hero);
    }
    hero.rushUntil = state.time + SKILLS.gritoHasteSeconds * 1000;
    effect(world, "grito", hero, hero, SKILLS.gritoRadius);
    return true;
  },
  "berserker:R": (world, hero) => {
    hero.undyingUntil = world.state.time + SKILLS.imortalSeconds * 1000;
    effect(world, "imortal", hero, hero, 0);
    return true;
  },

  "malabarista:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.bumerangueLength, y: hero.y + dir.y * SKILLS.bumerangueLength };
    const id = spawnSkillshot(world, hero, "bumerangue", target, SKILLS.bumerangueSpeed, power, true);
    const rt = world.projectiles.get(id);
    if (rt) rt.boomerang = { returning: false, outHeroIds: new Set() };
    return true;
  },
  "malabarista:W": (world, hero, aim) => {
    if (!startDash(world, hero, aim, SKILLS.piruetaDistance, 0, "pirueta", SKILLS.piruetaSpeed)) return false;
    // O próximo auto-ataque sai na hora e alcança mais longe.
    const rt = heroRuntime(world, hero.id);
    rt.nextAttackAt = world.state.time;
    rt.attackLockUntil = 0;
    rt.piruetaUntil = world.state.time + SKILLS.piruetaSeconds * 1000;
    return true;
  },
  "malabarista:R": (world, hero) => {
    heroRuntime(world, hero.id).lequeUntil = world.state.time + SKILLS.lequeSeconds * 1000;
    effect(world, "leque", hero, hero, SKILLS.lequeRadius);
    return true;
  },

  "coruja:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const end = dashEnd(world, hero, dir, SKILLS.rasanteDistance);
    if (Math.hypot(end.x - hero.x, end.y - hero.y) < MIN_DASH) return false; // colada no obstáculo
    hero.targetId = "";
    world.paths.delete(hero.id);
    world.dashes.set(hero.id, { end, speed: SKILLS.rasanteSpeed, damage: power, hitIds: new Set(), strike: true });
    effect(world, "rasante", hero, end, 0);
    return true;
  },
  "carcereiro:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    // Cura uma parte do dano que entrou nos heróis (HP e escudo), depois da armadura.
    let dealt = 0;
    for (const unit of coneTargets(world, hero, dir, SKILLS.acoiteRange, SKILLS.acoiteAngle)) {
      const before = unit.hp + (isHero(world.state, unit) ? activeShield(world, unit) : 0);
      applyDamage(world, unit, power, hero.id, skillHit(world, hero.id));
      if (isHero(world.state, unit)) dealt += before - (unit.dead ? 0 : unit.hp + activeShield(world, unit));
    }
    if (dealt > 0) healHero(world, hero, dealt * SKILLS.acoiteHeal, hero.id);
    const tip = { x: hero.x + dir.x * SKILLS.acoiteRange, y: hero.y + dir.y * SKILLS.acoiteRange };
    effect(world, "acoite", hero, tip, SKILLS.acoiteRange, hero);
    return true;
  },
  "carcereiro:W": (world, hero, aim) => {
    const target = jailTarget(world, hero, aim, SKILLS.eloCastRange);
    if (!target) return false;
    startTether(world, hero, target);
    return true;
  },
  "carcereiro:R": (world, hero, aim) => {
    const target = jailTarget(world, hero, aim, SKILLS.sentencaCastRange);
    if (!target) return false;
    sentence(world, hero, target);
    return true;
  },

  "guardia:Q": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.jatoLength, y: hero.y + dir.y * SKILLS.jatoLength };
    const id = spawnSkillshot(world, hero, "jato", target, SKILLS.jatoSpeed, power, true);
    const rt = world.projectiles.get(id);
    if (rt) {
      rt.heal = SKILLS.jatoHeal * skillScale(hero, "Q", power) * healShieldMultiplier(hero);
      rt.healedIds = new Set([hero.id]);
      // Ela se cura ao lançar, com uma parte da cura dos aliados.
      healHero(world, hero, rt.heal * SKILLS.jatoSelfHealFraction, hero.id);
    }
    return true;
  },
  "guardia:W": (world, hero, aim, power) => {
    startBubble(world, hero, bubbleTarget(world, hero, aim), power * healShieldMultiplier(hero));
    return true;
  },
  "guardia:R": (world, hero, aim, power) => {
    const dir = direction(hero, aim);
    if (!dir) return false;
    const target = { x: hero.x + dir.x * SKILLS.maremotoLength, y: hero.y + dir.y * SKILLS.maremotoLength };
    spawnSkillshot(world, hero, "maremoto", target, SKILLS.maremotoSpeed, power, true);
    return true;
  },

  "coruja:W": (world, hero) => {
    startFlight(world, hero);
    effect(world, "voo", hero, hero, 0);
    return true;
  },
  "coruja:R": (world, hero, aim, power) => {
    const now = world.state.time;
    const start = { x: hero.x, y: hero.y };
    const end = landingSpot(world, start, clampToRange(hero, aim, SKILLS.mergulhoCastRange));
    const flyMs = SKILLS.mergulhoSeconds * 1000;
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    hero.targetId = "";
    world.paths.delete(hero.id);
    world.attackMoves.delete(hero.id);
    hero.airborneUntil = now + flyMs;
    hero.hidden = true; // já no patch em que ela sobe
    world.dashes.set(hero.id, {
      end,
      speed: Math.max(dist, 1) / SKILLS.mergulhoSeconds,
      damage: 0,
      hitIds: new Set(),
      arriveAt: now + flyMs,
      landing: {
        radius: SKILLS.mergulhoRadius,
        damage: power,
        slowSeconds: SKILLS.mergulhoSlowSeconds,
        stunRadius: SKILLS.mergulhoCenterRadius,
        stunSeconds: SKILLS.mergulhoStunSeconds,
        effect: "mergulho",
      },
    });
    effect(world, "mergulhoAviso", hero, end, SKILLS.mergulhoRadius, start);
    return true;
  },
};

/** Escudo que ainda vale no herói. */
function activeShield(world: World, hero: Hero): number {
  return world.state.time < hero.shieldUntil ? hero.shieldHp : 0;
}

/** Quanto a habilidade cresceu desde o nível 1 (nível e Bênção), para números que ficam em SKILLS. */
function skillScale(hero: Hero, slot: SkillSlot, power: number): number {
  const base = baseStats(hero.heroType).skills[slot].damage;
  return base > 0 ? power / base : 1;
}

/** Cuspe venenoso acertou: envenena (heróis e minions; monstros neutros e torres não). */
export function spitPoison(world: World, sourceId: string, unit: Unit, dps: number): void {
  const affected = world.state.players.get(unit.id) ?? world.state.minions.get(unit.id);
  if (affected && !affected.dead) applyPoison(world, affected, dps, SKILLS.cuspePoisonSeconds, sourceId);
}

/**
 * Caiu (Salto brutal, Mergulho): dano em volta e lentidão; no Mergulho, quem está no centro fica
 * atordoado em vez de lento.
 */
function land(world: World, hero: Hero, landing: NonNullable<Dash["landing"]>): void {
  hero.airborneUntil = 0;
  hero.hidden = false;
  const onHit = (unit: Hero | Minion) => {
    const body = isHero(world.state, unit) ? HERO_RADIUS : minionRadius((unit as Minion).kind);
    const centered = landing.stunRadius !== undefined && Math.hypot(unit.x - hero.x, unit.y - hero.y) <= landing.stunRadius + body;
    if (centered && landing.stunSeconds) stun(world, unit, landing.stunSeconds);
    else slow(world, unit, landing.slowSeconds);
  };
  areaBlast(world, hero.id, hero.team, hero, landing.radius, landing.damage, onHit);
  effect(world, landing.effect ?? "saltoImpacto", hero, hero, landing.radius);
}

/**
 * Fim do Chamado da coroa: a Princesa avança até ficar colada no herói (para em obstáculo), e ele
 * fica preso pelo avanço inteiro mais `chamadoRootSeconds`. Não acontece se ela morreu, está
 * atordoada ou presa, ou já está se deslocando.
 */
export function pullToHero(world: World, sourceId: string, targetId: string): void {
  const { state } = world;
  const hero = state.players.get(sourceId);
  const target = state.players.get(targetId);
  if (!hero || hero.dead || !target || target.dead || world.dashes.has(hero.id)) return;
  if (isIncapacitated(hero, state.time) || isRooted(hero, state.time)) return;
  const dir = direction(hero, target);
  if (!dir) return;
  const wanted = Math.max(0, Math.hypot(target.x - hero.x, target.y - hero.y) - HERO_RADIUS * 2);
  const end = dashEnd(world, hero, dir, wanted);
  const travel = Math.hypot(end.x - hero.x, end.y - hero.y);
  root(world, target, travel / SKILLS.chamadoDashSpeed + SKILLS.chamadoRootSeconds);
  // Igual à Marca da morte: depois de chegar, continua batendo nele.
  hero.targetId = target.id;
  world.paths.delete(hero.id);
  if (travel >= DASH_STEP) {
    world.dashes.set(hero.id, { end, speed: SKILLS.chamadoDashSpeed, damage: 0, hitIds: new Set() });
  }
  effect(world, "chamado", hero, end, 0);
}

/** Inimigos (heróis, minions e monstros) com o corpo dentro do cone à frente do herói. */
export function coneTargets(world: World, hero: Hero, dir: Vec2, range: number, angleDeg: number): Unit[] {
  const halfCos = Math.cos(((angleDeg / 2) * Math.PI) / 180);
  const out: Unit[] = [];
  for (const { unit, radius } of skillTargets(world.state, hero.team)) {
    const dx = unit.x - hero.x;
    const dy = unit.y - hero.y;
    const dist = Math.hypot(dx, dy);
    if (dist > range + radius) continue;
    // Colado no Samurai conta mesmo um pouco fora do ângulo.
    if (dist > radius && (dx * dir.x + dy * dir.y) / dist < halfCos) continue;
    out.push(unit);
  }
  return out;
}

/** Inimigo mais perto de `at` (até `radius` + corpo dele), sem contar herói escondido em arbusto. */
function nearestEnemy(
  world: World,
  team: string,
  at: Vec2,
  radius: number,
  accept: (u: Unit) => boolean = () => true,
): Unit | undefined {
  let best: Unit | undefined;
  let bestDist = Infinity;
  for (const { unit, radius: r } of skillTargets(world.state, team)) {
    if (!accept(unit) || (isHero(world.state, unit) && unit.hidden)) continue;
    const d = Math.hypot(unit.x - at.x, unit.y - at.y);
    if (d <= radius + r && d < bestDist) {
      bestDist = d;
      best = unit;
    }
  }
  return best;
}

/** Raio em cadeia: primeiro alvo, o inimigo mais perto do ponto mirado que esteja ao alcance do Xamã. */
export function chainStart(world: World, hero: Hero, aim: Vec2): Unit | undefined {
  return nearestEnemy(
    world,
    hero.team,
    aim,
    SKILLS.raioSearchRadius,
    (u) => Math.hypot(u.x - hero.x, u.y - hero.y) <= SKILLS.raioCastRange + HERO_RADIUS,
  );
}

/** Marca da morte: herói inimigo vivo mais perto do ponto mirado, ao alcance do Ninja. */
export function markTarget(world: World, hero: Hero, aim: Vec2): Hero | undefined {
  let best: Hero | undefined;
  let bestDist = Infinity;
  world.state.players.forEach((h) => {
    if (h.dead || h.hidden || h.team === hero.team) return;
    if (Math.hypot(h.x - hero.x, h.y - hero.y) > SKILLS.marcaCastRange + HERO_RADIUS) return;
    const d = Math.hypot(h.x - aim.x, h.y - aim.y);
    if (d <= SKILLS.marcaSearchRadius && d < bestDist) {
      bestDist = d;
      best = h;
    }
  });
  return best;
}

/**
 * Golpe da Marca da morte, depois do aviso: o Ninja aparece do outro lado do marcado (ou colado nele,
 * se atrás tiver parede) e fere. A marca prende: vale mesmo que ele tenha entrado num arbusto. Morto
 * ou no ar (Mergulho), não acontece.
 */
function strikeMark(world: World, hero: Hero, targetId: string, power: number): void {
  const target = world.state.players.get(targetId);
  if (!target || target.dead || world.state.time < target.airborneUntil) {
    world.events.push({ type: "skill", payload: { kind: "marcaFalha", heroId: hero.id, x: hero.x, y: hero.y, radius: 0, targetId } });
    return;
  }
  const dir = direction(hero, target) ?? { x: 1, y: 0 };
  effect(world, "marca", hero, target, 0);
  teleport(world, hero, dashEnd(world, target, dir, SKILLS.marcaBehind));
  applyDamage(world, target, power + (target.maxHp - target.hp) * SKILLS.marcaMissingHpFraction, hero.id, skillHit(world, hero.id));
  // Continua batendo nele, se sobreviveu.
  hero.targetId = target.dead ? "" : target.id;
}

/** Muda o herói de lugar na hora (sem deslocamento), cancelando o caminho que fazia. */
function teleport(world: World, hero: Hero, to: Vec2): void {
  hero.x = to.x;
  hero.y = to.y;
  world.paths.delete(hero.id);
}

function effect(world: World, kind: SkillEffect, hero: Hero, at: Vec2, radius: number, from?: Vec2): void {
  const payload = { kind, heroId: hero.id, x: at.x, y: at.y, radius };
  world.events.push({ type: "skill", payload: from ? { ...payload, fromX: from.x, fromY: from.y } : payload });
}

/** Mira além do alcance: vale o ponto no alcance máximo, na mesma direção. */
function clampToRange(from: Vec2, aim: Vec2, range: number): Vec2 {
  const dist = Math.hypot(aim.x - from.x, aim.y - from.y);
  const k = dist > range ? range / dist : 1;
  return { x: from.x + (aim.x - from.x) * k, y: from.y + (aim.y - from.y) * k };
}

/** Ponto final do deslocamento: até a distância máxima ou até o primeiro obstáculo. */
export function dashEnd(world: World, from: Vec2, dir: Vec2, maxDistance: number = SKILLS.investidaDistance): Vec2 {
  let end = { x: from.x, y: from.y };
  for (let d = DASH_STEP; d <= maxDistance; d += DASH_STEP) {
    const p = { x: from.x + dir.x * d, y: from.y + dir.y * d };
    if (!hasLineOfSight(world.grid, end, p, DASH_CLEARANCE)) break;
    end = p;
  }
  return end;
}

function startDash(
  world: World,
  hero: Hero,
  aim: Vec2,
  distance: number,
  damage: number,
  kind: "investida" | "passo" | "milCortes" | "pirueta",
  speed: number = SKILLS.investidaSpeed,
): boolean {
  const dir = direction(hero, aim);
  if (!dir) return false;
  const end = dashEnd(world, hero, dir, distance);
  if (Math.hypot(end.x - hero.x, end.y - hero.y) < MIN_DASH) return false; // colado no obstáculo
  // O deslocamento substitui qualquer ordem anterior.
  hero.targetId = "";
  world.paths.delete(hero.id);
  world.dashes.set(hero.id, { end, speed, damage, hitIds: new Set() });
  effect(world, kind, hero, end, 0);
  return true;
}

function spawnSkillshot(
  world: World,
  hero: Hero,
  kind: SkillshotKind,
  target: Vec2,
  speed: number,
  damage: number,
  pierce: boolean,
): string {
  const p = new Projectile();
  p.id = nextId(world, "p");
  p.kind = kind;
  p.x = hero.x;
  p.y = hero.y;
  p.targetX = target.x;
  p.targetY = target.y;
  p.ownerTeam = hero.team;
  p.speed = speed;
  world.state.projectiles.set(p.id, p);
  world.projectiles.set(p.id, { damage, sourceId: hero.id, hitIds: pierce ? new Set() : undefined });
  return p.id;
}

/**
 * Dano em quem estiver a até `padding` do segmento percorrido, uma vez por unidade.
 * Devolve quem foi atingido agora, do mais perto ao mais longe de `from`.
 */
export function hitAlongSegment(
  world: World,
  sourceId: string,
  team: string,
  from: Vec2,
  to: Vec2,
  padding: number,
  damage: number,
  hitIds: Set<string>,
): Unit[] {
  const hit: Unit[] = [];
  for (const { unit, radius } of skillTargets(world.state, team)) {
    if (hitIds.has(unit.id)) continue;
    if (distanceToSegment(unit, from, to) <= radius + padding) {
      hitIds.add(unit.id);
      hit.push(unit);
    }
  }
  hit.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
  for (const unit of hit) applyDamage(world, unit, damage, sourceId, skillHit(world, sourceId));
  return hit;
}

/** Primeiro inimigo do trecho (o mais perto de `from`) que passa no filtro. */
function firstAlongSegment(
  world: World,
  team: string,
  from: Vec2,
  to: Vec2,
  padding: number,
  accept: (unit: Unit) => boolean,
): Unit | undefined {
  let best: Unit | undefined;
  let bestDist = Infinity;
  for (const { unit, radius } of skillTargets(world.state, team)) {
    if (!accept(unit)) continue;
    if (distanceToSegment(unit, from, to) > radius + padding) continue;
    const d = Math.hypot(unit.x - from.x, unit.y - from.y);
    if (d < bestDist) {
      bestDist = d;
      best = unit;
    }
  }
  return best;
}

/** Shuriken e Cuspe venenoso: param no primeiro inimigo do trecho. Devolve quem foi atingido. */
export function hitFirstEnemy(
  world: World,
  sourceId: string,
  team: string,
  from: Vec2,
  to: Vec2,
  padding: number,
  damage: number,
): Unit | undefined {
  const unit = firstAlongSegment(world, team, from, to, padding, () => true);
  if (!unit) return undefined;
  applyDamage(world, unit, damage, sourceId, skillHit(world, sourceId));
  return unit;
}

/**
 * Cuspe venenoso: fere (e passa a `onHit`) os inimigos do trecho em ordem; atravessa heróis,
 * minions e monstros, mas para quando já acertou `maxHeroes` heróis ou `maxMinions` outras unidades
 * (contando os trechos anteriores, em `hitIds`). Devolve a unidade em que parou, ou undefined se
 * segue voando.
 */
export function pierceUnits(
  world: World,
  sourceId: string,
  team: string,
  from: Vec2,
  to: Vec2,
  padding: number,
  damage: number,
  hitIds: Set<string>,
  limits: { maxHeroes: number; maxMinions: number },
  onHit: (unit: Unit) => void,
): Unit | undefined {
  let heroes = 0;
  for (const id of hitIds) if (world.state.players.has(id)) heroes++;
  let others = hitIds.size - heroes;
  const inLine: Unit[] = [];
  for (const { unit, radius } of skillTargets(world.state, team)) {
    if (!hitIds.has(unit.id) && distanceToSegment(unit, from, to) <= radius + padding) inLine.push(unit);
  }
  inLine.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
  for (const unit of inLine) {
    hitIds.add(unit.id);
    applyDamage(world, unit, damage, sourceId, skillHit(world, sourceId));
    onHit(unit);
    if (isHero(world.state, unit)) heroes++;
    else others++;
    if (heroes >= limits.maxHeroes || others >= limits.maxMinions) return unit;
  }
  return undefined;
}

/**
 * Flecha do caçador: atravessa minions sem parar e para no primeiro herói inimigo do trecho
 * (o mais perto de onde a flecha estava). Devolve o ponto de impacto, ou undefined se não acertou.
 */
export function hitFirstHero(
  world: World,
  sourceId: string,
  team: string,
  from: Vec2,
  to: Vec2,
  padding: number,
  damage: number,
): Vec2 | undefined {
  const best = firstAlongSegment(world, team, from, to, padding, (u) => isHero(world.state, u)) as Hero | undefined;
  if (!best) return undefined;
  const at = { x: best.x, y: best.y };
  applyDamage(world, best, damage, sourceId, skillHit(world, sourceId));
  if (!best.dead) stun(world, best, SKILLS.cacadorStunSeconds);
  world.events.push({ type: "skill", payload: { kind: "cacador", heroId: sourceId, x: at.x, y: at.y, radius: 0 } });
  return at;
}

/** Dano em área em volta do ponto; `onHit` aplica o efeito extra (atordoar, deixar lento) em quem sobreviveu. */
function areaBlast(
  world: World,
  sourceId: string,
  team: string,
  at: Vec2,
  radius: number,
  damage: number,
  onHit?: (unit: Parameters<typeof stun>[1]) => void,
): void {
  const { state } = world;
  for (const { unit, radius: r } of skillTargets(state, team)) {
    if (Math.hypot(unit.x - at.x, unit.y - at.y) > radius + r) continue;
    applyDamage(world, unit, damage, sourceId, skillHit(world, sourceId));
    if (!onHit || unit.dead) continue;
    const affected = state.players.get(unit.id) ?? state.minions.get(unit.id);
    if (affected) onHit(affected);
  }
}

/** Explosão da bola de fogo: dano em área em volta do ponto. */
export function explodeFireball(world: World, sourceId: string, team: string, at: Vec2, damage: number): void {
  areaBlast(world, sourceId, team, at, SKILLS.fireballRadius, damage);
  world.events.push({
    type: "skill",
    payload: { kind: "fireball", heroId: sourceId, x: at.x, y: at.y, radius: SKILLS.fireballRadius },
  });
}

/** Efeitos com atraso que chegaram na hora (queda do Meteoro). */
export function updateDelayed(world: World): void {
  const { state } = world;
  if (world.delayed.length === 0) return;
  const due = world.delayed.filter((d) => state.time >= d.at);
  if (due.length === 0) return;
  world.delayed = world.delayed.filter((d) => state.time < d.at);
  for (const d of due) {
    // Decreto real: atordoa quem está no centro e deixa lento o resto da área.
    const onHit =
      d.stunSeconds || d.slowSeconds
        ? (unit: Hero | Minion) => {
            const body = isHero(state, unit) ? HERO_RADIUS : minionRadius((unit as Minion).kind);
            const centered = Math.hypot(unit.x - d.x, unit.y - d.y) <= (d.stunRadius ?? 0) + body;
            if (centered && d.stunSeconds) stun(world, unit, d.stunSeconds);
            else if (d.slowSeconds) slow(world, unit, d.slowSeconds);
          }
        : undefined;
    withCastSlot(world, d.slot, () => areaBlast(world, d.sourceId, d.team, d, d.radius, d.damage, onHit));
    world.events.push({ type: "skill", payload: { kind: d.effect ?? "meteoro", heroId: d.sourceId, x: d.x, y: d.y, radius: d.radius } });
  }
}

/**
 * Áreas no chão, em pulsos. Santuário: cura os heróis aliados e deixa lentos os inimigos dentro.
 * Tempestade: cai um raio que fere os inimigos dentro.
 */
export function updateZones(world: World): void {
  const { state } = world;
  if (world.zones.length === 0) return;
  for (const zone of world.zones) {
    while (zone.nextPulseAt <= state.time && zone.nextPulseAt < zone.until) {
      zone.nextPulseAt += zone.pulseMs;
      if (zone.kind === "nuvem") {
        // Nuvem da casca: envenena quem está dentro; o veneno dura um pouco depois de sair.
        for (const { unit, radius } of skillTargets(state, zone.team)) {
          if (Math.hypot(unit.x - zone.x, unit.y - zone.y) > zone.radius + radius) continue;
          const affected = state.players.get(unit.id) ?? state.minions.get(unit.id);
          if (affected) applyPoison(world, affected, zone.poisonDps ?? 0, SKILLS.cascaPoisonSeconds, zone.sourceId);
        }
        continue;
      }
      if (zone.kind === "tempestade") {
        withCastSlot(world, zone.slot, () => areaBlast(world, zone.sourceId, zone.team, zone, zone.radius, zone.damagePerPulse));
        world.events.push({
          type: "skill",
          payload: { kind: "trovao", heroId: zone.sourceId, x: zone.x, y: zone.y, radius: zone.radius },
        });
        continue;
      }
      for (const ally of alliedHeroes(state, zone.team, zone, zone.radius)) healHero(world, ally, zone.healPerPulse, zone.sourceId);
      for (const { unit, radius } of skillTargets(state, zone.team)) {
        if (Math.hypot(unit.x - zone.x, unit.y - zone.y) > zone.radius + radius) continue;
        const affected = state.players.get(unit.id) ?? state.minions.get(unit.id);
        if (affected) slow(world, affected, SKILLS.santuarioSlowSeconds);
      }
    }
  }
  world.zones = world.zones.filter((z) => state.time < z.until);
}

/** Avança os deslocamentos em andamento; a Investida e os Mil cortes ferem os inimigos no caminho. */
export function updateDashes(world: World, dt: number): void {
  const { state } = world;
  const previousSlot = world.castSlot;
  for (const [heroId, dash] of world.dashes) {
    // Os golpes do avanço (e da queda) vão para o resumo da morte com a habilidade dele.
    world.castSlot = dash.slot;
    const hero = state.players.get(heroId);
    if (!hero || hero.dead || state.phase !== "playing") {
      world.dashes.delete(heroId);
      continue;
    }
    if (dash.mark) {
      // Marca da morte: parado esperando o golpe; atordoado ou com medo, desiste (a recarga fica).
      if (isIncapacitated(hero, state.time)) {
        world.dashes.delete(heroId);
        world.events.push({ type: "skill", payload: { kind: "marcaFalha", heroId, x: hero.x, y: hero.y, radius: 0, targetId: dash.mark.targetId } });
      } else if (dash.arriveAt === undefined || state.time >= dash.arriveAt) {
        world.dashes.delete(heroId);
        strikeMark(world, hero, dash.mark.targetId, dash.mark.damage);
      }
      continue;
    }
    const from = { x: hero.x, y: hero.y };
    const dx = dash.end.x - from.x;
    const dy = dash.end.y - from.y;
    const dist = Math.hypot(dx, dy);
    const step = dash.speed * dt;
    const to = dist <= step ? dash.end : { x: from.x + (dx / dist) * step, y: from.y + (dy / dist) * step };
    if (dash.strike) {
      // Rasante: para colado no primeiro inimigo do caminho, fere e marca.
      const unit = firstAlongSegment(world, hero.team, from, to, HERO_RADIUS + SKILLS.investidaHitPadding, (u) => !(isHero(state, u) && u.hidden));
      if (unit) {
        const len = Math.hypot(to.x - from.x, to.y - from.y);
        const ahead = len > 0 ? ((unit.x - from.x) * (to.x - from.x) + (unit.y - from.y) * (to.y - from.y)) / len : 0;
        const stop = Math.max(0, Math.min(len, ahead - HERO_RADIUS * 2));
        if (len > 0) {
          hero.x = from.x + ((to.x - from.x) / len) * stop;
          hero.y = from.y + ((to.y - from.y) / len) * stop;
        }
        world.dashes.delete(heroId);
        applyDamage(world, unit, dash.damage, heroId, skillHit(world, heroId));
        if (!unit.dead) {
          markUnit(world, hero, unit);
          // Continua batendo nele (o próximo golpe gasta a marca).
          hero.targetId = unit.id;
        }
        continue;
      }
    }
    hero.x = to.x;
    hero.y = to.y;
    if (dash.damage > 0 && !dash.strike) {
      hitAlongSegment(world, heroId, hero.team, from, to, HERO_RADIUS + SKILLS.investidaHitPadding, dash.damage, dash.hitIds);
    }
    if (to !== dash.end) continue;
    // Mergulho: espera no ar até a hora de cair.
    if (dash.arriveAt !== undefined && state.time < dash.arriveAt) continue;
    if (dash.landing) {
      world.dashes.delete(heroId);
      land(world, hero, dash.landing);
    } else if (dash.returnTo) {
      // Mil cortes: chegou na ponta e volta; cada inimigo pode levar o corte de novo.
      dash.end = dash.returnTo;
      dash.returnTo = undefined;
      dash.hitIds = new Set();
      world.events.push({ type: "skill", payload: { kind: "milCortes", heroId, x: dash.end.x, y: dash.end.y, radius: 0 } });
    } else {
      world.dashes.delete(heroId);
    }
  }
  world.castSlot = previousSlot;
}
