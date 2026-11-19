// Bot: herói controlado pelo servidor. Ocupa as vagas vazias do formato da sala (ex.: o 4º lugar
// de um 2v2) e serve para testar sozinho (DEV_SOLO).
// Ele usa as mesmas ações de um jogador (andar, atacar, Q/W/R, loja) e decide a cada BOT.thinkMs,
// nesta ordem de prioridade:
//   1. recuar  — vida muito baixa (vai para a base até recuperar um pouco), debaixo da torre
//                inimiga sem minions aliados na frente, apanhando de minions inimigos, ou
//                machucado e perto do herói inimigo;
//   2. lutar   — herói inimigo por perto, se a vida permitir (e usa R, W e Q nele; o Monge cura a si mesmo);
//   3. runa    — runa por perto, se nenhum herói inimigo estiver mais perto dela;
//   4. Ciclope — ajuda o aliado que já está nele ou começa junto com um aliado (nunca sozinho);
//   5. acampamento — termina o acampamento em que já está brigando;
//   6. farmar  — minion inimigo por perto, de preferência o que morre no próximo golpe;
//   7. empurrar — torre inimiga atacável enquanto os minions aliados apanham dela;
//   8. jungle  — sem minion para farmar, limpa um acampamento por perto que dê para aguentar;
//   9. acompanhar a onda — logo atrás do minion aliado mais à frente (ou na própria torre),
//      de preferência escondido num arbusto ali do lado.
// Machucado (abaixo de BOT.cautiousHp) ele não briga nem empurra: só farma de longe.
// Na base ou morto, compra o próximo item da lista do herói que der para pagar.

import {
  BOT,
  CAMP_MONSTERS,
  HERO_RADIUS,
  ITEMS,
  SHOP,
  SKILLS,
  towerStats,
  distance,
  findPath,
  getSpawnPoint,
  buyBlockedReason,
  heroAttacksPerSecond,
  isCampMonsterKind,
  canUseShop,
  isStunned,
  laneMap,
  skillBlockedReason,
  type HeroType,
  type ItemId,
  type SkillSlot,
  type Team,
  type Vec2,
} from "@moba/shared";
import type { Hero, Minion, Monster, Tower, Unit } from "@moba/shared/schema";
import { gameBushes } from "../grid";
import { attackDistance, type BotRuntime, type World } from "../world";
import { campHome, campOf } from "./camps";
import { isValidTarget } from "./damage";
import { createHero } from "./heroLifecycle";
import { heroDamage, heroStats } from "./heroStats";
import { buyItem } from "./shop";
import { castSkill } from "./skills";
import { LANE } from "./minionLifecycle";

/** Não pede movimento novo se o destino mudou menos que isso. */
const SAME_DESTINATION = 24;
/** Já chegou: não anda por menos que isso. */
const ARRIVED = 16;
/** Quanto recua de uma vez quando está debaixo da torre inimiga. */
const TOWER_BACKOFF = 200;

/** Ordem de compra de cada herói (repete itens não únicos se sobrar espaço). */
const BUILD: Record<HeroType, ItemId[]> = {
  cavaleiro: ["botas", "cota", "espada", "armadura"],
  maga: ["botas", "cristal", "amuleto", "espada"],
  arqueiro: ["botas", "luvas", "espada", "lamina"],
  monge: ["botas", "cristal", "amuleto", "cota"],
  ninja: ["botas", "espada", "luvas", "lamina"],
};

/** Cria o herói do bot e passa a controlá-lo. */
export function addBot(world: World, id: string, name: string, team: Team, heroType: HeroType): Hero {
  const spawn = getSpawnPoint(laneMap, team);
  const hero = createHero(id, name, team, heroType, spawn.x, spawn.y);
  hero.ready = true;
  world.state.players.set(id, hero);
  world.bots.set(id, { nextThinkAt: 0, retreating: false });
  return hero;
}

