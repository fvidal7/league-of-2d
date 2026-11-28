// Bot: herói controlado pelo servidor. Ocupa as vagas vazias do formato da sala (ex.: o 4º lugar
// de um 2v2) e serve para testar sozinho (DEV_SOLO).
// Ele usa as mesmas ações de um jogador (andar, atacar, Q/W/R, loja) e decide a cada `thinkMs` da
// dificuldade da sala (BOT_DIFFICULTY, `botLevel`), nesta ordem de prioridade:
//   1. recuar  — vida muito baixa (vai para a base até recuperar um pouco, pela rota que desvia
//                dos inimigos e, se alguém o persegue, despistando num arbusto), debaixo da torre
//                inimiga sem minions aliados na frente, apanhando de minions inimigos, ou
//                machucado e perto do herói inimigo;
//   2. lutar   — herói inimigo por perto, se a vida permitir (e usa R, W e Q nele; o Monge cura a si mesmo);
//   2b. fechar — nexus inimigo vulnerável, com vantagem e ninguém defendendo: vai nele em vez de
//                farmar, com menos minions na frente e esperando o aliado mais perto (closeOutTarget);
//   3. runa    — runa por perto, se nenhum herói inimigo estiver mais perto dela;
//   4. Ciclope — ajuda o aliado que já está nele ou começa junto com um aliado (nunca sozinho);
//   5. acampamento — termina o acampamento em que já está brigando;
//   6. farmar  — minion inimigo por perto, de preferência o que morre no próximo golpe;
//   7. empurrar — torre inimiga atacável enquanto os minions aliados apanham dela;
//   8. jungle  — sem minion para farmar, limpa um acampamento por perto que dê para aguentar;
//   9. acompanhar a onda — logo atrás do minion aliado mais à frente (ou na própria torre),
//      de preferência escondido num arbusto ali do lado.
// No mapa de 2 lanes cada bot tem um papel (shared/src/roles.ts): top e a dupla dano + suporte
// ficam na lane do papel; o suporte não tira último golpe com o parceiro por perto e fica atrás
// dele; o da selva, depois do passo 5, faz gank, limpa acampamentos e espera o próximo voltar
// (só sem nada disso ajuda na lane com menos gente).
// Machucado (abaixo de BOT.cautiousHp) ele não briga nem empurra: só farma de longe.
// A dificuldade muda o ritmo (`thinkMs`), a vontade de brigar (`fightMinHp`), o uso das habilidades
// (`skillChance`), a mira (`leadAim`: antecipa quem anda) e a torre (`towerDive`: persegue debaixo
// dela quem morre antes de levar BOT_TOWER_DIVE_SHOTS tiros).
// O mapa ele lê por botMap.ts: distâncias são a pé (contornando rio e paredes), recuar é andar pela
// rota até a base, os caminhos evitam torre inimiga desprotegida e ele lembra por um tempo do
// inimigo que sumiu num arbusto (conta com ele ali e não espera naquele arbusto).
// Recuando sem perigo por perto, volta pelo retorno (B) em vez de andar; machucado, bebe poção.
// Na base ou morto, compra o próximo item da lista do herói que der para pagar (e poções com o que sobrar).
// O bot também assume o herói de quem caiu, saiu ou ficou parado (takeOverHero, chamado por leaver.ts),
// até o jogador voltar (releaseHero).

import {
  BOT,
  BOT_DIFFICULTY,
  ZONE,
  BOT_TOWER_DIVE_SHOTS,
  isBotDifficulty,
  leadTarget,
  skillHitTiming,
  CAMP_MONSTERS,
  CONSUMABLES,
  HERO_RADIUS,
  ITEMS,
  MONSTER,
  NEXUS,
  RUNE,
  SHOP,
  SKILLS,
  towerStats,
  distance,
  findPath,
  spawnPoint,
  hasLineOfSight,
  buyBlockedReason,
  heroBuild,
  nextBuildItem,
  averageCritFactor,
  heroAttacksPerSecond,
  campPower,
  isCampMonsterKind,
  JUNGLE_PICK,
  roleFit,
  roleLane,
  rolesLeftForBots,
  teamRoles,
  canUseShop,
  inShopZone,
  isIncapacitated,
  isBaseExposed,
  isTowerInvulnerable,
  skillBlockedReason,
  skillPower,
  GEMS,
  type HeroType,
  type BotTakeoverReason,
  type ItemId,
  type Role,
  type SkillSlot,
  type Team,
  type Vec2,
} from "@moba/shared";
import type { Hero, Minion, Monster, Tower, Unit } from "@moba/shared/schema";
import { attackDistance, type BotRuntime, type World } from "../world";
import { baseField, dangerCosts, updateEnemyMemory, walkDistance, walkField, type KnownEnemy } from "./botMap";
import { campHome, campOf, isSplitChild } from "./camps";
import { isValidTarget } from "./damage";
import { createHero } from "./heroLifecycle";
import { damageMultiplier, heroDamage, heroStats } from "./heroStats";
import { remainingPoison } from "./poison";
import { buyItem } from "./shop";
import { castSkill } from "./skills";
import { distanceToRoute, laneRoute, pointAtProgress, routeProgress } from "./lanes";
import { buyConsumable, useConsumable } from "./consumables";
import { isRecalling, startRecall } from "./recall";
import { clearCastBuffer } from "./castBuffer";

/** Não pede movimento novo se o destino mudou menos que isso. */
const SAME_DESTINATION = 24;
/** Já chegou: não anda por menos que isso. */
const ARRIVED = 16;
/** Quanto recua de uma vez quando está debaixo da torre inimiga. */
const TOWER_BACKOFF = 200;

/** Cria o herói do bot e passa a controlá-lo. `role`: papel no mapa de 2 lanes (já vai para a lane dele). */
export function addBot(world: World, id: string, name: string, team: Team, heroType: HeroType, role?: Role): Hero {
  const spawn = spawnPoint(world.map, team);
  const hero = createHero(id, name, team, heroType, spawn.x, spawn.y);
  hero.ready = true;
  world.state.players.set(id, hero);
  world.bots.set(id, { nextThinkAt: 0, retreating: false, role, lane: role ? roleLane(role) : undefined });
  return hero;
}

/**
 * Um bot passa a controlar o herói de um jogador (caiu, saiu ou ficou parado). Larga o que o jogador
 * estava mandando (caminho, direção, ataque-movimento, habilidade guardada) e joga no papel da
 * escolha de lane dele no lobby (mapa de 2 lanes).
 */
export function takeOverHero(world: World, hero: Hero, reason: BotTakeoverReason): void {
  if (world.bots.has(hero.id)) return;
  const role = humanRole(world, hero);
  hero.targetId = "";
  world.paths.delete(hero.id);
  world.steer.delete(hero.id);
  world.attackMoves.delete(hero.id);
  clearCastBuffer(world, hero.id);
  world.bots.set(hero.id, { nextThinkAt: 0, retreating: false, role, lane: role ? roleLane(role) : undefined, takeover: reason });
  hero.botControlled = true;
}

/** O jogador voltou: o bot larga o herói onde ele estiver (o que o bot mandava fazer para). */
export function releaseHero(world: World, hero: Hero): void {
  if (!world.bots.get(hero.id)?.takeover) return;
  world.bots.delete(hero.id);
  hero.botControlled = false;
  hero.targetId = "";
  world.paths.delete(hero.id);
}

/**
 * Papel do bot que assume o herói de um jogador (só no mapa de 2 lanes): o que a escolha do lobby
 * dele pega entre os papéis que os outros do time deixaram livres (como em rolesLeftForBots). Se a
 * escolha dele já está ocupada, o papel livre (ou, sem nenhum, o do formato) que mais combina com o herói.
 */
function humanRole(world: World, hero: Hero): Role | undefined {
  const { state } = world;
  const roles = teamRoles(state.teamSize);
  if (roles.length === 0) return undefined;
  const mates = [...state.players.values()].filter((h) => h.team === hero.team && h.id !== hero.id);
  const free = rolesLeftForBots(
    roles,
    mates.filter((h) => !world.bots.has(h.id)),
  );
  for (const h of mates) {
    const taken = world.bots.get(h.id)?.role;
    const i = taken ? free.indexOf(taken) : -1;
    if (i >= 0) free.splice(i, 1);
  }
  const left = rolesLeftForBots(free, [hero]);
  const mine = free.find((r) => !left.includes(r));
  if (mine) return mine;
  const pool = free.length > 0 ? free : roles;
  return [...pool].sort((a, b) => roleFit(hero.heroType as HeroType, a) - roleFit(hero.heroType as HeroType, b))[0];
}

/** Números da dificuldade dos bots desta partida. */
export function botLevel(world: World): (typeof BOT_DIFFICULTY)[keyof typeof BOT_DIFFICULTY] {
  const d = world.state.botDifficulty;
  return BOT_DIFFICULTY[isBotDifficulty(d) ? d : "normal"];
}

