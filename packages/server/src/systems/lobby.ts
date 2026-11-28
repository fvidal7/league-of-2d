// Lobby: modo (MOBA ou arena), formato da sala (1v1 a 4v4), times, escolha de herói, pronto e início
// da partida. Ao começar, a sala passa a usar o mapa da partida (mapForMatch) e cria as estruturas dele.

import {
  ARENA,
  BOT,
  GOLD,
  HERO_TYPES,
  LOBBY,
  ROLE_HEROES,
  WAVE,
  gameMap,
  isLanePick,
  mapForMatch,
  rolesLeftForBots,
  spawnPoint,
  teamRoles,
  type GameMode,
  type HeroType,
  type Role,
  type RoomMode,
  type Team,
  isBotDifficulty,
} from "@moba/shared";
import type { Hero, MatchState } from "@moba/shared/schema";
import { mapBushes, mapGrid } from "../grid";
import { createWorld, type World } from "../world";
import { createHero } from "./heroLifecycle";
import { createMonstersFromMap } from "./monsters";
import { createRunesFromMap } from "./runes";
import { createTowersFromMap } from "./structures";
import { SOLANE_BOT_NAME, pickBotNames } from "./botNames";
import { addBot } from "./heroBot";
import { applyHeroStats } from "./heroStats";
import { resetGems } from "./gems";

/** Deslocamento de cada herói do time em relação ao ponto de spawn (até 5 por time). */
const SPAWN_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [40, -40],
  [40, 40],
  [0, -80],
  [0, 80],
];

/**
 * Regras da sala. `mode` "bots" (contra bots): os humanos ficam todos no azul, o vermelho é só de
 * bots e dá para começar com 1 jogador. `devSolo` (DEV_SOLO no .env): começa com 1 jogador também na
 * sala de amigos, sem exigir os dois times.
 */
export interface LobbyRules {
  mode?: RoomMode;
  devSolo?: boolean;
  /** Ids que não contam como jogador (o boneco do DEV_SOLO). */
  ignoreIds?: ReadonlySet<string>;
}

/** Contra bots, o time dos humanos. */
export const HUMAN_TEAM: Team = "blue";

/** Quantos humanos cabem no time (contra bots, o vermelho não aceita ninguém). */
function teamLimit(state: MatchState, team: Team, rules: LobbyRules): number {
  return rules.mode === "bots" && team !== HUMAN_TEAM ? 0 : state.teamSize;
}

function players(state: MatchState, rules: LobbyRules): Hero[] {
  return [...state.players.values()].filter((h) => !rules.ignoreIds?.has(h.id));
}

export function teamSize(state: MatchState, team: Team, rules: LobbyRules): number {
  return players(state, rules).filter((h) => h.team === team).length;
}

/** Time com menos jogadores; empate vai para o azul. Contra bots, sempre o dos humanos. */
export function balancedTeam(state: MatchState, rules: LobbyRules): Team {
  if (rules.mode === "bots") return HUMAN_TEAM;
  return teamSize(state, "blue", rules) <= teamSize(state, "red", rules) ? "blue" : "red";
}

/** Ainda cabe mais um jogador na sala, pelo formato escolhido (contra bots, só no time azul). */
export function hasRoom(state: MatchState, rules: LobbyRules): boolean {
  return players(state, rules).length < teamLimit(state, "blue", rules) + teamLimit(state, "red", rules);
}

/**
 * Troca de time se houver vaga. Trocar desmarca o "pronto". Se um aliado do time novo já tem o herói
 * dele, ele fica com o primeiro herói livre do time novo.
 */
export function setTeam(state: MatchState, hero: Hero, team: Team, rules: LobbyRules): boolean {
  if (hero.team === team) return true;
  if (teamSize(state, team, rules) >= teamLimit(state, team, rules)) return false;
  hero.team = team;
  hero.ready = false;
  if (alliedHeroes(state, team, hero).has(hero.heroType as HeroType)) {
    changeHero(hero, freeHero(state, team, hero));
  }
  return true;
}