export function updateBots(world: World): void {
  const { state } = world;
  for (const [id, rt] of world.bots) {
    const hero = state.players.get(id);
    if (!hero || state.time < rt.nextThinkAt) continue;
    rt.nextThinkAt = state.time + BOT.thinkMs;
    shop(world, hero);
    if (hero.dead || world.dashes.has(id) || isStunned(hero, state.time)) continue;
    think(world, hero, rt);
  }
}

function think(world: World, hero: Hero, rt: BotRuntime): void {
  const { state } = world;
  const team = hero.team as Team;
  const hp = hpRatio(hero);

  // 1. Recuar.
  if (hp < BOT.fleeHp) rt.retreating = true;
  else if (hp >= BOT.resumeHp) rt.retreating = false;
  if (rt.retreating) {
    escape(world, hero);
    moveTo(world, hero, rt, getSpawnPoint(laneMap, team));
    return;
  }
  if (isUnsafe(world, hero, hero)) {
    moveTo(world, hero, rt, stepTowardBase(hero, team, TOWER_BACKOFF));
    return;
  }
  const cautious = hp < BOT.cautiousHp;
  if (minionsOnMe(world, hero) >= (cautious ? 1 : BOT.minionAggroLimit)) {
    moveTo(world, hero, rt, stepTowardBase(hero, team, TOWER_BACKOFF));
    return;
  }
  const enemy = nearest(hero, state.players.values(), (h) => isValidTarget(state, hero, h) && distance(hero, h) <= BOT.fightRadius);
  const finishing = !!enemy && hpRatio(enemy) < Math.min(hp, BOT.finishHp);
  if (cautious && enemy && !finishing && distance(hero, enemy) < threatRange(enemy)) {
    moveTo(world, hero, rt, stepTowardBase(hero, team, TOWER_BACKOFF));
    return;
  }

  // 2. Lutar.
  if (enemy && (hp >= BOT.fightMinHp || finishing) && !isUnsafe(world, hero, enemy)) {
    // Deslocamentos substituem a ordem atual; o ataque volta no próximo pensamento.
    if (trySkillsOnHero(world, hero, enemy) && world.dashes.has(hero.id)) return;
    attack(world, hero, rt, enemy);
    return;
  }

  // 3. Runa.
  const rune = runeToTake(world, hero);
  if (rune) {
    moveTo(world, hero, rt, rune);
    return;
  }

  // 4. Ciclope.
  const monster = cautious ? undefined : epicTarget(world, hero);
  if (monster) {
    attack(world, hero, rt, monster);
    return;
  }

  // 5. Acampamento: termina o que começou.
  const campMonster = campFight(world, hero);
  if (campMonster) {
    attack(world, hero, rt, campMonster);
    return;
  }

  // 6. Farmar: o minion que morre no próximo golpe; senão o mais fraco.
  const minions = [...state.minions.values()].filter(
    (m) =>
      isValidTarget(state, hero, m) &&
      distance(hero, m) <= BOT.farmRadius &&
      !isUnsafe(world, hero, m) &&
      !(cautious && enemy && distance(m, enemy) < threatRange(enemy)),
  );
  if (minions.length > 0) {
    tryFireballFarm(world, hero, minions);
    const damage = heroDamage(hero);
    const lastHit = minions.filter((m) => m.hp <= damage).sort((a, b) => distance(hero, a) - distance(hero, b))[0];
    const weakest = [...minions].sort((a, b) => a.hp - b.hp)[0]!;
    attack(world, hero, rt, lastHit ?? weakest);
    return;
  }

  // 7. Empurrar: torre atacável com minions aliados apanhando dela.
  const tower = cautious
    ? undefined
    : nearest(hero, state.towers.values(), (t) => isValidTarget(state, hero, t) && alliesTanking(world, team, t) >= BOT.minTankers);
  if (tower) {
    attack(world, hero, rt, tower);
    return;
  }

  // 8. Jungle: sem minion para farmar nem torre para empurrar, limpa um acampamento por perto.
  const camp = cautious ? undefined : campToClear(world, hero);
  if (camp) {
    attack(world, hero, rt, camp);
    return;
  }

  // 9. Acompanhar a onda, escondido num arbusto se houver um ali do lado.
  const spot = waitingSpot(world, team);
  moveTo(world, hero, rt, bushNear(world, hero, spot) ?? spot);
}

