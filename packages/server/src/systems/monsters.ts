// Monstros neutros. Os dos acampamentos da jungle ficam em camps.ts; aqui, o resto é do épico.
// Monstro épico (Ciclope) no covil do rio. Números em MONSTER (balance.ts).
// - Nasce aos MONSTER.firstSpawnSeconds e volta MONSTER.respawnSeconds depois de morrer.
// - Fica parado no covil. Só briga com heróis que o feriram há pouco e que estão perto do covil;
//   sem ninguém assim, recupera o HP rápido, mas aos poucos (não dá para "puxar" e matar aos poucos).
// - Ataca o alvo no ritmo dele e, de tempos em tempos, avisa e bate no chão em volta.
// - Quem dá o último golpe ganha para o time: ouro e XP para todos e a Bênção (+dano) para os vivos.

import {
  CAMP,
  CAMP_MONSTERS,
  MONSTER,
  campFirstSpawnSeconds,
  NEUTRAL_TEAM,
  distance,
  getMonsterSpawns,
  isCampMonsterKind,
  type GameMap,
  type Team,
} from "@moba/shared";
import { Monster, type Hero, type MatchState } from "@moba/shared/schema";
import { attackDistance, monsterRuntime as runtime, type MonsterRuntime, type World } from "../world";
import { killCampMonster, recordCampHit, registerMonsterHome, splitOffset, updateCampMonster } from "./camps";
import { applyDamage, recoverMonsterHp } from "./damage";
import { giveGold, grantXp } from "./rewards";
import { recordLastHit } from "./matchStats";

/**
 * Cria os monstros do mapa, ainda sem aparecer: o Ciclope nasce em MONSTER.firstSpawnSeconds e os
 * dos acampamentos, todos juntos, em campFirstSpawnSeconds(mapa).
 */
export function createMonstersFromMap(state: MatchState, map: GameMap): void {
  for (const spawn of getMonsterSpawns(map.tiled)) {
    const m = new Monster();
    m.id = spawn.id;
    m.kind = spawn.kind;
    m.team = NEUTRAL_TEAM;
    m.x = spawn.x;
    m.y = spawn.y;
    m.maxHp = isCampMonsterKind(spawn.kind) ? CAMP_MONSTERS[spawn.kind].hp : MONSTER.hp;
    m.hp = 0;
    m.dead = true;
    m.respawnAt = (isCampMonsterKind(spawn.kind) ? campFirstSpawnSeconds(map.id) : MONSTER.firstSpawnSeconds) * 1000;
    registerMonsterHome(m, spawn.camp, spawn);
    state.monsters.set(m.id, m);
    // Quem se divide (o Slime) já tem os filhos criados, mortos até ele morrer.
    const split = isCampMonsterKind(spawn.kind) ? CAMP_MONSTERS[spawn.kind].splitInto : undefined;
    for (let i = 0; i < (split?.count ?? 0); i++) {
      const child = new Monster();
      child.id = `${spawn.id}_filho_${i + 1}`;
      child.kind = split!.kind;
      child.team = NEUTRAL_TEAM;
      const offset = splitOffset(i, split!.count);
      child.x = spawn.x + offset.x;
      child.y = spawn.y + offset.y;
      child.maxHp = CAMP_MONSTERS[split!.kind].hp;
      child.hp = 0;
      child.dead = true;
      child.respawnAt = 0;
      registerMonsterHome(child, spawn.camp, child, true);
      state.monsters.set(child.id, child);
    }
  }
}

/** Herói feriu o monstro: passa a ser alvo possível. Chamado pelo applyDamage. */
export function recordMonsterHit(world: World, monster: Monster, sourceId: string): void {
  if (!world.state.players.has(sourceId)) return;
  if (isCampMonsterKind(monster.kind)) {
    recordCampHit(world, monster, sourceId);
    return;
  }
  runtime(world, monster.id).hits.set(sourceId, world.state.time);
}

/** Heróis que podem ser alvo agora: feriram há pouco, estão vivos e perto do covil. */
function aggressors(world: World, monster: Monster, rt: MonsterRuntime): Hero[] {
  const { state } = world;
  const out: Hero[] = [];
  for (const [id, at] of rt.hits) {
    const hero = state.players.get(id);
    if (!hero || state.time - at > MONSTER.forgetSeconds * 1000) {
      rt.hits.delete(id);
      continue;
    }
    if (!hero.dead && distance(hero, monster) <= MONSTER.leashRadius) out.push(hero);
  }
  return out;
}

function inReach(state: MatchState, monster: Monster, hero: Hero): boolean {
  return attackDistance(state, hero, monster) <= MONSTER.range;
}

