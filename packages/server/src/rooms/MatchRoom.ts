import { Room, type Client } from "colyseus";
import {
  CollisionGrid,
  MAP_WIDTH_TILES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TILE_SIZE,
  TICK_MS,
  clamp,
  findPath,
  getSpawnPoint,
  isHeroType,
  isTeam,
  laneMap,
  type JoinOptions,
  type Team,
} from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { parseAttack, parseMove } from "../commands";
import { updateHeroCombat } from "../systems/combat";
import { applyDamage, isValidTarget } from "../systems/damage";
import { createHero, updateRegen, updateRespawn } from "../systems/heroLifecycle";
import { updateMovement } from "../systems/movement";
import { updateProjectiles } from "../systems/projectiles";
import { createTowersFromMap } from "../systems/structures";
import { updateTowers } from "../systems/towerAI";
import { createWorld, findUnit, type World } from "../world";

const usedCodes = new Set<string>();

/** O grid é o mesmo para todas as salas: calculado uma vez. */
const grid = CollisionGrid.fromMap(laneMap);

/** Com DEV_SOLO=1, a sala ganha um herói boneco no time vermelho para testar sozinho. */
const DEV_SOLO = process.env.DEV_SOLO === "1";
const DUMMY_ID = "boneco";

/** Deslocamento de cada herói do time em relação ao ponto de spawn (até 5 por time). */
const SPAWN_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [40, -40],
  [40, 40],
  [0, -80],
  [0, 80],
];

function generateRoomCode(): string {
  for (;;) {
    let code = "";
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!usedCodes.has(code)) {
      usedCodes.add(code);
      return code;
    }
  }
}

export class MatchRoom extends Room<{ state: MatchState }> {
  override maxClients = 10;
  override state = new MatchState();
  private readonly world: World = createWorld(this.state, grid);
  private endHandled = false;

  override onCreate(): void {
    // O id da room é o próprio código que os jogadores digitam para entrar.
    this.roomId = generateRoomCode();
    // Até o lobby existir (marco 8), a sala já nasce em partida.
    this.state.phase = "playing";
    this.setPatchRate(TICK_MS);
    this.setSimulationInterval((dtMs) => this.update(dtMs), TICK_MS);

    this.onMessage("move", (client, msg: unknown) => {
      const cmd = parseMove(msg);
      const hero = this.activeHero(client);
      if (!cmd || !hero) return;
      const target = {
        x: clamp(cmd.x, 0, grid.widthPx - 1),
        y: clamp(cmd.y, 0, grid.heightPx - 1),
      };
      hero.targetId = "";
      const path = findPath(grid, hero, target);
      if (path.length > 0) this.world.paths.set(hero.id, path);
      else this.world.paths.delete(hero.id);
    });

    this.onMessage("attack", (client, msg: unknown) => {
      const cmd = parseAttack(msg);
      const hero = this.activeHero(client);
      if (!cmd || !hero) return;
      const target = findUnit(this.state, cmd.targetId);
      if (!isValidTarget(this.state, hero, target)) return;
      // O sistema de combate cuida de perseguir e atacar.
      hero.targetId = target.id;
      this.world.paths.delete(hero.id);
    });

    this.onMessage("stop", (client) => {
      const hero = this.activeHero(client);
      if (!hero) return;
      hero.targetId = "";
      this.world.paths.delete(hero.id);
    });

    createTowersFromMap(this.state);

    if (DEV_SOLO) {
      this.addDummy();
      // Atalho só de desenvolvimento, para testar destruição de torres e fim de partida sem esperar.
      this.onMessage("dev:damage", (client, msg: unknown) => {
        const cmd = parseAttack(msg);
        const target = cmd && findUnit(this.state, cmd.targetId);
        if (target) applyDamage(this.world, target, 1000, client.sessionId);
      });
    }
    console.log(`[sala ${this.roomId}] criada${DEV_SOLO ? " (DEV_SOLO)" : ""}`);
  }

  override onJoin(client: Client, options?: Partial<JoinOptions>): void {
    const team = isTeam(options?.team) ? options.team : this.nextTeam();
    // Espalha os heróis do mesmo time em volta do spawn para não ficarem empilhados.
    const spawn = getSpawnPoint(laneMap, team);
    const index = [...this.state.players.values()].filter((p) => p.team === team).length;
    const offset = SPAWN_OFFSETS[index % SPAWN_OFFSETS.length]!;
    const heroType = isHeroType(options?.heroType) ? options.heroType : "cavaleiro";
    const name = sanitizeName(options?.name) || `Jogador ${this.clients.length}`;
    const hero = createHero(client.sessionId, name, team, heroType, spawn.x + offset[0], spawn.y + offset[1]);
    this.state.players.set(client.sessionId, hero);
    console.log(`[sala ${this.roomId}] ${name} entrou (${client.sessionId}, ${heroType}, time ${team})`);
  }

  override onLeave(client: Client): void {
    const hero = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.world.paths.delete(client.sessionId);
    this.world.heroes.delete(client.sessionId);
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} saiu`);
  }

  override onDispose(): void {
    usedCodes.delete(this.roomId);
    console.log(`[sala ${this.roomId}] encerrada`);
  }

  private update(dtMs: number): void {
    const world = this.world;
    if (this.state.phase === "playing") {
      const dt = dtMs / 1000;
      this.state.time += dtMs;
      updateRespawn(world);
      updateHeroCombat(world);
      updateTowers(world);
      updateMovement(this.state, world.paths, dt);
      updateProjectiles(world, dt);
      updateRegen(world);
    }

    for (const event of world.events) this.broadcast(event.type, event.payload);
    world.events.length = 0;

    // A partida pode acabar dentro do tick ou num handler de mensagem; tratamos aqui, uma vez.
    if (this.state.phase === "ended" && !this.endHandled) {
      this.endHandled = true;
      // Ninguém novo entra numa sala encerrada.
      void this.lock();
      console.log(`[sala ${this.roomId}] fim de partida, vitória do time ${this.state.winner}`);
    }
  }

  /** Herói do cliente, se ele puder agir agora. */
  private activeHero(client: Client) {
    const hero = this.state.players.get(client.sessionId);
    if (!hero || hero.dead || this.state.phase !== "playing") return undefined;
    return hero;
  }

  private addDummy(): void {
    // Parado na ponte, no meio do mapa, fora do alcance das torres dos dois times.
    const spawn = getSpawnPoint(laneMap, "red");
    const dummy = createHero(DUMMY_ID, "Boneco", "red", "cavaleiro", (MAP_WIDTH_TILES / 2) * TILE_SIZE, spawn.y);
    this.state.players.set(DUMMY_ID, dummy);
  }

  /** Time com menos jogadores; empate vai para o azul. O boneco não conta. */
  private nextTeam(): Team {
    let blue = 0;
    let red = 0;
    this.state.players.forEach((p) => {
      if (p.id === DUMMY_ID) return;
      if (p.team === "blue") blue++;
      else red++;
    });
    return blue <= red ? "blue" : "red";
  }
}

function sanitizeName(name: unknown): string {
  if (typeof name !== "string") return "";
  return name.trim().slice(0, 16);
}