/** Herói inimigo vivo e visível (o escondido em arbusto o bot não vê). */
function visibleEnemies(world: World, hero: Hero): Hero[] {
  return [...world.state.players.values()].filter((h) => !h.dead && !h.hidden && h.team !== hero.team);
}

/** Runa a até BOT.runeRadius, segura e sem herói inimigo mais perto dela. */
function runeToTake(world: World, hero: Hero): Vec2 | undefined {
  const enemies = visibleEnemies(world, hero);
  for (const rune of world.state.runes.values()) {
    if (!rune.kind) continue;
    const d = distance(hero, rune);
    if (d > BOT.runeRadius || isUnsafe(world, hero, rune)) continue;
    if (enemies.some((e) => distance(e, rune) < d)) continue;
    return { x: rune.x, y: rune.y };
  }
  return undefined;
}

/**
 * Ciclope a enfrentar agora: um aliado já está brigando com ele, ou o bot e um aliado por perto
 * têm nível e vida para começar. Nunca sozinho, nem com herói inimigo à vista perto do covil.
 */
function epicTarget(world: World, hero: Hero): Monster | undefined {
  const { state } = world;
  if (hpRatio(hero) < BOT.epicMinHp) return undefined;
  const enemies = visibleEnemies(world, hero);
  const allies = [...state.players.values()].filter((h) => !h.dead && h.team === hero.team && h.id !== hero.id);
  for (const monster of state.monsters.values()) {
    if (isCampMonsterKind(monster.kind)) continue;
    if (monster.dead || distance(hero, monster) > BOT.epicJoinRadius) continue;
    if (enemies.some((e) => distance(e, monster) <= BOT.epicEnemyRadius)) continue;
    const allyFighting = allies.some((a) => a.targetId === monster.id || monster.targetId === a.id);
    if (allyFighting) return monster;
    if (hero.level < BOT.epicMinLevel) continue;
    const partner = allies.some(
      (a) => a.level >= BOT.epicMinLevel && hpRatio(a) >= BOT.epicMinHp && distance(a, hero) <= BOT.epicAllyRadius,
    );
    if (partner) return monster;
  }
  return undefined;
}

/** Monstro de acampamento que está brigando com o bot (ou que ele está atacando): o mais fraco. */
function campFight(world: World, hero: Hero): Monster | undefined {
  let best: Monster | undefined;
  for (const m of world.state.monsters.values()) {
    if (m.dead || !isCampMonsterKind(m.kind)) continue;
    if (m.targetId !== hero.id && hero.targetId !== m.id) continue;
    if (!best || m.hp < best.hp) best = m;
  }
  return best;
}

/** Acampamento a limpar agora: perto, seguro e que dá para aguentar. Devolve o monstro mais fraco dele. */
function campToClear(world: World, hero: Hero): Monster | undefined {
  const { state } = world;
  if (hpRatio(hero) < BOT.campMinHp) return undefined;
  const camps = new Map<string, Monster[]>();
  for (const m of state.monsters.values()) {
    if (m.dead || !isCampMonsterKind(m.kind)) continue;
    const id = campOf(m);
    camps.set(id, [...(camps.get(id) ?? []), m]);
  }
  const enemies = visibleEnemies(world, hero);
  let best: Monster | undefined;
  let bestDist: number = BOT.campRadius;
  for (const monsters of camps.values()) {
    const home = campHome(monsters[0]!);
    const d = distance(hero, home);
    if (d > bestDist || isUnsafe(world, hero, home)) continue;
    if (enemies.some((e) => distance(e, home) <= BOT.campEnemyRadius)) continue;
    if (!canClearCamp(world, hero, monsters)) continue;
    bestDist = d;
    best = [...monsters].sort((a, b) => a.hp - b.hp)[0];
  }
  return best;
}