/** Heróis que os outros jogadores do time já escolheram (cada herói só uma vez por time). */
export function alliedHeroes(state: MatchState, team: Team, self?: Hero): Set<HeroType> {
  const taken = new Set<HeroType>();
  state.players.forEach((h) => {
    if (h !== self && h.team === team) taken.add(h.heroType as HeroType);
  });
  return taken;
}

/** Herói que ninguém do time tem: `preferred`, se livre, ou o primeiro livre na ordem de HERO_TYPES. */
export function freeHero(state: MatchState, team: Team, self?: Hero, preferred?: HeroType): HeroType {
  const taken = alliedHeroes(state, team, self);
  if (preferred && !taken.has(preferred)) return preferred;
  return HERO_TYPES.find((t) => !taken.has(t)) ?? HERO_TYPES[0]!;
}

function changeHero(hero: Hero, heroType: HeroType): void {
  hero.heroType = heroType;
  hero.ready = false;
  applyHeroStats(hero, true);
}

/** Troca de herói, se nenhum aliado já o escolheu (o outro time pode repetir). Trocar desmarca o "pronto". */
export function setHeroType(state: MatchState, hero: Hero, heroType: HeroType): boolean {
  if (hero.heroType === heroType) return true;
  if (alliedHeroes(state, hero.team as Team, hero).has(heroType)) return false;
  changeHero(hero, heroType);
  return true;
}

/** Botão "Aleatório": sorteia um herói entre os livres do time, sem repetir o atual (se houver outro). */
export function randomHero(state: MatchState, hero: Hero, rng = Math.random): HeroType {
  const taken = alliedHeroes(state, hero.team as Team, hero);
  const free = HERO_TYPES.filter((t) => !taken.has(t) && t !== hero.heroType);
  if (free.length === 0) return hero.heroType as HeroType;
  const pick = free[Math.floor(rng() * free.length)]!;
  changeHero(hero, pick);
  return pick;
}

/**
 * Onde o jogador pretende jogar (uma lane do mapa do formato, a selva ou "" = tanto faz). Os bots
 * usam para se dividir. Não desmarca o "pronto".
 */
export function setLanePick(state: MatchState, hero: Hero, pick: string): boolean {
  if (state.phase !== "lobby" || !isLanePick(gameMap(mapForMatch(state.gameMode, state.teamSize)), pick)) return false;
  hero.lanePick = pick;
  return true;
}

/**
 * Muda o formato da sala (jogadores por time). Só o dono, e só se nenhum time já tiver mais
 * gente que o novo formato. Mudar desmarca o "pronto" de todos.
 */
export function setTeamSizeFormat(state: MatchState, hero: Hero, size: number, rules: LobbyRules): boolean {
  if (state.phase !== "lobby" || hero.id !== state.hostId) return false;
  if (!Number.isInteger(size) || size < 1 || size > LOBBY.maxPerTeam) return false;
  if (size === state.teamSize) return true;
  if (teamSize(state, "blue", rules) > size || teamSize(state, "red", rules) > size) return false;
  state.teamSize = size;
  resetLobbyChoices(state, rules);
  return true;
}

/** Muda o modo da sala (MOBA ou arena). Só o dono, no lobby. Mudar desmarca o "pronto" de todos. */
export function setGameMode(state: MatchState, hero: Hero, mode: GameMode, rules: LobbyRules): boolean {
  if (state.phase !== "lobby" || hero.id !== state.hostId) return false;
  if (mode === state.gameMode) return true;
  state.gameMode = mode;
  resetLobbyChoices(state, rules);
  return true;
}

/** Depois de mudar o modo ou o formato: todos desmarcam o "pronto" e perdem a lane que sumiu do mapa. */
function resetLobbyChoices(state: MatchState, rules: LobbyRules): void {
  const map = gameMap(mapForMatch(state.gameMode, state.teamSize));
  players(state, rules).forEach((h) => {
    h.ready = false;
    if (!isLanePick(map, h.lanePick)) h.lanePick = "";
  });
}

/** Dificuldade dos bots: só o dono, no lobby. Vale para os bots dos dois times. Não desmarca o "pronto". */
export function setBotDifficulty(state: MatchState, hero: Hero, difficulty: string): boolean {
  if (state.phase !== "lobby" || hero.id !== state.hostId || !isBotDifficulty(difficulty)) return false;
  state.botDifficulty = difficulty;
  return true;
}

