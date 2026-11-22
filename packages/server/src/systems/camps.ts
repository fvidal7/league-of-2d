// Acampamentos da jungle (2 por lado). Números em CAMP e CAMP_MONSTERS (balance.ts).
// - Os monstros nascem todos juntos em campFirstSpawnSeconds(mapa), cada um no seu lugar do acampamento.
// - Quem bate num puxa o acampamento inteiro. Eles perseguem quem os feriu enquanto esse herói
//   estiver a até CAMP.leashRadius de casa; sem ninguém assim, voltam para casa recuperando o HP aos poucos.
// - Casca da Troca de pele: enquanto existir, eles a tomam pelo Envenenador e vão nela (o golpe estoura).
// - Último golpe: ouro para quem matou e XP dividido entre os heróis do time dele por perto.
// - Quem se divide (o Slime, CAMP_MONSTERS[kind].splitInto) solta os filhos ao morrer, já brigando.
// - O acampamento volta CAMP.respawnSeconds depois que o último monstro dele morre, um nível acima
//   (mais HP, dano, ouro e XP; campPower/campReward no balance.ts).

import { CAMP, CAMP_MONSTERS, XP, campPower, campReward, distance, findPath, type CampMonsterKind, type Vec2 } from "@moba/shared";
import type { Decoy, Hero, MatchState, Monster, Unit } from "@moba/shared/schema";
import { monsterRuntime, type MonsterRuntime, type World } from "../world";
import { applyDamage, recoverMonsterHp } from "./damage";
import { giveGold, grantXp } from "./rewards";

/** De quanto em quanto tempo (ms) recalcula o caminho atrás do alvo. */
const REPATH_MS = 300;
/** Perto assim de casa (px), considera que chegou. */
const HOME_SLOP = 6;

/** Distância (px) entre os monstros que saem de um que se divide (CAMP_MONSTERS[kind].splitInto). */
const SPLIT_SPACING = 26;

/**
 * Casa e acampamento de cada monstro (vêm do mapa da partida, em createMonstersFromMap). `child`:
 * saiu de um monstro que se divide; não nasce sozinho.
 */
const HOMES = new WeakMap<Monster, { camp: string; home: Vec2; child: boolean }>();

export function registerMonsterHome(monster: Monster, camp: string, home: Vec2, child = false): void {
  HOMES.set(monster, { camp, home: { x: home.x, y: home.y }, child });
}

/** Saiu de um monstro que se divide: só aparece quando ele morre. */
export function isSplitChild(monster: Monster): boolean {
  return HOMES.get(monster)?.child ?? false;
}

/** Deslocamento do filho `i` de `count` em relação a quem se dividiu (lado a lado). */
export function splitOffset(i: number, count: number): Vec2 {
  return { x: (i - (count - 1) / 2) * SPLIT_SPACING, y: 0 };
}

export function campOf(monster: Monster): string {
  return HOMES.get(monster)?.camp ?? "";
}

export function campHome(monster: Monster): Vec2 {
  const h = HOMES.get(monster)?.home;
  return h ? { x: h.x, y: h.y } : { x: monster.x, y: monster.y };
}

function stats(monster: Monster) {
  return CAMP_MONSTERS[monster.kind as CampMonsterKind];
}

/** Todos os monstros do mesmo acampamento (inclusive ele). */
export function campMates(state: MatchState, monster: Monster): Monster[] {
  const camp = campOf(monster);
  const out: Monster[] = [];
  state.monsters.forEach((m) => {
    if (m === monster || (camp && campOf(m) === camp)) out.push(m);
  });
  return out;
}

/** Herói feriu um monstro do acampamento: o acampamento inteiro passa a brigar com ele. */
export function recordCampHit(world: World, monster: Monster, heroId: string): void {
  for (const m of campMates(world.state, monster)) {
    if (!m.dead) monsterRuntime(world, m.id).hits.set(heroId, world.state.time);
  }
}

/** Casca da Troca de pele desse herói, se ainda existir. */
function decoyOf(state: MatchState, heroId: string): Decoy | undefined {
  for (const decoy of state.decoys.values()) if (decoy.ownerId === heroId) return decoy;
  return undefined;
}

/**
 * Quem pode ser alvo: heróis que feriram o acampamento há pouco, vivos, à vista e perto de casa.
 * Um herói com casca da Troca de pele aparece como a casca (é o que os monstros veem dele).
 */
function aggressors(world: World, rt: MonsterRuntime, home: Vec2): Unit[] {
  const { state } = world;
  const out: Unit[] = [];
  for (const [id, at] of rt.hits) {
    const hero: Hero | undefined = state.players.get(id);
    if (!hero || state.time - at > CAMP.forgetSeconds * 1000) {
      rt.hits.delete(id);
      continue;
    }
    if (hero.dead) continue;
    const decoy = decoyOf(state, hero.id);
    if (decoy) {
      if (distance(decoy, home) <= CAMP.leashRadius) out.push(decoy);
    } else if (!hero.hidden && distance(hero, home) <= CAMP.leashRadius) out.push(hero);
  }
  return out;
}

