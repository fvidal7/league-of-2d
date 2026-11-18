import { Room, type Client } from "colyseus";
import {
  HEROES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TICK_MS,
  TILE_SIZE,
  MAP_HEIGHT_TILES,
  MAP_WIDTH_TILES,
  type JoinOptions,
  type Team,
} from "@moba/shared";
import { Hero, MatchState } from "@moba/shared/schema";

const usedCodes = new Set<string>();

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

  override onCreate(): void {
    // O id da room é o próprio código que os jogadores digitam para entrar.
    this.roomId = generateRoomCode();
    this.setPatchRate(TICK_MS);
    this.setSimulationInterval((dtMs) => this.update(dtMs), TICK_MS);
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
    // Posição provisória perto da base do time; o mapa de verdade chega no marco 2.
    hero.x = (team === "blue" ? 8 : MAP_WIDTH_TILES - 8) * TILE_SIZE;
    hero.y = (MAP_HEIGHT_TILES / 2) * TILE_SIZE;
    this.state.players.set(client.sessionId, hero);
    console.log(`[sala ${this.roomId}] ${hero.name} entrou (${client.sessionId}, time ${team})`);
  }

  override onLeave(client: Client): void {
    const hero = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} saiu`);
  }

  override onDispose(): void {
    usedCodes.delete(this.roomId);
    console.log(`[sala ${this.roomId}] encerrada`);
  }

  private update(dtMs: number): void {
    this.state.time += dtMs;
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