/**
 * A conta do acampamento: o tempo para matar tudo (com o dano dele e dos aliados perto) vezes o
 * dano dos monstros (que vão morrendo, daí o 0,6) precisa deixar o bot acima de BOT.resumeHp.
 */
export function canClearCamp(world: World, hero: Hero, monsters: Monster[]): boolean {
  let dps = 0;
  for (const h of world.state.players.values()) {
    if (h.dead || h.team !== hero.team || distance(h, hero) > BOT.campAllyRadius) continue;
    dps += heroDamage(h) * heroAttacksPerSecond(h);
  }
  if (dps <= 0) return false;
  let hp = 0;
  let incoming = 0;
  for (const m of monsters) {
    const s = CAMP_MONSTERS[m.kind as keyof typeof CAMP_MONSTERS];
    hp += m.hp;
    incoming += s.damage * s.attacksPerSecond;
  }
  const expected = incoming * (hp / dps) * 0.6;
  return expected < hero.hp - hero.maxHp * BOT.resumeHp;
}

/** Ponto dentro do arbusto mais perto de `spot` (a até BOT.bushWaitRadius), fora do alcance de torre inimiga. */
function bushNear(world: World, hero: Hero, spot: Vec2): Vec2 | undefined {
  let best: Vec2 | undefined;
  let bestDist: number = BOT.bushWaitRadius;
  for (const c of gameBushes.tileCenters()) {
    const d = distance(c, spot);
    if (d > bestDist || isUnsafe(world, hero, c)) continue;
    bestDist = d;
    best = { x: c.x, y: c.y };
  }
  return best;
}

/** Minions inimigos mirando no bot agora. */
function minionsOnMe(world: World, hero: Hero): number {
  let count = 0;
  world.state.minions.forEach((m) => {
    if (!m.dead && m.team !== hero.team && m.targetId === hero.id) count++;
  });
  return count;
}

/** Até onde o herói inimigo alcança, com folga: o bot machucado fica fora disso. */
function threatRange(enemy: Hero): number {
  return heroStats(enemy).range + BOT.cautiousMargin;
}

function hpRatio(u: Unit): number {
  return u.maxHp > 0 ? u.hp / u.maxHp : 0;
}

function nearest<T extends Unit>(from: Vec2, units: Iterable<T>, accept: (u: T) => boolean): T | undefined {
  let best: T | undefined;
  let bestDist = Infinity;
  for (const u of units) {
    if (!accept(u)) continue;
    const d = distance(from, u);
    if (d < bestDist) {
      bestDist = d;
      best = u;
    }
  }
  return best;
}

/** Sentido em x de avanço do time (o azul ataca para a direita). */
function forward(team: Team): number {
  return team === "blue" ? 1 : -1;
}

function stepTowardBase(from: Vec2, team: Team, amount: number): Vec2 {
  return { x: from.x - forward(team) * amount, y: LANE.blue.y };
}

/** Minions aliados dentro do alcance da torre inimiga (são eles que ela ataca primeiro). */
function alliesTanking(world: World, team: Team, tower: Tower): number {
  let count = 0;
  world.state.minions.forEach((m) => {
    if (!m.dead && m.team === team && distance(m, tower) <= towerStats(tower.tier).range) count++;
  });
  return count;
}

/**
 * Ficar em `at` (ou ir atrás de `at`) coloca o bot debaixo de uma torre inimiga viva sem minions
 * aliados apanhando no lugar dele, ou a torre já está mirando nele?
 */
