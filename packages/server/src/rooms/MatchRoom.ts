import { Room, type Client } from "colyseus";
import {
  CollisionGrid,
  HEROES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TICK_MS,
  clamp,
  findPath,
  getSpawnPoint,
  laneMap,
  type JoinOptions,
  type Team,
} from "@moba/shared";
import { Hero, MatchState } from "@moba/shared/schema";
import { parseMove } from "../commands";
import { updateMovement, type PathTable } from "../systems/movement";

const usedCodes = new Set<string>();

/** O grid é o mesmo para todas as salas: calculado uma vez. */
const grid = CollisionGrid.fromMap(laneMap);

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
  /** Caminho atual de cada herói (só no servidor). */
  private readonly paths: PathTable = new Map();

  override onCreate(): void {
    // O id da room é o próprio código que os jogadores digitam para entrar.
    this.roomId = generateRoomCode();
    // Até o lobby existir (marco 8), a sala já nasce em partida.
    this.state.phase = "playing";
    this.setPatchRate(TICK_MS);
    this.setSimulationInterval((dtMs) => this.update(dtMs), TICK_MS);

    this.onMessage("move", (client, msg: unknown) => {
      const cmd = parseMove(msg);
      const hero = this.state.players.get(client.sessionId);
      if (!cmd || !hero || hero.dead || this.state.phase !== "playing") return;
      const target = {
        x: clamp(cmd.x, 0, grid.widthPx - 1),
        y: clamp(cmd.y, 0, grid.heightPx - 1),
      };
      const path = findPath(grid, hero, target);
      if (path.length > 0) this.paths.set(client.sessionId, path);
      else this.paths.delete(client.sessionId);
    });

    this.onMessage("stop", (client) => {
      this.paths.delete(client.sessionId);
    });

    console.log(`[sala ${this.roomId}] criada`);
  }

  override onJoin(client: Client, options?: Partial<JoinOptions>): void {
    const team = this.nextTeam();
    const stats = HEROES.cavaleiro;
    const hero = new Hero();
    hero.id = client.sessionId;
    hero.name = sanitizeName(options?.name) || `Jogador ${this.clients.length}`;
    hero.team = team;
    hero.heroType = "cavaleiro";
    hero.hp = hero.maxHp = stats.hp;
    hero.mana = hero.maxMana = stats.mana;
    // Espalha os heróis do mesmo time em volta do spawn para não ficarem empilhados.
    const spawn = getSpawnPoint(laneMap, team);
    const index = [...this.state.players.values()].filter((p) => p.team === team).length;
    const offset = SPAWN_OFFSETS[index % SPAWN_OFFSETS.length]!;
    hero.x = spawn.x + offset[0];
    hero.y = spawn.y + offset[1];
    this.state.players.set(client.sessionId, hero);
    console.log(`[sala ${this.roomId}] ${hero.name} entrou (${client.sessionId}, time ${team})`);
  }

  override onLeave(client: Client): void {
    const hero = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.paths.delete(client.sessionId);
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} saiu`);
  }

  override onDispose(): void {
    usedCodes.delete(this.roomId);
    console.log(`[sala ${this.roomId}] encerrada`);
  }

  private update(dtMs: number): void {
    this.state.time += dtMs;
    updateMovement(this.state, this.paths, dtMs / 1000);
  }

  /** Time com menos jogadores; empate vai para o azul. */
  private nextTeam(): Team {
    let blue = 0;
    let red = 0;
    this.state.players.forEach((p) => (p.team === "blue" ? blue++ : red++));
    return blue <= red ? "blue" : "red";
  }
}

function sanitizeName(name: unknown): string {
  if (typeof name !== "string") return "";
  return name.trim().slice(0, 16);
}