/**
 * O dono pode tirar `targetId` da sala: só no lobby, só o dono, e não ele mesmo nem o boneco do
 * DEV_SOLO. Quem é tirado pode entrar de novo pelo código (não há contas para barrar).
 */
export function canKick(state: MatchState, senderId: string, targetId: string, rules: LobbyRules): boolean {
  if (state.phase !== "lobby" || senderId !== state.hostId || senderId === targetId) return false;
  return state.players.has(targetId) && !rules.ignoreIds?.has(targetId);
}

/** Passa o comando da sala para outro jogador quando o dono sai (vazio se não sobrou ninguém). */
export function reassignHost(state: MatchState, rules: LobbyRules): void {
  if (state.players.has(state.hostId)) return;
  state.hostId = players(state, rules)[0]?.id ?? "";
}

/**
 * Completa os dois times até o formato da sala com bots. No mapa de 2 lanes cada bot pega um dos
 * papéis que os humanos deixaram (rolesLeftForBots em shared/src/roles.ts) e um herói do papel
 * (`heroForRole`); sem papel, um herói que ninguém do time dele escolheu. O nome é sorteado de
 * BOT_NAMES (botNames.ts), menos o da Solane, que é sempre SOLANE_BOT_NAME. `forcedHero` (DEV_BOT_HERO) vale para todos. Devolve os bots criados.
 */
export function fillWithBots(world: World, rules: LobbyRules, forcedHero?: HeroType, rng = Math.random): Hero[] {
  const { state } = world;
  const created: Hero[] = [];
  let n = 0;
  const missingByTeam = (["blue", "red"] as const).map((team) => Math.max(0, state.teamSize - teamSize(state, team, rules)));
  const names = pickBotNames(missingByTeam[0]! + missingByTeam[1]!, [...state.players.values()].map((h) => h.name), rng);
  let nextName = 0;
  for (const [ti, team] of (["blue", "red"] as const).entries()) {
    const missing = missingByTeam[ti]!;
    const roles = rolesLeftForBots(
      teamRoles(state.teamSize, state.gameMode),
      players(state, rules).filter((h) => h.team === team),
    );
    for (let i = 0; i < missing; i++) {
      const taken = alliedHeroes(state, team);
      const role = roles[i];
      const heroType = forcedHero ?? heroForRole(role, taken, rng);
      let id: string;
      do id = `bot${++n}`;
      while (state.players.has(id));
      // A Solane dos bots é sempre o Balonelson.
      const name = heroType === "princesa" ? SOLANE_BOT_NAME : names[nextName++]!;
      created.push(addBot(world, id, name, team, heroType, role));
    }
  }
  return created;
}

/**
 * Herói do bot para o papel, entre os que o time ainda não tem: um dos comuns do papel ou, com
 * chance BOT.roleSituationalChance (ou sem comum livre), um situacional. Sem papel ou sem nenhum do
 * papel livre, qualquer um livre.
 */
export function heroForRole(role: Role | undefined, taken: ReadonlySet<HeroType>, rng = Math.random): HeroType {
  const pick = (list: readonly HeroType[]) => list[Math.floor(rng() * list.length)]!;
  const free = HERO_TYPES.filter((t) => !taken.has(t));
  if (role) {
    const main = ROLE_HEROES[role].main.filter((t) => !taken.has(t));
    const situational = ROLE_HEROES[role].situational.filter((t) => !taken.has(t));
    if (situational.length > 0 && (main.length === 0 || rng() < BOT.roleSituationalChance)) return pick(situational);
    if (main.length > 0) return pick(main);
  }
  return pick(free.length > 0 ? free : HERO_TYPES);
}

/** Todos prontos, gente suficiente e (na sala de amigos, sem DEV_SOLO) pelo menos um em cada time. */
export function canStart(state: MatchState, rules: LobbyRules): boolean {
  if (state.phase !== "lobby") return false;
  const list = players(state, rules);
  if (list.length === 0 || !list.every((h) => h.ready && h.connected)) return false;
  if (rules.devSolo || rules.mode === "bots") return true;
  if (list.length < LOBBY.minPlayers) return false;
  return list.some((h) => h.team === "blue") && list.some((h) => h.team === "red");
}

