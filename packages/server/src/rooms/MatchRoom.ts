import { Room, type Client } from "colyseus";
import {
  CollisionGrid,
  HERO_TYPES,
  LOBBY,
  MAP_WIDTH_TILES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TILE_SIZE,
  TICK_MS,
  clamp,
  findPath,
  getSpawnPoint,
  isHeroType,
  laneMap,
  type HeroType,
  type JoinOptions,
  type Team,
} from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import {
  parseAttack,
  parseBuy,
  parseCast,
  parseSell,
  parseLobbyHero,
  parseLobbyReady,
  parseLobbyTeam,
  parseMove,
} from "../commands";
import { applyDamage, isValidTarget } from "../systems/damage";
import { addBot } from "../systems/heroBot";
import { createHero } from "../systems/heroLifecycle";
import { balancedTeam, canStart, setHeroType, setTeam, startMatch, type LobbyRules } from "../systems/lobby";
import { simulate } from "../systems/simulate";
import { buyItem, sellItem } from "../systems/shop";
import { castSkill } from "../systems/skills";
import { createTowersFromMap } from "../systems/structures";
import { gameGrid } from "../grid";
import { createWorld, findUnit, type World } from "../world";

const usedCodes = new Set<string>();

/** O grid (mapa + estruturas) é o mesmo para todas as salas: calculado uma vez. */
const grid = gameGrid;

/**
 * Com DEV_SOLO=1, dá para começar sozinho e a partida ganha um oponente no outro time:
 * um bot que joga (padrão) ou, com DEV_BOT=0, um boneco parado no meio do mapa.
 * DEV_BOT_HERO escolhe o herói do bot (cavaleiro, maga, arqueiro, monge ou ninja); sem ele, é sorteado.
 */