function isUnsafe(world: World, hero: Hero, at: Vec2): boolean {
  const team = hero.team as Team;
  for (const tower of world.state.towers.values()) {
    if (tower.dead || tower.team === team) continue;
    const danger = towerStats(tower.tier).range + BOT.towerDangerMargin;
    if (tower.targetId === hero.id && distance(hero, tower) <= danger) return true;
    if (distance(at, tower) <= danger && alliesTanking(world, team, tower) < BOT.minTankers) {
      return true;
    }
  }
  return false;
}

/** Atrás do minion aliado mais à frente; sem minions, um pouco à frente da torre aliada mais avançada. */
function waitingSpot(world: World, team: Team): Vec2 {
  const dir = forward(team);
  const laneY = LANE.blue.y;
  let front: Minion | undefined;
  world.state.minions.forEach((m) => {
    if (m.dead || m.team !== team) return;
    if (!front || (m.x - front.x) * dir > 0) front = m;
  });
  if (front) return { x: front.x - dir * BOT.followBehind, y: laneY };

  let tower: Tower | undefined;
  world.state.towers.forEach((t) => {
    if (t.dead || t.team !== team) return;
    if (!tower || (t.x - tower.x) * dir > 0) tower = t;
  });
  if (tower) return { x: tower.x + dir * 60, y: laneY };
  return getSpawnPoint(laneMap, team);
}

function moveTo(world: World, hero: Hero, rt: BotRuntime, to: Vec2): void {
  hero.targetId = "";
  if (distance(hero, to) <= ARRIVED) {
    world.paths.delete(hero.id);
    rt.moveTo = undefined;
    return;
  }
  if (rt.moveTo && distance(rt.moveTo, to) < SAME_DESTINATION && world.paths.has(hero.id)) return;
  rt.moveTo = { x: to.x, y: to.y };
  const path = findPath(world.grid, hero, to);
  if (path.length > 0) world.paths.set(hero.id, path);
  else world.paths.delete(hero.id);
}

/** Mesma coisa que o comando "attack" do jogador: o sistema de combate persegue e bate. */
function attack(world: World, hero: Hero, rt: BotRuntime, target: Unit): void {
  rt.moveTo = undefined;
  if (hero.targetId === target.id) return;
  hero.targetId = target.id;
  world.paths.delete(hero.id);
}

/** Alcance em que a Q de cada herói vale a pena contra um herói. */
function qReach(hero: Hero): number {
  switch (hero.heroType) {
    case "cavaleiro":
      return SKILLS.investidaDistance + HERO_RADIUS;
    case "maga":
      return Math.min(SKILLS.fireballCastRange, heroStats(hero).range + 150);
    case "arqueiro":
      return SKILLS.arrowLength;
    case "monge":
      return SKILLS.palmaCastRange;
    case "ninja":
      return SKILLS.shurikenLength;
    default:
      return 0;
  }
}

function ready(world: World, hero: Hero, slot: SkillSlot): boolean {
  return !skillBlockedReason(hero, slot, world.state.time);
}