/** Passa a usar o mapa da partida (modo e formato) e cria as torres, os monstros e as runas dele. */
export function useMatchMap(world: World): void {
  const { state } = world;
  const map = gameMap(mapForMatch(state.gameMode, state.teamSize));
  world.map = map;
  world.grid = mapGrid(map);
  world.bushes = mapBushes(map);
  state.mapId = map.id;
  state.towers.clear();
  state.monsters.clear();
  state.runes.clear();
  world.towers.clear();
  world.monsters.clear();
  createTowersFromMap(state, map);
  createMonstersFromMap(state, map);
  createRunesFromMap(state, map);
}

/**
 * Começa a partida: usa o mapa da partida, posiciona todo mundo na base, enche HP/mana, dá o ouro
 * inicial e zera o relógio. Na arena, todos começam no nível ARENA.startLevel e sem ouro.
 */
export function startMatch(world: World): void {
  const { state } = world;
  useMatchMap(world);
  state.phase = "playing";
  state.time = 0;
  world.nextWaveAt = WAVE.firstWaveSeconds * 1000;
  world.nextRegenAt = 0;
  const count: Record<Team, number> = { blue: 0, red: 0 };
  state.players.forEach((hero) => {
    const team = hero.team as Team;
    const spawn = spawnPoint(world.map, team);
    const offset = SPAWN_OFFSETS[count[team]++ % SPAWN_OFFSETS.length]!;
    hero.x = spawn.x + offset[0];
    hero.y = spawn.y + offset[1];
    hero.dead = false;
    hero.targetId = "";
    hero.gold = world.map.arena ? 0 : GOLD.start;
    if (world.map.arena) {
      hero.level = ARENA.startLevel;
      hero.xp = 0;
    }
    // Na arena a ultimate começa vazia e carrega brigando; no MOBA fica sempre cheia (vale a recarga).
    hero.ultCharge = world.map.arena ? 0 : 1;
    applyHeroStats(hero, true);
  });
  // Placar da zona zerado (vale também no "jogar de novo").
  state.zoneBlue = 0;
  state.zoneRed = 0;
  state.zoneAt = 0;
  state.zoneTeam = "";
  resetGems(world);
}

/**
 * Jogar de novo: volta a sala para o lobby com o mesmo código. Ficam só os jogadores de `keepIds`
 * (os humanos ainda na sala: os bots e quem saiu no meio somem), cada um com um herói novo do zero
 * (nível, XP, ouro, itens, poções, K/D/A e todos os efeitos) mas com o mesmo nome, time, herói e lane
 * do lobby, e ninguém pronto. Limpa as unidades da partida e devolve um World novo (venenos, elos,
 * estatísticas e o resto do que só o servidor guardava ficam no antigo). Formato, modo e dificuldade
 * continuam.
 */
export function resetToLobby(world: World, keepIds: ReadonlySet<string>, rules: LobbyRules): World {
  const { state } = world;
  const kept = [...state.players.values()].filter((h) => keepIds.has(h.id));
  state.players.clear();
  for (const old of kept) {
    const hero = createHero(old.id, old.name, old.team as Team, old.heroType as HeroType, 0, 0);
    hero.lanePick = old.lanePick;
    hero.connected = old.connected;
    hero.ping = old.ping;
    state.players.set(hero.id, hero);
  }
  state.minions.clear();
  state.towers.clear();
  state.projectiles.clear();
  state.monsters.clear();
  state.runes.clear();
  state.decoys.clear();
  state.gems.clear();
  state.gemCountdownTeam = "";
  state.phase = "lobby";
  state.winner = "";
  state.endReason = "";
  state.time = 0;
  state.killsBlue = 0;
  state.killsRed = 0;
  reassignHost(state, rules);
  // O lobby fica no mapa padrão até a próxima começar (createWorld acerta o mapId).
  return createWorld(state);
}