export function updateBots(world: World): void {
  const { state } = world;
  if (!world.map.arena && state.time >= world.botLanesAt) {
    world.botLanesAt = state.time + BOT.laneAssignMs;
    assignBotLanes(world);
  }
  for (const [id, rt] of world.bots) {
    const hero = state.players.get(id);
    if (!hero || state.time < rt.nextThinkAt) continue;
    rt.nextThinkAt = state.time + botLevel(world).thinkMs;
    shop(world, hero);
    if (hero.dead || world.dashes.has(id) || isIncapacitated(hero, state.time)) continue;
    think(world, hero, rt);
  }
}

function think(world: World, hero: Hero, rt: BotRuntime): void {
  const { state } = world;
  const team = hero.team as Team;
  const hp = hpRatio(hero);
  const known = updateEnemyMemory(world, hero, (rt.seen ??= new Map()));
  const level = botLevel(world);
  if (level.leadAim) trackEnemyMotion(world, hero, rt);

  if (hp < BOT.potionHp && !canUseShop(world.map, hero)) useConsumable(world, hero, "pocao");

  // 1. Recuar. No mata-mata da arena sai da briga já abaixo do `fightMinHp` e, nos modos da arena,
  // só volta quase curado: a cura de lá vem de ficar fora de combate, em qualquer lugar.
  // Gemas: o portador recua bem antes (morrer derruba as gemas dele).
  const carrying = isGemCarrier(world, hero);
  const fleeAt = state.gameMode === "arena" ? level.fightMinHp : carrying ? BOT.gemCarrierFleeHp : BOT.fleeHp;
  if (hp < fleeAt) rt.retreating = true;
  else if (hp >= (world.map.arena ? BOT.arenaResumeHp : BOT.resumeHp)) rt.retreating = false;
  if (rt.retreating) {
    if (recallWhenSafe(world, hero, rt, known)) return;
    moveTo(world, hero, rt, juke(world, hero, rt, known) ?? spawnPoint(world.map, team), known);
    escape(world, hero);
    return;
  }
  rt.juke = undefined;
  rt.jukeDone = false;
  const closing = closeOutTarget(world, hero, known);
  if (!closing) rt.closeOutWaitUntil = undefined;
  // Difícil: quem morre antes de a torre dar BOT_TOWER_DIVE_SHOTS tiros é perseguido debaixo dela.
  const dive = level.towerDive ? diveTarget(world, hero) : undefined;
  if (isUnsafe(world, hero, hero, closing) && !dive) {
    moveTo(world, hero, rt, backOff(world, hero, TOWER_BACKOFF));
    return;
  }
  const cautious = hp < BOT.cautiousHp;
  // Fechando a partida, os minions que nascem na base inimiga não o fazem desistir.
  if (!closing && minionsOnMe(world, hero) >= (cautious ? 1 : BOT.minionAggroLimit)) {
    moveTo(world, hero, rt, backOff(world, hero, TOWER_BACKOFF));
    return;
  }
  const enemy =
    dive ??
    gemTarget(world, hero) ??
    nearest(
      hero,
      state.players.values(),
      (h) => isValidTarget(state, hero, h) && distance(hero, h) <= BOT.fightRadius && nearZone(world, h),
    );
  const finishing = !!enemy && hpRatio(enemy) < Math.min(hp, BOT.finishHp);
  // Gemas: o portador não puxa briga; só revida quem chegou no alcance dele (ou acaba com quem está quase morto).
  if (carrying && enemy && !finishing && attackDistance(state, hero, enemy) > heroStats(hero).range) {
    moveTo(world, hero, rt, gemSafeSpot(world, hero, known), known);
    if (distance(hero, enemy) < threatRange(enemy)) escape(world, hero);
    return;
  }
  if (cautious && enemy && !finishing && distance(hero, enemy) < threatRange(enemy)) {
    moveTo(world, hero, rt, backOff(world, hero, TOWER_BACKOFF), known);
    return;
  }

  healAllies(world, hero);
  supportAllies(world, hero);

  // 2. Lutar.
  const diving = !!dive && enemy === dive;
  if (enemy && (hp >= level.fightMinHp || finishing || diving) && (diving || !isUnsafe(world, hero, enemy, closing))) {
    // Deslocamentos substituem a ordem atual; o ataque volta no próximo pensamento.
    if (trySkillsOnHero(world, hero, enemy) && world.dashes.has(hero.id)) return;
    attack(world, hero, rt, enemy);
    return;
  }

  // 2b. Fechar a partida: o nexus inimigo antes de farmar.
  if (closing) {
    closeOut(world, hero, rt, closing);
    return;
  }

  // 3. Runa.
  const rune = runeToTake(world, hero, known);
  if (rune) {
    moveTo(world, hero, rt, rune);
    return;
  }

  // 4. Ciclope.
  const monster = epicTarget(world, hero, rt, known, cautious);
  if (monster) {
    rt.epicUntil = state.time + MONSTER.forgetSeconds * 1000;
    const swap = epicSwapSpot(world, hero, monster);
    if (swap) moveTo(world, hero, rt, swap);
    else attack(world, hero, rt, monster);
    return;
  }

  // 5. Acampamento: termina o que começou.
  const campMonster = campFight(world, hero);
  if (campMonster) {
    attack(world, hero, rt, campMonster);
    return;
  }

  // 5b. Selva: gank, acampamentos e espera do próximo que volta.
  if (rt.role === "jungle" && jungle(world, hero, rt, known)) return;

  // 6. Farmar: o minion que morre no próximo golpe; senão o mais fraco.
  const minions = [...state.minions.values()].filter(
    (m) =>
      isValidTarget(state, hero, m) &&
      distance(hero, m) <= BOT.farmRadius &&
      !isUnsafe(world, hero, m) &&
      !(cautious && enemy && distance(m, enemy) < threatRange(enemy)),
  );
  // Suporte com o parceiro por perto: deixa o farm para ele e fica logo atrás.
  const partner = rt.role === "support" ? lanePartner(world, hero) : undefined;
  if (partner && minions.length > 0) {
    moveTo(world, hero, rt, baseField(world, team).stepToward(partner, BOT.supportBehind));
    return;
  }
  if (minions.length > 0) {
    if (!tryFireballFarm(world, hero, minions)) tryChainFarm(world, hero, minions);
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
  const camp = cautious ? undefined : campToClear(world, hero, known);
  if (camp) {
    attack(world, hero, rt, camp);
    return;
  }

  // 9. Arena: sem lane para acompanhar, caça o inimigo.
  if (world.map.arena) {
    arenaRoam(world, hero, rt, known);
    return;
  }

  // 10. Acompanhar a onda, escondido num arbusto se houver um ali do lado.
  const spot = waitingSpot(world, team, rt.lane ?? world.map.lanes[0]!.id);
  moveTo(world, hero, rt, bushNear(world, hero, spot, known) ?? spot);
}

/**
 * Fechando a partida: o nexus inimigo, quantos minions aliados precisam estar apanhando dele e o
 * herói inimigo à vista defendendo a base (o mais fraco), que cai antes do nexus.
 */
interface CloseOut {
  nexus: Tower;
  tankers: number;
  defender?: Hero;
}

/**
 * Hora de fechar a partida? O nexus inimigo está vulnerável, o bot tem vida (BOT.closeOutMinHp) e o
 * time tem vantagem (mais aliados vivos que inimigos vivos ou renascendo em até
 * BOT.closeOutRespawnSeconds). Sem minion aliado na frente só entra sem inimigo vivo nenhum ou se o
 * grupo ganha a corrida (canTakeNexus): as ondas quase nunca chegam ao nexus no fim de jogo, e
 * esperar por elas trava a partida. Com herói inimigo defendendo a base (a até
 * BOT.closeOutBaseRadius do nexus), só vai se ganhar a corrida, e no defensor primeiro.
 */
function closeOutTarget(world: World, hero: Hero, known: readonly KnownEnemy[]): CloseOut | undefined {
  const { state } = world;
  if (hpRatio(hero) < BOT.closeOutMinHp) return undefined;
  let nexus: Tower | undefined;
  for (const t of state.towers.values()) {
    if (t.tier === "nexus" && t.team !== hero.team && !t.dead && !isTowerInvulnerable(state.towers.values(), t)) nexus = t;
  }
  if (!nexus) return undefined;
  let allies = 0;
  let enemiesAlive = 0;
  let enemiesSoon = 0;
  for (const h of state.players.values()) {
    if (h.team === hero.team) {
      if (!h.dead) allies++;
    } else if (!h.dead) {
      enemiesAlive++;
      enemiesSoon++;
    } else if (h.respawnAt - state.time < BOT.closeOutRespawnSeconds * 1000) enemiesSoon++;
  }
  if (allies <= enemiesSoon) return undefined;
  const group = [...state.players.values()].filter(
    (h) => !h.dead && h.team === hero.team && (h === hero || distance(h, hero) <= BOT.closeOutGroupRadius),
  );
  const race = enemiesAlive === 0 || canTakeNexus(world, nexus, group);
  const defenders = known.filter((e) => distance(e, nexus) <= BOT.closeOutBaseRadius);
  if (defenders.length > 0 && !race) return undefined;
  const defender = defenders
    .filter((e) => e.visible && isValidTarget(state, hero, e.hero))
    .map((e) => e.hero)
    .sort((a, b) => hpRatio(a) - hpRatio(b))[0];
  return { nexus, tankers: race ? 0 : BOT.closeOutTankers, defender };
}

/**
 * A corrida do nexus: o tempo para derrubá-lo com o dano desses heróis (com a Bênção nas
 * estruturas) vezes o dano dele (metade, com a base exposta) precisa caber na vida deles acima de
 * BOT.fleeHp, com folga (BOT.closeOutWinMargin).
 */
export function canTakeNexus(world: World, nexus: Tower, heroes: readonly Hero[]): boolean {
  const { state } = world;
  let dps = 0;
  let pool = 0;
  for (const h of heroes) {
    dps += heroDamage(h) * damageMultiplier(h, state.time, true) * averageCritFactor(h) * heroAttacksPerSecond(h);
    pool += Math.max(0, h.hp - h.maxHp * BOT.fleeHp);
  }
  if (dps <= 0) return false;
  const exposed = isBaseExposed(state.towers.values(), nexus.team);
  const incoming = NEXUS.damage * NEXUS.attacksPerSecond * (exposed ? NEXUS.exposedDamageMultiplier : 1);
  return incoming * (nexus.hp / dps) < pool * BOT.closeOutWinMargin;
}

/**
 * Vai no nexus (ou no defensor dele): entra no alcance quando os minions aliados na frente bastam e
 * o aliado vivo mais perto já está junto (ou cansou de esperar, BOT.closeOutWaitMs). Até lá, espera
 * logo fora do alcance. Quem já está batendo não para para esperar.
 */
function closeOut(world: World, hero: Hero, rt: BotRuntime, c: CloseOut): void {
  const { state } = world;
  const { nexus } = c;
  const target: Unit = c.defender ?? nexus;
  const covered = alliesTanking(world, hero.team as Team, nexus) >= c.tankers;
  if (covered && hero.targetId === target.id) return;
  const ally = nearest(hero, state.players.values(), (h) => !h.dead && h.team === hero.team && h.id !== hero.id);
  let together = !ally || distance(ally, hero) <= BOT.closeOutGroupRadius;
  if (!together) {
    rt.closeOutWaitUntil ??= state.time + BOT.closeOutWaitMs;
    together = state.time >= rt.closeOutWaitUntil;
  }
  if (covered && together) {
    attack(world, hero, rt, target);
    return;
  }
  // Espera logo fora do alcance do nexus, no caminho até ele.
  const field = walkField(world, nexus);
  const stage = NEXUS.range + BOT.towerDangerMargin + BOT.closeOutStageMargin;
  const extra = field.at(hero) - stage;
  moveTo(world, hero, rt, extra > ARRIVED ? field.stepToward(hero, extra) : hero);
}

/** Fora do modo zona, sempre; na zona, se `p` está a até ZONE.radius + BOT.zoneChaseMargin do centro. */
function nearZone(world: World, p: Vec2): boolean {
  const zone = world.state.gameMode === "zona" ? world.map.zones[0] : undefined;
  return !zone || distance(p, zone) <= ZONE.radius + BOT.zoneChaseMargin;
}

/** Número estável a partir do id (espalha os bots pela zona sem sorteio). */
function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** Modo gemas: o bot está levando gemas que valem ser protegidas (ver BOT.gemCarrierMin)? */
function isGemCarrier(world: World, hero: Hero): boolean {
  const { state } = world;
  if (state.gameMode !== "gemas" || hero.gems <= 0) return false;
  return hero.gems >= BOT.gemCarrierMin || state.gemCountdownTeam === hero.team;
}

/**
 * Modo gemas: o herói inimigo que vale caçar, a até BOT.gemHuntRadius: o que leva mais gemas, se
 * levar pelo menos BOT.gemCarrierMin (ou alguma, com a contagem do time dele correndo). Empate: o
 * mais perto.
 */
function gemTarget(world: World, hero: Hero): Hero | undefined {
  const { state } = world;
  if (state.gameMode !== "gemas") return undefined;
  const enemyCounting = !!state.gemCountdownTeam && state.gemCountdownTeam !== hero.team;
  let best: Hero | undefined;
  for (const h of state.players.values()) {
    if (!isValidTarget(state, hero, h) || distance(hero, h) > BOT.gemHuntRadius) continue;
    if (h.gems < (enemyCounting ? 1 : BOT.gemCarrierMin)) continue;
    if (!best || h.gems > best.gems || (h.gems === best.gems && distance(hero, h) < distance(hero, best))) best = h;
  }
  return best;
}

/** Modo gemas: onde o portador espera, a BOT.gemSafeFraction do caminho da mina até a base (num arbusto, se houver). */
function gemSafeSpot(world: World, hero: Hero, known: readonly KnownEnemy[]): Vec2 {
  const mine = world.map.gemMine ?? { x: world.map.widthPx / 2, y: world.map.heightPx / 2 };
  const home = spawnPoint(world.map, hero.team as Team);
  const f = BOT.gemSafeFraction;
  const spot = { x: mine.x + (home.x - mine.x) * f, y: mine.y + (home.y - mine.y) * f };
  return bushNear(world, hero, spot, known) ?? spot;
}

/**
 * Modo gemas, sem briga agora. O portador espera atrás do time (pega só as gemas bem perto). Os
 * outros, nesta ordem: caçam o portador inimigo conhecido (com a contagem dele correndo, ou com
 * BOT.gemCarrierMin gemas), pegam a gema do chão de que nenhum aliado está mais perto e, sem nada
 * disso, esperam em volta da mina.
 */
function gemRoam(world: World, hero: Hero, rt: BotRuntime, known: readonly KnownEnemy[]): void {
  const { state } = world;
  const gems = [...state.gems.values()];
  if (isGemCarrier(world, hero)) {
    const close = gems
      .filter((g) => distance(hero, g) <= BOT.gemCarrierPickRadius && !known.some((e) => distance(e, g) < distance(hero, g)))
      .sort((a, b) => distance(hero, a) - distance(hero, b))[0];
    moveTo(world, hero, rt, close ?? gemSafeSpot(world, hero, known), known);
    return;
  }
  const enemyCounting = !!state.gemCountdownTeam && state.gemCountdownTeam !== hero.team;
  const prey = known
    .filter((e) => e.hero.gems >= (enemyCounting ? 1 : BOT.gemCarrierMin))
    .sort((a, b) => b.hero.gems - a.hero.gems || distance(hero, a) - distance(hero, b))[0];
  if (prey) {
    moveTo(world, hero, rt, prey);
    return;
  }
  const allies = [...state.players.values()].filter((h) => h.team === hero.team && h.id !== hero.id && !h.dead && !isGemCarrier(world, h));
  const gem = gems
    .filter((g) => !allies.some((a) => distance(a, g) < distance(hero, g)))
    .sort((a, b) => distance(hero, a) - distance(hero, b))[0];
  if (gem) {
    moveTo(world, hero, rt, gem, known);
    return;
  }
  const mine = world.map.gemMine ?? { x: world.map.widthPx / 2, y: world.map.heightPx / 2 };
  const angle = (hashId(hero.id) % 360) * (Math.PI / 180);
  moveTo(world, hero, rt, { x: mine.x + Math.cos(angle) * GEMS.spawnScatter, y: mine.y + Math.sin(angle) * GEMS.spawnScatter });
}

/**
 * Arena e zona, sem briga agora (o recuo para se curar fora de combate fica no passo 1). Na zona,
 * fica dentro do círculo. No mata-mata vai atrás do inimigo conhecido mais perto ou, sem nenhum,
 * espera no meio do mapa, num arbusto se houver um ali.
 */
function arenaRoam(world: World, hero: Hero, rt: BotRuntime, known: readonly KnownEnemy[]): void {
  // Zona: fica dentro do círculo, cada bot num ponto dele (perto do centro, para não sair empurrado).
  // Só sai machucado de verdade (o recuo normal, BOT.fleeHp): estar lá já disputa a zona.
  if (world.state.gameMode === "gemas") {
    gemRoam(world, hero, rt, known);
    return;
  }
  const zone = world.state.gameMode === "zona" ? world.map.zones[0] : undefined;
  if (zone) {
    const angle = (hashId(hero.id) % 360) * (Math.PI / 180);
    moveTo(world, hero, rt, { x: zone.x + Math.cos(angle) * ZONE.radius * 0.4, y: zone.y + Math.sin(angle) * ZONE.radius * 0.4 });
    return;
  }
  const prey = [...known].sort((a, b) => distance(hero, a) - distance(hero, b))[0];
  if (prey) {
    moveTo(world, hero, rt, prey);
    return;
  }
  const center = { x: world.map.widthPx / 2, y: world.map.heightPx / 2 };
  moveTo(world, hero, rt, bushNear(world, hero, center, known) ?? center);
}

/**
 * Recuando e sem perigo por perto: volta pelo retorno em vez de andar (ou segue canalizando o que já
 * começou). Com perigo devolve false e o recuo a pé, que dá uma ordem de andar, cancela o retorno.
 */
function recallWhenSafe(world: World, hero: Hero, rt: BotRuntime, known: readonly KnownEnemy[]): boolean {
  const { state } = world;
  const danger =
    known.some((e) => distance(hero, e) <= BOT.recallSafeRadius) ||
    minionsOnMe(world, hero) > 0 ||
    isUnsafe(world, hero, hero) ||
    state.time < hero.poisonUntil;
  if (danger) return false;
  if (isRecalling(hero)) return true;
  if (baseField(world, hero.team as Team).at(hero) < BOT.recallMinWalkPx) return false;
  rt.moveTo = undefined;
  return startRecall(world, hero);
}

/**
 * Runa a até BOT.runeRadius a pé, segura e sem herói inimigo (conhecido) que chegue antes nela.
 * O bot vai para o centro do círculo e fica lá até o time capturar. Se um aliado já está capturando
 * sozinho, deixa para ele (não tira o time todo da lane).
 */
function runeToTake(world: World, hero: Hero, known: readonly KnownEnemy[]): Vec2 | undefined {
  const { state } = world;
  for (const rune of state.runes.values()) {
    if (!rune.kind) continue;
    const field = walkField(world, rune);
    const d = field.at(hero);
    if (d > BOT.runeRadius || isUnsafe(world, hero, rune)) continue;
    if (known.some((e) => field.at(e) < d)) continue;
    const allyCapturing =
      rune.capTeam === hero.team &&
      rune.capRate > 0 &&
      distance(hero, rune) > RUNE.captureRadius &&
      [...state.players.values()].some((h) => h.id !== hero.id && h.team === hero.team && !h.dead && distance(h, rune) <= RUNE.captureRadius);
    if (allyCapturing) continue;
    return { x: rune.x, y: rune.y };
  }
  return undefined;
}

/**
 * Ciclope a enfrentar agora: um aliado já está brigando com ele, ou o bot e um aliado por perto
 * têm nível e vida para começar. Nunca sozinho, nem com herói inimigo à vista perto do covil.
 * Quem já está na briga só larga se a conta disser que o time não aguenta até o fim (ou se
 * aparecer inimigo, ou na hora de recuar): largar no meio deixa o Ciclope se curar e joga fora
 * tudo o que já bateu.
 */
function epicTarget(
  world: World,
  hero: Hero,
  rt: BotRuntime,
  enemies: readonly KnownEnemy[],
  cautious: boolean,
): Monster | undefined {
  const { state } = world;
  const allies = [...state.players.values()].filter((h) => !h.dead && h.team === hero.team && h.id !== hero.id);
  for (const monster of state.monsters.values()) {
    if (isCampMonsterKind(monster.kind)) continue;
    if (monster.dead || walkDistance(world, hero, monster) > BOT.epicJoinRadius) continue;
    if (enemies.some((e) => distance(e, monster) <= BOT.epicEnemyRadius)) continue;
    const fighters = epicFighters(monster, allies);
    // Na briga: batendo, apanhando ou saiu do alcance há pouco para o Ciclope trocar de alvo.
    const inFight = hero.targetId === monster.id || monster.targetId === hero.id || state.time < (rt.epicUntil ?? 0);
    if (inFight) {
      if (canFinishEpic(monster, [hero, ...fighters])) return monster;
      continue;
    }
    if (cautious || hpRatio(hero) < BOT.epicMinHp) continue;
    if (fighters.length > 0) {
      if (canFinishEpic(monster, [hero, ...fighters])) return monster;
      continue;
    }
    if (hero.level < BOT.epicMinLevel) continue;
    const partners = allies.filter(
      (a) => a.level >= BOT.epicMinLevel && hpRatio(a) >= BOT.epicMinHp && distance(a, hero) <= BOT.epicAllyRadius,
    );
    if (partners.length > 0 && canFinishEpic(monster, [hero, ...partners])) return monster;
  }
  return undefined;
}

/** Aliados brigando com o Ciclope agora (batendo ou apanhando), perto do covil. */
function epicFighters(monster: Monster, allies: readonly Hero[]): Hero[] {
  return allies.filter(
    (a) => (a.targetId === monster.id || monster.targetId === a.id) && distance(a, monster) <= MONSTER.leashRadius + 100,
  );
}

/**
 * Revezamento: o Ciclope mantém o alvo enquanto ele estiver ao alcance. Se ele está no bot, o bot
 * está abaixo de BOT.epicSwapHp e um aliado na briga tem bem mais vida, o bot sai do alcance (para
 * o lado de onde veio) e o Ciclope passa para o aliado; no próximo pensamento ele volta a bater.
 */
function epicSwapSpot(world: World, hero: Hero, monster: Monster): Vec2 | undefined {
  if (monster.targetId !== hero.id || hpRatio(hero) >= BOT.epicSwapHp) return undefined;
  const allies = [...world.state.players.values()].filter((h) => !h.dead && h.team === hero.team && h.id !== hero.id);
  const relief = epicFighters(monster, allies).some(
    (a) => hpRatio(a) >= hpRatio(hero) + BOT.epicSwapMargin && attackDistance(world.state, a, monster) <= MONSTER.range,
  );
  if (!relief) return undefined;
  const side = hero.x < monster.x ? -1 : 1;
  return { x: monster.x + side * (MONSTER.radius + MONSTER.range + HERO_RADIUS * 3), y: monster.y };
}

/**
 * A conta do Ciclope: o tempo para matá-lo com o dano desses heróis vezes o dano dele (ataque e
 * golpe no chão) precisa caber na vida que eles têm acima de BOT.fleeHp (com folga, `epicWinMargin`).
 * As poções que carregam entram na conta.
 */
export function canFinishEpic(monster: Monster, heroes: readonly Hero[]): boolean {
  let dps = 0;
  let pool = 0;
  for (const h of heroes) {
    dps += heroDamage(h) * averageCritFactor(h) * heroAttacksPerSecond(h);
    pool += Math.max(0, h.hp - h.maxHp * BOT.fleeHp) + h.potions * CONSUMABLES.pocao.healPerSecond * CONSUMABLES.pocao.seconds;
  }
  if (dps <= 0) return false;
  const incoming = MONSTER.damage * MONSTER.attacksPerSecond + MONSTER.slamDamage / MONSTER.slamEverySeconds;
  return incoming * (monster.hp / dps) < pool * BOT.epicWinMargin;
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

/**
 * Acampamento a limpar agora: perto (a pé), seguro e que dá para aguentar. Devolve o monstro mais
 * fraco dele. O bot da selva (`jungler`) procura mais longe e prefere os do próprio lado.
 */
function campToClear(world: World, hero: Hero, enemies: readonly KnownEnemy[], jungler = false): Monster | undefined {
  const { state } = world;
  if (hpRatio(hero) < BOT.campMinHp) return undefined;
  const camps = new Map<string, Monster[]>();
  for (const m of state.monsters.values()) {
    if (m.dead || !isCampMonsterKind(m.kind)) continue;
    const id = campOf(m);
    camps.set(id, [...(camps.get(id) ?? []), m]);
  }
  let best: Monster | undefined;
  let bestDist: number = jungler ? BOT.jungleCampRadius : BOT.campRadius;
  const allyJungler = !jungler && hasJungler(world, hero.team, hero.id);
  for (const monsters of camps.values()) {
    const home = campHome(monsters[0]!);
    // Com um aliado na selva (humano ou bot), os acampamentos do nosso lado são dele.
    const ownSide = isOwnSide(world, hero.team, home);
    if (allyJungler && ownSide) continue;
    const d = walkDistance(world, hero, home) + (jungler && !ownSide ? BOT.jungleInvadePenalty : 0);
    if (d > bestDist || isUnsafe(world, hero, home)) continue;
    if (enemies.some((e) => distance(e, home) <= BOT.campEnemyRadius)) continue;
    if (!canClearCamp(world, hero, monsters)) continue;
    bestDist = d;
    best = [...monsters].sort((a, b) => a.hp - b.hp)[0];
  }
  return best;
}

/** Outro herói do time joga na selva: humano que a escolheu no lobby ou bot com o papel. */
function hasJungler(world: World, team: string, exceptId: string): boolean {
  for (const h of world.state.players.values()) {
    if (h.team !== team || h.id === exceptId) continue;
    const rt = world.bots.get(h.id);
    if (rt ? rt.role === "jungle" : h.lanePick === JUNGLE_PICK) return true;
  }
  return false;
}

/**
 * Bot da selva, depois de lutar, runa, Ciclope e do acampamento em que já está: gank num aliado
 * brigando perto, acampamento para limpar ou, sem nenhum vivo, espera no que volta primeiro.
 * Machucado (abaixo de BOT.campMinHp), volta para a base. False = nada disso: ajuda na lane.
 */
function jungle(world: World, hero: Hero, rt: BotRuntime, known: readonly KnownEnemy[]): boolean {
  const team = hero.team as Team;
  if (hpRatio(hero) < BOT.campMinHp) {
    if (recallWhenSafe(world, hero, rt, known)) return true;
    if (baseField(world, team).at(hero) < BOT.recallMinWalkPx) {
      moveTo(world, hero, rt, spawnPoint(world.map, team), known);
      return true;
    }
    return false;
  }
  const gank = gankTarget(world, hero, known);
  if (gank) {
    moveTo(world, hero, rt, gank);
    return true;
  }
  const camp = campToClear(world, hero, known, true);
  if (camp) {
    attack(world, hero, rt, camp);
    return true;
  }
  const next = nextCampHome(world, hero, known);
  if (next) {
    moveTo(world, hero, rt, next);
    return true;
  }
  return false;
}

/**
 * Herói inimigo à vista (a até BOT.gankRadius a pé, fora da torre dele) brigando com um aliado:
 * vai para cima se o bot e os aliados ali forem pelo menos tantos quanto os inimigos. O mais fraco.
 */
function gankTarget(world: World, hero: Hero, known: readonly KnownEnemy[]): Hero | undefined {
  if (hpRatio(hero) < BOT.gankMinHp) return undefined;
  const { state } = world;
  const allies = [...state.players.values()].filter((h) => !h.dead && h.team === hero.team && h.id !== hero.id);
  let best: Hero | undefined;
  for (const { hero: enemy, visible } of known) {
    if (!visible || !isValidTarget(state, hero, enemy) || isUnsafe(world, hero, enemy)) continue;
    const near = allies.filter((a) => distance(a, enemy) <= BOT.gankAllyRadius).length;
    if (near === 0) continue;
    const enemies = known.filter((e) => e.visible && distance(e, enemy) <= BOT.gankAllyRadius).length;
    if (near + 1 < enemies) continue;
    if (walkDistance(world, hero, enemy) > BOT.gankRadius) continue;
    if (!best || hpRatio(enemy) < hpRatio(best)) best = enemy;
  }
  return best;
}

/**
 * Sem acampamento vivo para limpar: a casa do que volta primeiro, se faltar até
 * BOT.jungleWaitSeconds (os do lado inimigo contam como mais longe), longe da torre e de inimigos.
 */
function nextCampHome(world: World, hero: Hero, known: readonly KnownEnemy[]): Vec2 | undefined {
  const { state } = world;
  const camps = new Map<string, { at: number; home: Vec2 }>();
  for (const m of state.monsters.values()) {
    if (!isCampMonsterKind(m.kind) || isSplitChild(m)) continue;
    const id = campOf(m);
    // Vivo (ou esperando o resto morrer): o acampamento não está esperando para voltar.
    const at = !m.dead || m.respawnAt <= 0 ? Infinity : m.respawnAt;
    const cur = camps.get(id);
    camps.set(id, { at: Math.max(cur?.at ?? 0, at), home: cur?.home ?? campHome(m) });
  }
  let best: Vec2 | undefined;
  let bestScore = Infinity;
  for (const { at, home } of camps.values()) {
    if (at - state.time > BOT.jungleWaitSeconds * 1000) continue;
    if (isUnsafe(world, hero, home) || known.some((e) => distance(e, home) <= BOT.campEnemyRadius)) continue;
    const score = walkDistance(world, hero, home) + (isOwnSide(world, hero.team, home) ? 0 : BOT.jungleInvadePenalty);
    if (score < bestScore) {
      bestScore = score;
      best = home;
    }
  }
  return best;
}

/** Suporte: o aliado vivo mais perto (a até BOT.supportStickRadius) que não é suporte nem da selva. */
function lanePartner(world: World, hero: Hero): Hero | undefined {
  return nearest(hero, world.state.players.values(), (h) => {
    if (h.dead || h.team !== hero.team || h.id === hero.id || distance(h, hero) > BOT.supportStickRadius) return false;
    const role = world.bots.get(h.id)?.role;
    return role !== "support" && role !== "jungle";
  });
}

/**
 * Monge: Palma curativa no aliado machucado ao alcance (abaixo de BOT.healAllyBelowHp) e Bênção
 * quando um aliado por perto está brigando abaixo de BOT.shieldBelowHp. Não muda a ordem atual.
 */
function healAllies(world: World, hero: Hero): void {
  if (hero.heroType !== "monge") return;
  const { state } = world;
  const allies = [...state.players.values()].filter((h) => !h.dead && h.team === hero.team && h.id !== hero.id);
  const hurt = allies
    .filter((a) => hpRatio(a) < BOT.healAllyBelowHp && distance(hero, a) <= SKILLS.palmaCastRange)
    .sort((a, b) => hpRatio(a) - hpRatio(b))[0];
  if (hurt && ready(world, hero, "Q") && castSkill(world, hero, "Q", { x: hurt.x, y: hurt.y })) return;
  const fighting = allies.some(
    (a) =>
      hpRatio(a) < BOT.shieldBelowHp &&
      distance(hero, a) <= SKILLS.bencaoRadius &&
      [...state.players.values()].some((e) => isValidTarget(state, hero, e) && distance(a, e) <= BOT.fightRadius),
  );
  if (fighting && ready(world, hero, "W")) castSkill(world, hero, "W", hero);
}

/** O ponto fica na metade do mapa do time (o mapa é espelhado esquerda/direita). */
function isOwnSide(world: World, team: string, p: Vec2): boolean {
  const middle = world.map.widthPx / 2;
  return team === "blue" ? p.x < middle : p.x > middle;
}

/**
 * A conta do acampamento: o tempo para matar tudo (com o dano dele e dos aliados perto) vezes o
 * dano dos monstros (que vão morrendo, daí o 0,6) precisa deixar o bot acima de BOT.resumeHp.
 */
export function canClearCamp(world: World, hero: Hero, monsters: Monster[]): boolean {
  let dps = 0;
  for (const h of world.state.players.values()) {
    if (h.dead || h.team !== hero.team || distance(h, hero) > BOT.campAllyRadius) continue;
    dps += heroDamage(h) * averageCritFactor(h) * heroAttacksPerSecond(h);
  }
  if (dps <= 0) return false;
  let hp = 0;
  let incoming = 0;
  for (const m of monsters) {
    const s = CAMP_MONSTERS[m.kind as keyof typeof CAMP_MONSTERS];
    const power = campPower(m.level);
    hp += m.hp;
    let dps = s.damage * power * s.attacksPerSecond;
    // Quem se divide ainda vai soltar os filhos: a vida deles conta, e o dano é o maior dos dois.
    if (s.splitInto) {
      const c = CAMP_MONSTERS[s.splitInto.kind];
      hp += c.hp * power * s.splitInto.count;
      dps = Math.max(dps, c.damage * power * c.attacksPerSecond * s.splitInto.count);
    }
    incoming += dps;
  }
  const expected = incoming * (hp / dps) * 0.6;
  return expected < hero.hp - hero.maxHp * BOT.resumeHp;
}

/**
 * Ponto dentro do arbusto mais perto de `spot` (a até BOT.bushWaitRadius), fora do alcance de torre
 * inimiga e longe de onde um herói inimigo sumiu (ele pode estar lá dentro).
 */
function bushNear(world: World, hero: Hero, spot: Vec2, known: readonly KnownEnemy[]): Vec2 | undefined {
  let best: Vec2 | undefined;
  let bestDist: number = BOT.bushWaitRadius;
  for (const c of world.bushes.tileCenters()) {
    const d = distance(c, spot);
    if (d > bestDist || isUnsafe(world, hero, c)) continue;
    if (known.some((e) => !e.visible && distance(e, c) <= BOT.lurkRadius)) continue;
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

/** Uns passos (até `amount` px) pela rota até a base, sem bater em parede nem cair no rio. */
function backOff(world: World, hero: Hero, amount: number): Vec2 {
  return baseField(world, hero.team as Team).stepToward(hero, amount);
}

/**
 * Para onde mirar um salto de fuga de até `maxPx`: o ponto mais longe do caminho atual (que já
 * desvia dos inimigos) que dá para alcançar em linha reta; sem caminho, pela rota até a base.
 */
function escapeAim(world: World, hero: Hero, maxPx: number): Vec2 {
  const path = world.paths.get(hero.id);
  const first = path?.[0];
  if (!path || !first) return backOff(world, hero, maxPx);
  let best: Vec2 | undefined;
  let walked = 0;
  let prev: Vec2 = hero;
  for (const p of path) {
    walked += distance(prev, p);
    if (walked > maxPx) break;
    if (hasLineOfSight(world.grid, hero, p)) best = p;
    prev = p;
  }
  if (best && distance(hero, best) >= maxPx / 2) return best;
  // O primeiro ponto do caminho está à vista (o caminho é suavizado): segue reto na direção dele.
  const d = distance(hero, first);
  if (d <= 0) return backOff(world, hero, maxPx);
  return { x: hero.x + ((first.x - hero.x) / d) * maxPx, y: hero.y + ((first.y - hero.y) / d) * maxPx };
}

/**
 * Fugindo com um herói inimigo atrás: um arbusto ali perto, no caminho da base, onde o bot chegue
 * bem antes dele. Lá dentro some (o perseguidor perde o alvo) e espera escondido enquanto o
 * inimigo estiver por perto, por até BOT.jukeHoldMs; depois (ou se for descoberto) segue para a base.
 */
function juke(world: World, hero: Hero, rt: BotRuntime, known: readonly KnownEnemy[]): Vec2 | undefined {
  if (rt.jukeDone) return undefined;
  const now = world.state.time;
  const chasers = known.filter((e) => e.visible && distance(e, hero) <= BOT.jukeChaseRadius);
  const current = rt.juke;
  if (current && world.bushes.regionAt(hero.x, hero.y) === current.region) {
    current.holdUntil ??= now + BOT.jukeHoldMs;
    // Recém-revelado por ter atacado ainda conta: some assim que o revelado acabar.
    const concealed = hero.hidden || (world.revealedUntil.get(hero.id) ?? 0) > now;
    if (concealed && chasers.length > 0 && now < current.holdUntil) return current.spot;
    rt.jukeDone = true;
    return undefined;
  }
  if (chasers.length === 0) {
    rt.juke = undefined;
    return undefined;
  }
  if (current) {
    // Já escolheu: segue para ele enquanto ainda chega bem antes dos inimigos. Escolher de novo a cada
    // tick faz trocar por um arbusto mais à frente (ex.: do outro lado da ponte) e não entrar em nenhum.
    const d = distance(hero, current.spot);
    if (!known.some((e) => distance(e, current.spot) - d < BOT.jukeLead)) return current.spot;
  }
  const field = baseField(world, hero.team as Team);
  const fromHere = field.at(hero);
  let best: { x: number; y: number; region: number } | undefined;
  let bestToBase = Infinity;
  for (const c of world.bushes.tileCenters()) {
    const d = distance(hero, c);
    if (d > BOT.jukeRadius) continue;
    const toBase = field.at(c);
    if (toBase > fromHere + BOT.jukeDetour || toBase >= bestToBase) continue;
    // Chega bem antes de qualquer inimigo (e não entra onde um deles sumiu).
    if (known.some((e) => distance(e, c) - d < BOT.jukeLead)) continue;
    if (isUnsafe(world, hero, c) || !hasLineOfSight(world.grid, hero, c)) continue;
    best = c;
    bestToBase = toBase;
  }
  rt.juke = best ? { region: best.region, spot: { x: best.x, y: best.y } } : undefined;
  return rt.juke?.spot;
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
 * aliados apanhando no lugar dele, ou a torre já está mirando nele? Fechando a partida (`closing`),
 * o nexus só precisa de `closing.tankers` minions na frente e pode mirar nele.
 */
function isUnsafe(world: World, hero: Hero, at: Vec2, closing?: CloseOut): boolean {
  const team = hero.team as Team;
  for (const tower of world.state.towers.values()) {
    if (tower.dead || tower.team === team) continue;
    const danger = towerStats(tower.tier).range + BOT.towerDangerMargin;
    if (tower === closing?.nexus) {
      if (distance(at, tower) <= danger && alliesTanking(world, team, tower) < closing.tankers) return true;
      continue;
    }
    if (tower.targetId === hero.id && distance(hero, tower) <= danger) return true;
    if (distance(at, tower) <= danger && alliesTanking(world, team, tower) < BOT.minTankers) {
      return true;
    }
  }
  return false;
}

/**
 * Na lane do bot, atrás do minion aliado mais à frente; sem minions ali, um pouco à frente da torre
 * aliada mais avançada daquela lane (ou do nexus). "À frente" é o quanto já andou pela rota da lane.
 */
function waitingSpot(world: World, team: Team, lane: string): Vec2 {
  const route = laneRoute(world.map, lane, team);
  let front = -Infinity;
  world.state.minions.forEach((m) => {
    if (m.dead || m.team !== team || m.lane !== lane) return;
    front = Math.max(front, routeProgress(route, m));
  });
  if (front > -Infinity) return pointAtProgress(route, front - BOT.followBehind);

  let tower = -Infinity;
  world.state.towers.forEach((t) => {
    if (t.dead || t.team !== team || (t.lane !== lane && t.tier !== "nexus")) return;
    tower = Math.max(tower, routeProgress(route, t));
  });
  if (tower > -Infinity) return pointAtProgress(route, tower + 60);
  return spawnPoint(world.map, team);
}

/**
 * Divide os bots de cada time entre as lanes (no mapa de 2 lanes). Cada lane espera os papéis do
 * formato (top: 1; bot: o dano e, no 4v4, o suporte; teamRoles em shared/src/roles.ts), e os bots com
 * papel já começam na lane dele. Os humanos aliados contam pela lane em que estão (perto dela e fora
 * da base) ou, na base, pela que escolheram no lobby. Bot sem lane vai para a que mais falta gente;
 * um bot só troca de lane se a que mais sobra gente (além do esperado) tiver BOT.laneRebalanceGap a
 * mais que a que mais falta, e quem troca é o que mais combina com o papel da lane nova (e fica com
 * ele). O bot da selva não conta: guarda a lane que mais falta gente para quando não tiver o que fazer.
 */
export function assignBotLanes(world: World): void {
  const { state } = world;
  const lanes = world.map.lanes.map((l) => l.id);
  const expected = new Map(lanes.map((l) => [l, 0]));
  for (const role of teamRoles(state.teamSize)) {
    const lane = roleLane(role);
    if (lane && expected.has(lane)) expected.set(lane, expected.get(lane)! + 1);
  }
  for (const team of ["blue", "red"] as Team[]) {
    const count = new Map(lanes.map((l) => [l, 0]));
    const bots: { rt: BotRuntime; hero: Hero }[] = [];
    const junglers: BotRuntime[] = [];
    state.players.forEach((h) => {
      if (h.team !== team) return;
      const rt = world.bots.get(h.id);
      if (rt?.role === "jungle") {
        junglers.push(rt);
        return;
      }
      if (rt) {
        bots.push({ rt, hero: h });
        if (rt.lane && count.has(rt.lane)) count.set(rt.lane, count.get(rt.lane)! + 1);
        return;
      }
      // Humanos: pela lane em que estão; fora de uma lane (na base, na selva), pela que escolheram no
      // lobby. Quem escolheu a selva não conta.
      if (h.lanePick === JUNGLE_PICK) return;
      const picked = count.has(h.lanePick) ? h.lanePick : "";
      if (h.dead || inShopZone(world.map, team, h.x, h.y)) {
        if (picked) count.set(picked, count.get(picked)! + 1);
        return;
      }
      let best = picked;
      let bestDist: number = BOT.laneHumanRadius;
      for (const l of lanes) {
        const d = distanceToRoute(laneRoute(world.map, l, team), h);
        if (d < bestDist) {
          bestDist = d;
          best = l;
        }
      }
      if (best) count.set(best, count.get(best)! + 1);
    });
    const surplus = (l: string) => count.get(l)! - expected.get(l)!;
    const emptiest = () => lanes.reduce((a, b) => (surplus(b) < surplus(a) ? b : a));
    const fullest = () => lanes.reduce((a, b) => (surplus(b) > surplus(a) ? b : a));
    bots.sort((a, b) => a.hero.id.localeCompare(b.hero.id));
    for (const b of bots) {
      if (b.rt.lane && count.has(b.rt.lane)) continue;
      b.rt.lane = emptiest();
      count.set(b.rt.lane, count.get(b.rt.lane)! + 1);
    }
    for (let guard = 0; guard < bots.length; guard++) {
      const from = fullest();
      const to = emptiest();
      if (surplus(from) - surplus(to) < BOT.laneRebalanceGap) break;
      const newRole = (rt: BotRuntime): Role => (to === "top" ? "top" : rt.role === "support" ? "support" : "carry");
      const fit = (b: { rt: BotRuntime; hero: Hero }) => roleFit(b.hero.heroType as HeroType, newRole(b.rt));
      const mover = bots.filter((b) => b.rt.lane === from).sort((a, b) => fit(a) - fit(b))[0];
      if (!mover) break;
      mover.rt.lane = to;
      if (mover.rt.role) mover.rt.role = newRole(mover.rt);
      count.set(from, count.get(from)! - 1);
      count.set(to, count.get(to)! + 1);
    }
    for (const rt of junglers) rt.lane = emptiest();
  }
}

/**
 * Anda até `to`. O caminho evita torre inimiga desprotegida e, com `avoid` (fugindo ou machucado),
 * passa longe desses heróis inimigos; nesse caso é refeito de tempos em tempos, porque eles andam.
 */
function moveTo(world: World, hero: Hero, rt: BotRuntime, to: Vec2, avoid: readonly KnownEnemy[] = []): void {
  hero.targetId = "";
  if (distance(hero, to) <= ARRIVED) {
    world.paths.delete(hero.id);
    rt.moveTo = undefined;
    return;
  }
  const now = world.state.time;
  const stale = avoid.length > 0 && now >= (rt.repathAt ?? 0);
  if (!stale && rt.moveTo && distance(rt.moveTo, to) < SAME_DESTINATION && world.paths.has(hero.id)) return;
  rt.moveTo = { x: to.x, y: to.y };
  rt.repathAt = now + BOT.dangerRepathMs;
  const path = findPath(world.grid, hero, to, { extraCost: dangerCosts(world, hero, avoid) });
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
    case "samurai":
      return SKILLS.corteRange + HERO_RADIUS;
    case "xama":
      return SKILLS.raioCastRange;
    case "princesa":
      return SKILLS.bradoRadius;
    case "envenenador":
      return SKILLS.cuspeLength;
    case "berserker":
      return SKILLS.saltoDistance;
    case "malabarista":
      // Mais perto que a ponta: a volta passa de novo por ele.
      return SKILLS.bumerangueLength * 0.7;
    case "coruja":
      return SKILLS.rasanteDistance;
    case "carcereiro":
      return SKILLS.acoiteRange;
    case "guardia":
      return SKILLS.jatoLength;
    default:
      return 0;
  }
}

/** Coruja: até onde o Voo leva, na velocidade base dela. */
function flightReach(hero: Hero): number {
  return heroStats(hero).speed * (1 + SKILLS.vooSpeedBonus) * SKILLS.vooSeconds;
}

/**
 * A habilidade está pronta e o bot decide usá-la. No fácil (skillChance < 1) ele às vezes deixa
 * passar e só volta a pensar nela depois de `skillHoldMs`.
 */
function ready(world: World, hero: Hero, slot: SkillSlot): boolean {
  const now = world.state.time;
  if (skillBlockedReason(hero, slot, now)) return false;
  const { skillChance, skillHoldMs } = botLevel(world);
  if (skillChance >= 1) return true;
  const rt = world.bots.get(hero.id);
  if (!rt) return true;
  rt.skillHold ??= {};
  if (now < (rt.skillHold[slot] ?? 0)) return false;
  if (world.random() < skillChance) return true;
  rt.skillHold[slot] = now + skillHoldMs;
  return false;
}

/** Anota onde cada herói inimigo visível está, para saber a velocidade dele (mira antecipada). */
function trackEnemyMotion(world: World, hero: Hero, rt: BotRuntime): void {
  const now = world.state.time;
  rt.motion ??= new Map();
  for (const enemy of world.state.players.values()) {
    if (enemy.team === hero.team || enemy.dead || enemy.hidden) {
      rt.motion.delete(enemy.id);
      continue;
    }
    const last = rt.motion.get(enemy.id);
    const dt = last ? (now - last.at) / 1000 : 0;
    // Amostras muito separadas (sumiu e voltou) não dizem a velocidade de agora.
    const velocity = last && dt > 0 && dt <= 0.6 ? { x: (enemy.x - last.x) / dt, y: (enemy.y - last.y) / dt } : { x: 0, y: 0 };
    rt.motion.set(enemy.id, { x: enemy.x, y: enemy.y, at: now, velocity });
  }
}

/** Onde mirar a habilidade no inimigo: nele ou, no difícil, onde ele vai estar quando ela chegar. */
function aimAt(world: World, hero: Hero, enemy: Hero, slot: SkillSlot): Vec2 {
  const at = { x: enemy.x, y: enemy.y };
  if (!botLevel(world).leadAim) return at;
  const timing = skillHitTiming(hero.heroType, slot);
  const velocity = world.bots.get(hero.id)?.motion?.get(enemy.id)?.velocity;
  return timing && velocity ? leadTarget(hero, at, velocity, timing) : at;
}

/**
 * Difícil: herói inimigo à vista, por perto, debaixo da torre dele, que o bot mata (no auto-ataque)
 * antes de levar BOT_TOWER_DIVE_SHOTS tiros dela, e com vida para aguentar esses tiros com folga.
 */
export function diveTarget(world: World, hero: Hero): Hero | undefined {
  const { state } = world;
  const dps = heroDamage(hero) * damageMultiplier(hero, state.time) * averageCritFactor(hero) * heroAttacksPerSecond(hero);
  if (dps <= 0) return undefined;
  let best: Hero | undefined;
  for (const enemy of state.players.values()) {
    if (!isValidTarget(state, hero, enemy) || distance(hero, enemy) > BOT.fightRadius) continue;
    const tower = coveringTower(world, hero, enemy);
    if (!tower) continue;
    const stats = towerStats(tower.tier);
    const reach = heroStats(hero).range + HERO_RADIUS;
    const travel = Math.max(0, attackDistance(state, hero, enemy) - reach) / Math.max(1, heroStats(hero).speed);
    const seconds = travel + (enemy.hp + enemy.shieldHp) / dps;
    // O primeiro tiro sai assim que ele entra; os outros, a cada 1/attacksPerSecond.
    const shots = 1 + Math.floor(seconds * stats.attacksPerSecond);
    if (shots > BOT_TOWER_DIVE_SHOTS) continue;
    if (hero.hp - shots * stats.damage < hero.maxHp * BOT.resumeHp) continue;
    if (!best || enemy.hp < best.hp) best = enemy;
  }
  return best;
}

/** Torre inimiga viva cujo alcance (com a folga) pega o ponto. */
function coveringTower(world: World, hero: Hero, at: Vec2): Tower | undefined {
  for (const tower of world.state.towers.values()) {
    if (tower.dead || tower.team === hero.team) continue;
    if (distance(at, tower) <= towerStats(tower.tier).range + BOT.towerDangerMargin) return tower;
  }
  return undefined;
}

/** Na briga: R se o inimigo estiver ao alcance, depois W, depois Q. Devolve true se usou alguma. */
function trySkillsOnHero(world: World, hero: Hero, enemy: Hero): boolean {
  const d = attackDistance(world.state, hero, enemy);
  const cast = (slot: SkillSlot, aim?: Vec2) => ready(world, hero, slot) && castSkill(world, hero, slot, aim ?? aimAt(world, hero, enemy, slot));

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
      if (d <= BOT.kiteDistance && cast("W", backOff(world, hero, SKILLS.passoDistance))) return true;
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
    case "samurai":
      // Mil cortes para acabar com quem está fraco; a Sede de batalha quando já está trocando golpes.
      if (d <= SKILLS.milCortesDistance && hpRatio(enemy) < BOT.milCortesBelowHp && cast("R")) return true;
      if (d <= heroStats(hero).range + HERO_RADIUS * 2 && cast("W", hero)) return true;
      break;
    case "xama":
      if (d <= SKILLS.tempestadeCastRange && cast("R")) return true;
      if (d <= SKILLS.raizesCastRange && cast("W")) return true;
      break;
    case "princesa": {
      if (d <= SKILLS.decretoCastRange && cast("R")) return true;
      // Só se lança com um aliado por perto (ou no alvo fraco) e longe da torre inimiga.
      const backup = [...world.state.players.values()].some(
        (h) => h !== hero && !h.dead && h.team === hero.team && distance(h, hero) <= BOT.engageAllyRadius,
      );
      const engage = backup || hpRatio(enemy) < BOT.engageBelowHp;
      if (d > heroStats(hero).range + HERO_RADIUS && d <= SKILLS.chamadoLength && engage && !isUnsafe(world, hero, enemy) && cast("W")) {
        return true;
      }
      break;
    }
    case "envenenador":
      // Erupção com vários heróis envenenados ou quando ela mata um.
      if (eruptionWorthIt(world, hero) && cast("R", hero)) return true;
      break;
    case "berserker":
      // Fúria imortal na briga já machucado; o Grito afasta quem está em cima dele quando aperta.
      if (d <= heroStats(hero).range + HERO_RADIUS * 3 && hpRatio(hero) < BOT.imortalBelowHp && cast("R", hero)) return true;
      if (d <= SKILLS.gritoRadius && hpRatio(hero) < BOT.shieldBelowHp && cast("W", hero)) return true;
      // Não salta para debaixo da torre inimiga.
      if (isUnsafe(world, hero, enemy)) return false;
      break;
    case "malabarista":
      // Leque quando a briga começa; inimigo colado: pirueta para trás (o próximo ataque sai na hora).
      if (d <= heroStats(hero).range + HERO_RADIUS && cast("R", hero)) return true;
      if (d <= BOT.kiteDistance && cast("W", backOff(world, hero, SKILLS.piruetaDistance))) return true;
      break;
    case "coruja":
      // Nunca mergulha nem avança para debaixo da torre inimiga.
      if (isUnsafe(world, hero, enemy)) return false;
      if (d <= SKILLS.mergulhoCastRange && hpRatio(enemy) < BOT.markBelowHp && cast("R")) return true;
      // Longe demais para o Rasante: levanta voo e vai reto até ele (o combate a guia voando).
      if (d > SKILLS.rasanteDistance && d <= flightReach(hero) && cast("W", hero)) return true;
      break;
    case "carcereiro": {
      // Sentença em quem está fraco ou quando há aliado junto; o Elo em quem está perto (fora da torre dele).
      const backup = [...world.state.players.values()].some(
        (h) => h !== hero && !h.dead && h.team === hero.team && distance(h, hero) <= BOT.engageAllyRadius,
      );
      if (d <= SKILLS.sentencaCastRange && (backup || hpRatio(enemy) < BOT.markBelowHp) && cast("R")) return true;
      if (d <= SKILLS.eloCastRange && !isUnsafe(world, hero, enemy) && cast("W")) return true;
      break;
    }
    case "guardia":
      // Maremoto pegando dois heróis na linha, ou no herói fraco.
      if (d <= SKILLS.maremotoLength * 0.8 && (heroesInLine(world, hero, enemy) >= 2 || hpRatio(enemy) < BOT.markBelowHp) && cast("R")) {
        return true;
      }
      break;
  }
  return d <= qReach(hero) && cast("Q");
}

/** Guardiã: heróis inimigos na faixa do Maremoto mirado em `enemy`. */
function heroesInLine(world: World, hero: Hero, enemy: Hero): number {
  const d = distance(hero, enemy);
  if (d <= 0) return 1;
  const dir = { x: (enemy.x - hero.x) / d, y: (enemy.y - hero.y) / d };
  let count = 0;
  for (const h of world.state.players.values()) {
    if (!isValidTarget(world.state, hero, h)) continue;
    const along = (h.x - hero.x) * dir.x + (h.y - hero.y) * dir.y;
    const side = Math.abs((h.x - hero.x) * dir.y - (h.y - hero.y) * dir.x);
    if (along >= 0 && along <= SKILLS.maremotoLength && side <= SKILLS.maremotoWidth) count++;
  }
  return count;
}

/**
 * Guardiã: Bolha no aliado (ela inclusa) machucado e brigando; Jato d'água no aliado machucado ao
 * alcance (o feixe cura quem atravessa). Não muda a ordem atual.
 */
function supportAllies(world: World, hero: Hero): void {
  if (hero.heroType !== "guardia") return;
  const { state } = world;
  const allies = [...state.players.values()].filter((h) => !h.dead && h.team === hero.team);
  const inFight = (a: Hero) => [...state.players.values()].some((e) => isValidTarget(state, hero, e) && distance(a, e) <= BOT.fightRadius);
  const bubble = allies.find((a) => hpRatio(a) < BOT.shieldBelowHp && distance(hero, a) <= SKILLS.bolhaCastRange && inFight(a));
  if (bubble && ready(world, hero, "W") && castSkill(world, hero, "W", { x: bubble.x, y: bubble.y })) return;
  const hurt = allies.find((a) => a !== hero && hpRatio(a) < BOT.healAllyBelowHp && distance(hero, a) <= SKILLS.jatoLength);
  if (hurt && ready(world, hero, "Q")) castSkill(world, hero, "Q", { x: hurt.x, y: hurt.y });
}

/** Envenenador: a Erupção agora pega `BOT.erupcaoMinHeroes` heróis envenenados ou mata algum? */
function eruptionWorthIt(world: World, hero: Hero): boolean {
  const { state } = world;
  if (!ready(world, hero, "R")) return false;
  const power = skillPower(hero, "R") * damageMultiplier(hero, state.time);
  let heroes = 0;
  for (const enemy of state.players.values()) {
    if (enemy.dead || enemy.team === hero.team || distance(hero, enemy) > SKILLS.erupcaoRange) continue;
    const left = remainingPoison(world, enemy.id);
    if (left <= 0) continue;
    heroes++;
    if (enemy.hp + (state.time < enemy.shieldUntil ? enemy.shieldHp : 0) <= power + SKILLS.erupcaoRemaining * left) return true;
  }
  return heroes >= BOT.erupcaoMinHeroes;
}

/**
 * Fugindo com o inimigo perto: Escudo (Cavaleiro), Bênção (Monge), salto pela rota de fuga
 * (Passo ágil do Arqueiro, Bomba de fumaça do Ninja, Troca de pele do Envenenador), Raízes no
 * perseguidor (Xamã), Brado real (Princesa) ou Grito e Fúria imortal (Berserker).
 */
function escape(world: World, hero: Hero): void {
  const state = world.state;
  const threat = nearest(hero, state.players.values(), (h) => isValidTarget(state, hero, h) && distance(hero, h) <= BOT.fightRadius);
  // Escondido num arbusto, usar habilidade o entregaria.
  if (!threat || hero.hidden) return;
  switch (hero.heroType) {
    case "cavaleiro":
    case "monge":
      castSkill(world, hero, "W", hero);
      break;
    case "arqueiro":
      if (ready(world, hero, "W")) castSkill(world, hero, "W", escapeAim(world, hero, SKILLS.passoDistance));
      break;
    case "ninja":
      if (ready(world, hero, "W")) castSkill(world, hero, "W", escapeAim(world, hero, SKILLS.fumacaDistance));
      break;
    case "princesa":
      // A W dela é avanço (iria para cima do perseguidor); o Brado deixa ele lento e dá escudo.
      if (distance(hero, threat) <= SKILLS.bradoRadius && ready(world, hero, "Q")) castSkill(world, hero, "Q", hero);
      break;
    case "xama":
      // Prende quem vem atrás dele.
      if (distance(hero, threat) <= SKILLS.raizesCastRange) castSkill(world, hero, "W", { x: threat.x, y: threat.y });
      break;
    case "envenenador":
      // Some e deixa a casca para trás (quem o perseguia passa a bater nela).
      if (ready(world, hero, "W")) castSkill(world, hero, "W", escapeAim(world, hero, SKILLS.trocaDistance));
      break;
    case "berserker":
      if (distance(hero, threat) <= SKILLS.gritoRadius && ready(world, hero, "W")) castSkill(world, hero, "W", hero);
      else if (hpRatio(hero) < BOT.imortalBelowHp && ready(world, hero, "R")) castSkill(world, hero, "R", hero);
      break;
    case "malabarista":
      if (ready(world, hero, "W")) castSkill(world, hero, "W", escapeAim(world, hero, SKILLS.piruetaDistance));
      break;
    case "coruja":
      // Voa pela rota de fuga (por cima de parede e rio, se for o caso).
      // Levanta voo e foge mais rápida pela rota de sempre.
      if (ready(world, hero, "W")) castSkill(world, hero, "W", hero);
      break;
    case "guardia":
      // Bolha nela mesma: ao estourar, empurra quem vem atrás.
      if (ready(world, hero, "W")) castSkill(world, hero, "W", hero);
      break;
    case "carcereiro":
      // Açoite em quem vem atrás (cura um pouco).
      if (distance(hero, threat) <= SKILLS.acoiteRange && ready(world, hero, "Q")) castSkill(world, hero, "Q", { x: threat.x, y: threat.y });
      break;
  }
}

/** Xamã: Raio em cadeia num minion com outros por perto (o raio salta), se sobrar mana. */
function tryChainFarm(world: World, hero: Hero, minions: Minion[]): boolean {
  if (hero.heroType !== "xama" || hero.maxMana <= 0) return false;
  if (hero.mana / hero.maxMana < BOT.chainFarmMana || !ready(world, hero, "Q")) return false;
  for (const first of minions) {
    if (distance(hero, first) > SKILLS.raioCastRange) continue;
    const near = minions.filter((m) => m !== first && distance(m, first) <= SKILLS.raioJumpRadius).length;
    if (near >= SKILLS.raioJumps) return castSkill(world, hero, "Q", { x: first.x, y: first.y });
  }
  return false;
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

/** Na base ou morto: compra o próximo item da lista do herói (`nextBuildItem`) que der para pagar. */
function shop(world: World, hero: Hero): void {
  if (!canUseShop(world.map, hero)) return;
  const next = nextBuildItem(heroBuild(hero.heroType), [...hero.items]);
  if (next && !buyBlockedReason(world.map, hero, next)) {
    buyItem(world, hero, next);
    return;
  }
  // Sem item para comprar agora: poções com o ouro que sobrar (uma por pensamento).
  if (hero.potions < BOT.potionsCarried) buyConsumable(world, hero, "pocao");
}