/** Na briga: R se o inimigo estiver ao alcance, depois W, depois Q. Devolve true se usou alguma. */
function trySkillsOnHero(world: World, hero: Hero, enemy: Hero): boolean {
  const d = attackDistance(world.state, hero, enemy);
  const at = { x: enemy.x, y: enemy.y };
  const cast = (slot: SkillSlot, aim: Vec2 = at) => ready(world, hero, slot) && castSkill(world, hero, slot, aim);

  switch (hero.heroType) {
    case "cavaleiro":
      if (d <= SKILLS.sismoRadius && cast("R", hero)) return true;
      if (hpRatio(hero) < BOT.shieldBelowHp && cast("W", hero)) return true;
      break;
    case "maga":
      if (d <= SKILLS.meteoroCastRange && cast("R")) return true;
      if (d <= SKILLS.geadaCastRange && cast("W")) return true;
      break;
    case "arqueiro":
      if (d <= BOT.hunterArrowRange && cast("R")) return true;
      // Inimigo colado: salta para trás (e ganha velocidade de ataque).
      if (d <= BOT.kiteDistance && cast("W", stepTowardBase(hero, hero.team as Team, SKILLS.passoDistance))) return true;
      break;
    case "monge": {
      // Santuário entre ele e o inimigo: cura um e deixa o outro lento.
      const middle = { x: (hero.x + enemy.x) / 2, y: (hero.y + enemy.y) / 2 };
      if (d <= SKILLS.santuarioRadius * 1.5 && cast("R", middle)) return true;
      if (hpRatio(hero) < BOT.shieldBelowHp && cast("W", hero)) return true;
      // Machucado: a Palma vai nele mesmo.
      if (hpRatio(hero) < BOT.healBelowHp && cast("Q", hero)) return true;
      break;
    }
    case "ninja":
      if (d <= SKILLS.marcaCastRange && hpRatio(enemy) < BOT.markBelowHp && cast("R")) return true;
      // Longe demais para bater: some na fumaça e aparece do lado dele.
      if (d > heroStats(hero).range + HERO_RADIUS && d <= SKILLS.fumacaDistance && cast("W")) return true;
      break;
  }
  return d <= qReach(hero) && cast("Q");
}

/**
 * Fugindo com o inimigo perto: Escudo (Cavaleiro), Bênção (Monge) ou salto na direção da base
 * (Passo ágil do Arqueiro, Bomba de fumaça do Ninja).
 */
function escape(world: World, hero: Hero): void {
  const state = world.state;
  const threat = nearest(hero, state.players.values(), (h) => isValidTarget(state, hero, h) && distance(hero, h) <= BOT.fightRadius);
  if (!threat || !ready(world, hero, "W")) return;
  const team = hero.team as Team;
  switch (hero.heroType) {
    case "cavaleiro":
    case "monge":
      castSkill(world, hero, "W", hero);
      break;
    case "arqueiro":
      castSkill(world, hero, "W", stepTowardBase(hero, team, SKILLS.passoDistance));
      break;
    case "ninja":
      castSkill(world, hero, "W", stepTowardBase(hero, team, SKILLS.fumacaDistance));
      break;
  }
}

/** Maga: bola de fogo no meio de um bolo de minions, se sobrar mana. */
function tryFireballFarm(world: World, hero: Hero, minions: Minion[]): boolean {
  if (hero.heroType !== "maga" || hero.maxMana <= 0) return false;
  if (hero.mana / hero.maxMana < BOT.fireballFarmMana || !ready(world, hero, "Q")) return false;
  for (const center of minions) {
    if (distance(hero, center) > SKILLS.fireballCastRange) continue;
    const hits = minions.filter((m) => distance(m, center) <= SKILLS.fireballRadius).length;
    if (hits >= BOT.fireballFarmMinions) return castSkill(world, hero, "Q", { x: center.x, y: center.y });
  }
  return false;
}

/** Melhorias de cada item (a do item de origem). */
const UPGRADE_OF = new Map<string, ItemId>(
  (Object.keys(ITEMS) as ItemId[]).flatMap((id) => {
    const from = ITEMS[id].upgradeFrom;
    return from ? [[from, id] as const] : [];
  }),
);

/**
 * Na base ou morto: compra o próximo item da lista que der para pagar. Com a lista completa, repete
 * o último enquanto houver espaço e, com os espaços cheios, melhora os itens na ordem dos espaços.
 */
function shop(world: World, hero: Hero): void {
  if (!canUseShop(hero)) return;
  const build = BUILD[hero.heroType as HeroType] ?? BUILD.cavaleiro;
  const owned = [...hero.items];
  const missing = build.find((id) => !owned.includes(id));
  let next: ItemId | undefined = missing;
  if (!next && owned.length < SHOP.slots) next = build[build.length - 1];
  if (!next) next = owned.map((id) => UPGRADE_OF.get(id)).find((id) => id !== undefined);
  if (next && !buyBlockedReason(hero, next)) buyItem(world, hero, next);
}