export function updateCampMonster(world: World, monster: Monster, dt: number): void {
  const { state } = world;
  const rt = monsterRuntime(world, monster.id);
  if (monster.dead) {
    if (monster.respawnAt > 0 && state.time >= monster.respawnAt) spawn(world, monster, rt);
    return;
  }

  const home = campHome(monster);
  const heroes = aggressors(world, rt, home);
  if (heroes.length === 0) {
    goHome(world, monster, rt, home, dt);
    return;
  }
  rt.returning = false;

  // Mantém o alvo enquanto ele puder ser alvo; senão, o mais perto.
  let target = heroes.find((h) => h.id === monster.targetId);
  if (!target) {
    let best = Infinity;
    for (const h of heroes) {
      const d = distance(h, monster);
      if (d < best) {
        best = d;
        target = h;
      }
    }
  }
  if (!target) return;
  if (monster.targetId !== target.id) monster.targetId = target.id;

  const s = stats(monster);
  if (distance(monster, target) <= s.range) {
    world.paths.delete(monster.id);
    if (state.time < rt.nextAttackAt) return;
    rt.nextAttackAt = state.time + 1000 / s.attacksPerSecond;
    applyDamage(world, target, s.damage * campPower(monster.level), monster.id, { type: "fisico" });
    return;
  }
  if (state.time >= rt.repathAt) {
    rt.repathAt = state.time + REPATH_MS;
    const path = findPath(world.grid, monster, target);
    if (path.length > 0) world.paths.set(monster.id, path);
    else world.paths.delete(monster.id);
  }
}

/** Ninguém para brigar: recupera o HP aos poucos, esquece tudo e anda de volta para casa. */
function goHome(world: World, monster: Monster, rt: MonsterRuntime, home: Vec2, dt: number): void {
  if (monster.targetId) monster.targetId = "";
  recoverMonsterHp(monster, CAMP.recoverHpFractionPerSecond, dt);
  rt.hits.clear();
  if (distance(monster, home) <= HOME_SLOP) {
    rt.returning = false;
    world.paths.delete(monster.id);
    return;
  }
  // Calcula o caminho uma vez ao começar a voltar (ou de novo se algo o tirou do caminho).
  if (rt.returning && world.paths.has(monster.id)) return;
  rt.returning = true;
  const path = findPath(world.grid, monster, home);
  if (path.length > 0) world.paths.set(monster.id, path);
  else {
    monster.x = home.x;
    monster.y = home.y;
  }
}

/** (Re)aparece em casa, um nível acima da vez anterior (CAMP.growth*). */
function spawn(world: World, monster: Monster, rt: MonsterRuntime): void {
  const home = campHome(monster);
  monster.x = home.x;
  monster.y = home.y;
  monster.dead = false;
  monster.level = Math.min(monster.level + 1, CAMP.maxLevel);
  monster.maxHp = Math.round(stats(monster).hp * campPower(monster.level));
  monster.hp = monster.maxHp;
  monster.targetId = "";
  monster.respawnAt = 0;
  rt.hits.clear();
  rt.nextAttackAt = 0;
  rt.repathAt = 0;
  rt.returning = false;
}

/**
 * O monstro que se divide morreu: os filhos aparecem onde ele estava, no nível dele e brigando com
 * quem brigava com ele.
 */
function split(world: World, monster: Monster, rt: MonsterRuntime): void {
  const into = stats(monster).splitInto;
  if (!into) return;
  const { state } = world;
  const children = campMates(state, monster).filter((m) => m !== monster && m.dead && m.kind === into.kind && isSplitChild(m));
  children.forEach((child, i) => {
    const offset = splitOffset(i, children.length);
    child.x = monster.x + offset.x / 2;
    child.y = monster.y + offset.y / 2;
    child.dead = false;
    child.level = monster.level;
    child.maxHp = Math.round(stats(child).hp * campPower(child.level));
    child.hp = child.maxHp;
    child.targetId = monster.targetId;
    child.respawnAt = 0;
    const crt = monsterRuntime(world, child.id);
    crt.hits = new Map(rt.hits);
    crt.nextAttackAt = state.time + 1000 / stats(child).attacksPerSecond;
    crt.repathAt = 0;
    crt.returning = false;
  });
}

/** Morreu: recompensa quem matou e, se era o último do acampamento, agenda a volta de todos. */
export function killCampMonster(world: World, monster: Monster, sourceId: string): void {
  const { state } = world;
  const rt = monsterRuntime(world, monster.id);
  split(world, monster, rt);
  monster.dead = true;
  monster.hp = 0;
  monster.targetId = "";
  // 0 = esperando o resto do acampamento morrer para marcar a volta.
  monster.respawnAt = 0;
  world.paths.delete(monster.id);
  rt.hits.clear();
  rt.returning = false;

  const killer = state.players.get(sourceId);
  if (killer) {
    const s = stats(monster);
    const reward = campReward(monster.level);
    giveGold(world, killer, Math.round(s.gold * reward), monster);
    const receivers: Hero[] = [];
    state.players.forEach((hero) => {
      if (!hero.dead && hero.team === killer.team && distance(hero, monster) <= XP.shareRadius) receivers.push(hero);
    });
    for (const hero of receivers) grantXp(hero, Math.round((s.xp * reward) / receivers.length), world);
  }

  const mates = campMates(state, monster);
  if (mates.every((m) => m.dead)) {
    const at = state.time + CAMP.respawnSeconds * 1000;
    // Quem saiu de uma divisão não volta sozinho: volta de novo dentro de quem se divide.
    for (const m of mates) if (!isSplitChild(m)) m.respawnAt = at;
  }
}