/** Ninguém brigando: recupera o HP aos poucos e esquece tudo. */
function reset(world: World, monster: Monster, rt: MonsterRuntime, dt: number): void {
  recoverMonsterHp(monster, MONSTER.recoverHpFractionPerSecond, dt);
  if (monster.targetId) monster.targetId = "";
  rt.hits.clear();
  rt.nextSlamAt = 0;
  cancelSlams(world, monster);
}

function cancelSlams(world: World, monster: Monster): void {
  if (world.delayed.some((d) => d.sourceId === monster.id)) {
    world.delayed = world.delayed.filter((d) => d.sourceId !== monster.id);
  }
}

export function updateMonsters(world: World, dt: number): void {
  const { state } = world;
  state.monsters.forEach((monster) => {
    if (isCampMonsterKind(monster.kind)) {
      updateCampMonster(world, monster, dt);
      return;
    }
    const rt = runtime(world, monster.id);
    if (monster.dead) {
      if (state.time >= monster.respawnAt) spawn(world, monster, rt);
      return;
    }

    const heroes = aggressors(world, monster, rt);
    if (heroes.length === 0) {
      reset(world, monster, rt, dt);
      return;
    }

    // Golpe no chão: o primeiro sai um tempo depois de a briga começar.
    if (rt.nextSlamAt === 0) rt.nextSlamAt = state.time + MONSTER.slamEverySeconds * 1000;
    else if (state.time >= rt.nextSlamAt) {
      rt.nextSlamAt = state.time + MONSTER.slamEverySeconds * 1000;
      slam(world, monster);
    }

    // Mantém o alvo enquanto ele estiver ao alcance; senão, o agressor mais perto ao alcance.
    let target = heroes.find((h) => h.id === monster.targetId && inReach(state, monster, h));
    if (!target) {
      let best = Infinity;
      for (const h of heroes) {
        const d = distance(h, monster);
        if (d < best && inReach(state, monster, h)) {
          best = d;
          target = h;
        }
      }
    }
    const targetId = target?.id ?? "";
    if (monster.targetId !== targetId) monster.targetId = targetId;
    if (!target || state.time < rt.nextAttackAt) return;
    rt.nextAttackAt = state.time + 1000 / MONSTER.attacksPerSecond;
    applyDamage(world, target, MONSTER.damage, monster.id, { type: "fisico" });
  });
}

function spawn(world: World, monster: Monster, rt: MonsterRuntime): void {
  monster.dead = false;
  monster.hp = monster.maxHp;
  monster.targetId = "";
  rt.hits.clear();
  rt.nextSlamAt = 0;
  rt.nextAttackAt = 0;
  world.events.push({ type: "monster", payload: { kind: "spawn", monsterId: monster.id, team: "", killerId: "" } });
}

/** Avisa agora e fere em volta dele MONSTER.slamDelaySeconds depois (dá para sair da área). */
function slam(world: World, monster: Monster): void {
  const { x, y } = monster;
  world.events.push({
    type: "skill",
    payload: { kind: "golpeAviso", heroId: monster.id, x, y, radius: MONSTER.slamRadius },
  });
  world.delayed.push({
    effect: "golpe",
    at: world.state.time + MONSTER.slamDelaySeconds * 1000,
    sourceId: monster.id,
    team: monster.team,
    x,
    y,
    radius: MONSTER.slamRadius,
    damage: MONSTER.slamDamage,
  });
}

/** Morreu: recompensa o time de quem deu o último golpe e agenda a volta. */
export function killMonster(world: World, monster: Monster, sourceId: string): void {
  const lastHitter = world.state.players.get(sourceId);
  if (lastHitter) recordLastHit(world, lastHitter, "monster");
  if (isCampMonsterKind(monster.kind)) {
    killCampMonster(world, monster, sourceId);
    return;
  }
  const { state } = world;
  monster.dead = true;
  monster.hp = 0;
  monster.targetId = "";
  monster.respawnAt = state.time + MONSTER.respawnSeconds * 1000;
  const rt = runtime(world, monster.id);
  rt.hits.clear();
  rt.nextSlamAt = 0;
  cancelSlams(world, monster);

  const killer = state.players.get(sourceId);
  const team: Team | "" = killer?.team === "blue" || killer?.team === "red" ? killer.team : "";
  if (killer) {
    state.players.forEach((hero) => {
      if (hero.team !== killer.team) return;
      giveGold(world, hero, MONSTER.goldPerHero, hero.dead ? monster : hero);
      grantXp(hero, MONSTER.xpPerHero, world);
      if (!hero.dead) hero.epicBuffUntil = state.time + MONSTER.buffSeconds * 1000;
    });
  }
  // Depois das recompensas: no cliente, o aviso do Ciclope fica por cima do de subir de nível.
  world.events.push({ type: "monster", payload: { kind: "slain", monsterId: monster.id, team, killerId: sourceId } });
}