const DEV_SOLO = process.env.DEV_SOLO === "1";
const DEV_BOT = process.env.DEV_BOT !== "0";
const DEV_BOT_HERO = process.env.DEV_BOT_HERO;
const DUMMY_ID = "boneco";
const BOT_ID = "bot";
const RULES: LobbyRules = { devSolo: DEV_SOLO, ignoreIds: new Set([DUMMY_ID, BOT_ID]) };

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
  override maxClients = LOBBY.maxPerTeam * 2;
  override state = new MatchState();
  private readonly world: World = createWorld(this.state, grid);
  private endHandled = false;

  override onCreate(): void {
    // O id da room é o próprio código que os jogadores digitam para entrar.
    this.roomId = generateRoomCode();
    this.state.phase = "lobby";
    createTowersFromMap(this.state);
    this.setPatchRate(TICK_MS);
    this.setSimulationInterval((dtMs) => this.update(dtMs), TICK_MS);
    this.registerLobbyMessages();
    this.registerMatchMessages();
    console.log(`[sala ${this.roomId}] criada${DEV_SOLO ? " (DEV_SOLO)" : ""}`);
  }

  override onJoin(client: Client, options?: Partial<JoinOptions>): void {
    if (this.state.phase !== "lobby") throw new Error("A partida já começou");
    const name = sanitizeName(options?.name) || `Jogador ${this.clients.length}`;
    const hero = createHero(client.sessionId, name, balancedTeam(this.state, RULES), "cavaleiro", 0, 0);
    this.state.players.set(client.sessionId, hero);
    console.log(`[sala ${this.roomId}] ${name} entrou (${client.sessionId}, time ${hero.team})`);
  }

  /** Caiu a conexão sem o jogador sair: o herói espera um pouco, parado. */
  override async onDrop(client: Client): Promise<void> {
    const hero = this.state.players.get(client.sessionId);
    if (hero) {
      hero.connected = false;
      hero.targetId = "";
      this.world.paths.delete(hero.id);
    }
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} caiu, aguardando reconexão`);
    try {
      await this.allowReconnection(client, LOBBY.reconnectSeconds);
    } catch {
      // Não voltou a tempo: o Colyseus chama onLeave em seguida.
    }
  }

  override onReconnect(client: Client): void {
    const hero = this.state.players.get(client.sessionId);
    if (hero) hero.connected = true;
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} reconectou`);
  }

  override onLeave(client: Client): void {
    const hero = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.world.paths.delete(client.sessionId);
    this.world.heroes.delete(client.sessionId);
    this.world.dashes.delete(client.sessionId);
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} saiu`);
    // Quem saiu podia ser o único que faltava ficar pronto.
    this.tryStart();
  }

  override onDispose(): void {
    usedCodes.delete(this.roomId);
    console.log(`[sala ${this.roomId}] encerrada`);
  }

  private registerLobbyMessages(): void {
    this.onMessage("lobby:team", (client, msg: unknown) => {
      const cmd = parseLobbyTeam(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setTeam(this.state, hero, cmd.team, RULES);
    });
    this.onMessage("lobby:hero", (client, msg: unknown) => {
      const cmd = parseLobbyHero(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setHeroType(hero, cmd.heroType);
    });
    this.onMessage("lobby:ready", (client, msg: unknown) => {
      const cmd = parseLobbyReady(msg);
      const hero = this.lobbyHero(client);
      if (!cmd || !hero) return;
      hero.ready = cmd.ready;
      this.tryStart();
    });
  }

  private registerMatchMessages(): void {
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

    this.onMessage("cast", (client, msg: unknown) => {
      const cmd = parseCast(msg);
      const hero = this.activeHero(client);
      if (!cmd || !hero) return;
      castSkill(this.world, hero, cmd.slot, { x: cmd.x, y: cmd.y });
    });

    // Loja: vale também morto (a regra de onde dá para comprar fica no sistema da loja).
    this.onMessage("buy", (client, msg: unknown) => {
      const cmd = parseBuy(msg);
      const hero = this.shopper(client);
      if (cmd && hero) buyItem(this.world, hero, cmd.itemId);
    });
    this.onMessage("sell", (client, msg: unknown) => {
      const cmd = parseSell(msg);
      const hero = this.shopper(client);
      if (cmd && hero) sellItem(this.world, hero, cmd.slot);
    });

    this.onMessage("stop", (client) => {
      const hero = this.activeHero(client);
      if (!hero) return;
      hero.targetId = "";
      this.world.paths.delete(hero.id);
    });

    if (DEV_SOLO) {
      // Atalho só de desenvolvimento, para testar destruição de torres e fim de partida sem esperar.
      this.onMessage("dev:damage", (client, msg: unknown) => {
        const cmd = parseAttack(msg);
        const target = cmd && findUnit(this.state, cmd.targetId);
        if (target) applyDamage(this.world, target, 1000, client.sessionId);
      });
    }
  }

  private tryStart(): void {
    if (!canStart(this.state, RULES)) return;
    startMatch(this.world);
    if (DEV_SOLO) this.addSoloOpponent();
    // Partida em andamento: ninguém novo entra (quem caiu ainda pode reconectar).
    void this.lock();
    console.log(`[sala ${this.roomId}] partida começou com ${this.state.players.size} herói(s)`);
  }

  private update(dtMs: number): void {
    const world = this.world;
    simulate(world, dtMs);

    for (const event of world.events) this.broadcast(event.type, event.payload);
    world.events.length = 0;

    // A partida pode acabar dentro do tick ou num handler de mensagem; tratamos aqui, uma vez.
    if (this.state.phase === "ended" && !this.endHandled) {
      this.endHandled = true;
      console.log(`[sala ${this.roomId}] fim de partida, vitória do time ${this.state.winner}`);
    }
  }

  /** Herói do cliente, se ele puder mexer no lobby agora. */
  private lobbyHero(client: Client) {
    if (this.state.phase !== "lobby") return undefined;
    return this.state.players.get(client.sessionId);
  }

  /** Herói do cliente durante a partida, vivo ou morto (para a loja). */
  private shopper(client: Client) {
    if (this.state.phase !== "playing") return undefined;
    return this.state.players.get(client.sessionId);
  }

  /** Herói do cliente, se ele puder agir agora (vivo, partida rolando e não no meio de uma investida). */
  private activeHero(client: Client) {
    const hero = this.state.players.get(client.sessionId);
    if (!hero || hero.dead || this.state.phase !== "playing" || this.world.dashes.has(hero.id)) return undefined;
    return hero;
  }

  /** Oponente do modo solo, no time com menos jogadores (o outro time, quando se joga sozinho). */
  private addSoloOpponent(): void {
    const team: Team = balancedTeam(this.state, RULES);
    if (DEV_BOT) {
      const heroType: HeroType = isHeroType(DEV_BOT_HERO)
        ? DEV_BOT_HERO
        : HERO_TYPES[Math.floor(Math.random() * HERO_TYPES.length)]!;
      addBot(this.world, BOT_ID, "Bot", team, heroType);
      console.log(`[sala ${this.roomId}] bot ${heroType} no time ${team === "blue" ? "azul" : "vermelho"}`);
      return;
    }
    // Parado na ponte, no meio do mapa, fora do alcance das torres dos dois times.
    const spawn = getSpawnPoint(laneMap, team);
    const dummy = createHero(DUMMY_ID, "Boneco", team, "cavaleiro", (MAP_WIDTH_TILES / 2) * TILE_SIZE, spawn.y);
    this.state.players.set(DUMMY_ID, dummy);
  }
}

function sanitizeName(name: unknown): string {
  if (typeof name !== "string") return "";
  return name.trim().slice(0, LOBBY.maxNameLength);
}
