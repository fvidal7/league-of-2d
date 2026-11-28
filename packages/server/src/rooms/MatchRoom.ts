import { CloseCode, Room, type Client } from "colyseus";
import {
  CollisionGrid,
  LEAVER,
  LOBBY,
  ROLE_LABEL,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TICK_MS,
  clamp,
  findPath,
  spawnPoint,
  isHeroType,
  isRoomMode,
  matchSummary,
  xpToNextLevel,
  type JoinOptions,
  type MatchEndReason,
  type MatchLog,
  type MatchSummary,
  type ServerEvents,
  type Team,
} from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import {
  parseAttack,
  parseBuy,
  parseCast,
  parseConsumable,
  parseSell,
  parseLobbyBots,
  parseLobbyKick,
  parseLobbyFormat,
  parseLobbyHero,
  parseLobbyLane,
  parseLobbyGameMode,
  parseLobbyReady,
  parseLobbyTeam,
  parseMove,
  parseMoveDir,
  parsePing,
  parseRtt,
  parseSurrender,
} from "../commands";
import { applyDamage, isValidTarget } from "../systems/damage";
import { heroPath } from "../systems/coruja";
import { createHero } from "../systems/heroLifecycle";
import { grantXp } from "../systems/rewards";
import {
  balancedTeam,
  canKick,
  canStart,
  fillWithBots,
  freeHero,
  hasRoom,
  randomHero,
  reassignHost,
  resetToLobby,
  setHeroType,
  setBotDifficulty,
  setGameMode,
  setLanePick,
  setTeam,
  setTeamSizeFormat,
  startMatch,
  type LobbyRules,
} from "../systems/lobby";
import { simulate } from "../systems/simulate";
import { buyItem, sellItem } from "../systems/shop";
import { buyConsumable, useConsumable } from "../systems/consumables";
import { cancelRecall, startRecall } from "../systems/recall";
import { startAttackMove } from "../systems/attackMove";
import { orderAttack, orderMoveDir } from "../systems/combat";
import { clearCastBuffer, requestCast } from "../systems/castBuffer";
import { acceptPing } from "../systems/pings";
import { paceSummary } from "../systems/pace";
import { noteCommand, noteDrop, noteLeave, noteReconnect, registerHuman } from "../systems/leaver";
import { requestSurrender } from "../systems/surrender";
import { LobbyChat } from "../systems/lobbyChat";
import { createWorld, findUnit, type World } from "../world";
import { formatClock, type ReportContext } from "../reports";
import { MATCHES_DIR, MatchRecorder, appendMatchLog } from "../matchLog";

const usedCodes = new Set<string>();

/**
 * Vagas que sobram no formato da sala (ex.: 3 pessoas num 2v2) viram bots quando a partida começa.
 * Contra bots (modo da sala, escolhido ao criar) os humanos ficam no azul e dá para começar sozinho.
 * Com DEV_SOLO=1, dá para começar sozinho também na sala de amigos (os bots completam os dois
 * times) e valem os atalhos dev:*; com DEV_BOT=0, no lugar dos bots entra um boneco parado no meio do mapa.
 * DEV_BOT_HERO fixa o herói dos bots (cavaleiro, maga, arqueiro, monge ou ninja); sem ele, é sorteado.
 */
const DEV_SOLO = process.env.DEV_SOLO === "1";
const DEV_BOT = process.env.DEV_BOT !== "0";
const DEV_BOT_HERO = isHeroType(process.env.DEV_BOT_HERO) ? process.env.DEV_BOT_HERO : undefined;
/** DEV_SOLO: o Ciclope nasce neste segundo da partida, em vez de MONSTER.firstSpawnSeconds. */
const DEV_MONSTER_SECONDS = DEV_SOLO && process.env.DEV_MONSTER_SECONDS ? Number(process.env.DEV_MONSTER_SECONDS) : NaN;
const DUMMY_ID = "boneco";

/** Eventos que entram no histórico dos relatos (os de dano e efeito são muitos e pouco úteis). */
const RECENT_EVENT_TYPES = new Set(["kill", "towerDown", "levelUp", "monster", "rune", "lateWaves", "baseExposed", "suddenDeath"]);
const RECENT_EVENTS_MAX = 40;
/** Um relato usa o estado de quando o painel abriu se ele tiver no máximo esta idade (ms). */
const REPORT_MARK_MAX_AGE_MS = 10 * 60 * 1000;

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
  /** Trocado por um novo a cada "Jogar de novo" (resetToLobby). */
  private world: World = createWorld(this.state);
  private endHandled = false;
  /** Resumo para a tela de fim (evento `matchEnd`), guardado para quem pedir depois. */
  private summary: MatchSummary | null = null;
  /** Registro da partida (matchLog.ts): linha do tempo e jogadores, gravado no fim. */
  private recorder!: MatchRecorder;
  /** Últimos acontecimentos da partida, para os relatos. */
  private readonly recentEvents: unknown[] = [];
  /** Partida congelada no momento em que cada jogador abriu o painel de relato. */
  private readonly reportMarks = new Map<string, { at: number; context: ReportContext }>();
  /** Chat do lobby (continua de uma partida para a outra no "Jogar de novo"). */
  private readonly chat = new LobbyChat();
  /** Último resumo da morte de cada jogador (vai junto no relato de problema dele). */
  private readonly lastDeathRecaps = new Map<string, unknown>();

  /** Regras do lobby desta sala (modo escolhido ao criar; DEV_SOLO do .env). */
  private rules: LobbyRules = { mode: "amigos", devSolo: DEV_SOLO, ignoreIds: new Set([DUMMY_ID]) };

  override onCreate(options?: Partial<JoinOptions>): void {
    // O id da room é o próprio código que os jogadores digitam para entrar.
    this.roomId = generateRoomCode();
    const mode = isRoomMode(options?.mode) ? options.mode : "amigos";
    this.rules = { ...this.rules, mode };
    this.state.mode = mode;
    this.recorder = new MatchRecorder(this.roomId, mode);
    this.state.phase = "lobby";
    this.setPatchRate(TICK_MS);
    this.setSimulationInterval((dtMs) => this.update(dtMs), TICK_MS);
    this.registerLobbyMessages();
    this.registerMatchMessages();
    console.log(`[sala ${this.roomId}] criada (${mode === "bots" ? "contra bots" : "amigos"})${DEV_SOLO ? " (DEV_SOLO)" : ""}`);
  }

  override onJoin(client: Client, options?: Partial<JoinOptions>): void {
    if (this.state.phase !== "lobby") throw new Error("A partida já começou");
    if (!hasRoom(this.state, this.rules)) throw new Error("A sala está cheia (full)");
    const name = sanitizeName(options?.name) || `Jogador ${this.clients.length}`;
    const team = balancedTeam(this.state, this.rules);
    // Cada herói só uma vez por time: quem entra fica com um livre no time dele.
    const hero = createHero(client.sessionId, name, team, freeHero(this.state, team, undefined, "cavaleiro"), 0, 0);
    this.state.players.set(client.sessionId, hero);
    if (!this.state.hostId) this.state.hostId = client.sessionId;
    console.log(`[sala ${this.roomId}] ${name} entrou (${client.sessionId}, time ${hero.team})`);
  }

  /**
   * Caiu a conexão sem o jogador sair: o herói para e, na partida, um bot assume daqui a
   * LEAVER.botAfterSeconds (leaver.ts) enquanto a sala espera a reconexão.
   */
  override async onDrop(client: Client): Promise<void> {
    const hero = this.state.players.get(client.sessionId);
    const playing = this.state.phase === "playing";
    if (hero) {
      hero.connected = false;
      if (!hero.botControlled) {
        hero.targetId = "";
        this.world.paths.delete(hero.id);
        this.world.steer.delete(hero.id);
        this.world.attackMoves.delete(hero.id);
      }
      if (playing) noteDrop(this.world, hero.id);
    }
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} caiu, aguardando reconexão`);
    try {
      await this.allowReconnection(client, playing ? LEAVER.reconnectSeconds : LOBBY.reconnectSeconds);
    } catch {
      // Não voltou a tempo: o Colyseus chama onLeave em seguida.
    }
  }

  override onReconnect(client: Client): void {
    const hero = this.state.players.get(client.sessionId);
    if (hero) {
      hero.connected = true;
      noteReconnect(this.world, hero.id);
    }
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} reconectou`);
  }

  override onLeave(client: Client): void {
    const hero = this.state.players.get(client.sessionId);
    // Na partida o herói fica com o bot até o fim; no lobby (e depois do fim) ele sai junto.
    if (hero && this.state.phase === "playing") {
      this.recorder.playerLeft(this.world, hero);
      hero.connected = false;
      noteLeave(this.world, hero.id);
      console.log(`[sala ${this.roomId}] ${hero.name} saiu, o bot fica com o herói`);
      return;
    }
    this.state.players.delete(client.sessionId);
    this.chat.forget(client.sessionId);
    this.world.paths.delete(client.sessionId);
    this.world.steer.delete(client.sessionId);
    this.world.heroes.delete(client.sessionId);
    this.world.dashes.delete(client.sessionId);
    this.world.castBuffer.delete(client.sessionId);
    console.log(`[sala ${this.roomId}] ${hero?.name ?? client.sessionId} saiu`);
    reassignHost(this.state, this.rules);
    // Quem saiu podia ser o único que faltava ficar pronto.
    this.tryStart();
  }

  override async onDispose(): Promise<void> {
    usedCodes.delete(this.roomId);
    // Todos os humanos saíram com a partida rolando: grava assim mesmo.
    if (this.state.phase === "playing") {
      this.world.endReason = "abandonada";
      const log = this.finishMatchLog("abandonada");
      if (log) await this.writeMatchLog(log);
    }
    console.log(`[sala ${this.roomId}] encerrada`);
  }

  private registerLobbyMessages(): void {
    // Chat: só no lobby, com o texto limpo e limite de frequência (lobbyChat.ts); vai para todos na sala.
    this.onMessage("lobby:chat", (client, msg: unknown) => {
      const hero = this.lobbyHero(client);
      if (!hero || typeof msg !== "object" || msg === null) return;
      const line = this.chat.post(hero, (msg as { text?: unknown }).text, Date.now());
      if (line) this.broadcast("chat", line satisfies ServerEvents["chat"]);
    });
    this.onMessage("lobby:chatHistory", (client) => {
      client.send("chatHistory", { lines: this.chat.history() } satisfies ServerEvents["chatHistory"]);
    });
    // O dono tira alguém da sala: avisa e desconecta (onLeave tira o herói do lobby).
    this.onMessage("lobby:kick", (client, msg: unknown) => {
      const cmd = parseLobbyKick(msg);
      if (!cmd || !canKick(this.state, client.sessionId, cmd.id, this.rules)) return;
      const target = this.clients.getById(cmd.id);
      const name = this.state.players.get(cmd.id)?.name ?? cmd.id;
      console.log(`[sala ${this.roomId}] o dono tirou ${name} da sala`);
      if (target) {
        target.send("kicked", {} satisfies ServerEvents["kicked"]);
        // Fechamento "consentido": vai direto para onLeave, sem esperar reconexão (o SDK nem tenta).
        target.leave(CloseCode.CONSENTED);
      } else {
        // Caído, esperando reconectar: sai do lobby já.
        this.state.players.delete(cmd.id);
        this.tryStart();
      }
    });
    this.onMessage("lobby:team", (client, msg: unknown) => {
      const cmd = parseLobbyTeam(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setTeam(this.state, hero, cmd.team, this.rules);
    });
    this.onMessage("lobby:hero", (client, msg: unknown) => {
      const cmd = parseLobbyHero(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setHeroType(this.state, hero, cmd.heroType);
    });
    this.onMessage("lobby:randomHero", (client) => {
      const hero = this.lobbyHero(client);
      if (hero) randomHero(this.state, hero);
    });
    this.onMessage("lobby:lane", (client, msg: unknown) => {
      const cmd = parseLobbyLane(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setLanePick(this.state, hero, cmd.lane);
    });
    this.onMessage("lobby:format", (client, msg: unknown) => {
      const cmd = parseLobbyFormat(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setTeamSizeFormat(this.state, hero, cmd.teamSize, this.rules);
    });
    this.onMessage("lobby:bots", (client, msg: unknown) => {
      const cmd = parseLobbyBots(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setBotDifficulty(this.state, hero, cmd.difficulty);
    });
    this.onMessage("lobby:gameMode", (client, msg: unknown) => {
      const cmd = parseLobbyGameMode(msg);
      const hero = this.lobbyHero(client);
      if (cmd && hero) setGameMode(this.state, hero, cmd.gameMode, this.rules);
    });
    this.onMessage("lobby:ready", (client, msg: unknown) => {
      const cmd = parseLobbyReady(msg);
      const hero = this.lobbyHero(client);
      if (!cmd || !hero) return;
      hero.ready = cmd.ready;
      this.tryStart();
    });
  }

  /**
   * Mensagem da partida: qualquer uma conta como comando do jogador (zera o tempo parado e, se um bot
   * estava com o herói, devolve o controle antes de tratar o comando).
   */
  private onCommand(type: string, handler: (client: Client, msg: unknown) => void): void {
    this.onMessage(type, (client, msg: unknown) => {
      if (this.state.phase === "playing") noteCommand(this.world, client.sessionId);
      handler(client, msg);
    });
  }

  private registerMatchMessages(): void {
    this.onCommand("move", (client, msg: unknown) => {
      const cmd = parseMove(msg);
      const hero = this.activeHero(client);
      if (!cmd || !hero) return;
      const target = {
        x: clamp(cmd.x, 0, this.world.grid.widthPx - 1),
        y: clamp(cmd.y, 0, this.world.grid.heightPx - 1),
      };
      hero.targetId = "";
      this.world.steer.delete(hero.id);
      this.world.attackMoves.delete(hero.id);
      const path = heroPath(this.world, hero, target);
      if (path.length > 0) this.world.paths.set(hero.id, path);
      else this.world.paths.delete(hero.id);
    });

    // Joystick ou WASD: a direção apertada substitui caminho e alvo; (0, 0) só para de andar.
    // Vale também morto ou no meio de um deslocamento: soltar a tecla nessa hora não pode se perder,
    // e quem segura a tecla volta a andar assim que puder (o movimento espera).
    this.onCommand("moveDir", (client, msg: unknown) => {
      const cmd = parseMoveDir(msg);
      const hero = this.state.players.get(client.sessionId);
      if (!cmd || !hero || this.state.phase !== "playing") return;
      orderMoveDir(this.world, hero, cmd);
    });

    // Andando pelo joystick/WASD a direção continua; parado, o sistema de combate persegue e bate.
    this.onCommand("attack", (client, msg: unknown) => {
      const cmd = parseAttack(msg);
      const hero = this.activeHero(client);
      if (cmd && hero) orderAttack(this.world, hero, cmd.targetId);
    });

    this.onCommand("attackMove", (client, msg: unknown) => {
      const cmd = parseMove(msg);
      const hero = this.activeHero(client);
      if (!cmd || !hero) return;
      startAttackMove(this.world, hero, {
        x: clamp(cmd.x, 0, this.world.grid.widthPx - 1),
        y: clamp(cmd.y, 0, this.world.grid.heightPx - 1),
      });
    });

    this.onCommand("cast", (client, msg: unknown) => {
      const cmd = parseCast(msg);
      // No meio de um avanço o pedido ainda vale: fica guardado até ele acabar (castBuffer).
      const hero = this.playingHero(client);
      if (!cmd || !hero) return;
      requestCast(this.world, hero, cmd.slot, { x: cmd.x, y: cmd.y });
    });

    // Sinal rápido: vale morto também; só os clientes do time de quem sinalizou recebem.
    this.onCommand("ping", (client, msg: unknown) => {
      const cmd = parsePing(msg);
      const hero = this.state.players.get(client.sessionId);
      if (!cmd || !hero) return;
      const ping = acceptPing(this.world, hero, cmd);
      if (!ping) return;
      for (const other of this.clients) {
        if (this.state.players.get(other.sessionId)?.team === hero.team) other.send("ping", ping);
      }
    });

    // Render-se: abre a votação do time ou vota nela (vale morto também).
    this.onCommand("surrender", (client, msg: unknown) => {
      const cmd = parseSurrender(msg);
      const hero = this.shopper(client);
      if (cmd && hero) requestSurrender(this.world, hero, cmd.yes);
    });

    // Loja: vale também morto (a regra de onde dá para comprar fica no sistema da loja).
    this.onCommand("buy", (client, msg: unknown) => {
      const cmd = parseBuy(msg);
      const hero = this.shopper(client);
      if (cmd && hero) buyItem(this.world, hero, cmd.itemId);
    });
    this.onCommand("sell", (client, msg: unknown) => {
      const cmd = parseSell(msg);
      const hero = this.shopper(client);
      if (cmd && hero) sellItem(this.world, hero, cmd.slot);
    });

    // Medida do atraso (RTT): devolve na hora, só para quem mandou, e guarda o último valor dele para
    // o placar. Não é comando: não tira ninguém de parado.
    this.onMessage("rtt", (client, msg: unknown) => {
      const cmd = parseRtt(msg);
      if (!cmd) return;
      client.send("rtt", { t: cmd.t } satisfies ServerEvents["rtt"]);
      const hero = this.state.players.get(client.sessionId);
      if (hero && cmd.ping > 0 && hero.ping !== cmd.ping) hero.ping = cmd.ping;
    });

    // Jogar de novo (só o dono, na tela de fim): a sala volta para o lobby com o mesmo código.
    this.onMessage("match:again", (client) => {
      if (this.state.phase !== "ended" || client.sessionId !== this.state.hostId) return;
      this.playAgain();
    });

    // Quem chegou à tela de fim sem o resumo (voltou depois do fim) pede de novo.
    this.onMessage("matchEnd:get", (client) => {
      if (this.summary) client.send("matchEnd", this.summary satisfies ServerEvents["matchEnd"]);
    });

    // Painel de relato aberto: guarda a partida como está agora (o relato chega por HTTP depois).
    this.onMessage("report:mark", (client) => {
      const context = this.currentReportContext(client.sessionId);
      if (context) this.reportMarks.set(client.sessionId, { at: Date.now(), context });
    });

    // Voltar para a base: o sistema valida (vivo, sem controle, fora da base) e qualquer ordem depois cancela.
    this.onCommand("recall", (client) => {
      const hero = this.activeHero(client);
      if (hero) startRecall(this.world, hero);
    });
    this.onCommand("buyConsumable", (client, msg: unknown) => {
      const cmd = parseConsumable(msg);
      const hero = this.shopper(client);
      if (cmd && hero) buyConsumable(this.world, hero, cmd.id);
    });
    // Beber não interrompe nada (nem o retorno) e vale até no meio de um avanço; morto o sistema recusa.
    this.onCommand("useConsumable", (client, msg: unknown) => {
      const cmd = parseConsumable(msg);
      const hero = this.shopper(client);
      if (cmd && hero) useConsumable(this.world, hero, cmd.id);
    });

    this.onCommand("stop", (client) => {
      const hero = this.activeHero(client);
      if (!hero) return;
      cancelRecall(hero);
      hero.targetId = "";
      this.world.paths.delete(hero.id);
      this.world.steer.delete(hero.id);
      this.world.attackMoves.delete(hero.id);
      clearCastBuffer(this.world, hero.id);
    });

    if (DEV_SOLO) {
      // Atalho só de desenvolvimento, para testar destruição de torres e fim de partida sem esperar.
      this.onMessage("dev:damage", (client, msg: unknown) => {
        const cmd = parseAttack(msg);
        const target = cmd && findUnit(this.state, cmd.targetId);
        if (target) applyDamage(this.world, target, 1000, client.sessionId, { type: "verdadeiro" });
      });
      // Sobe o próprio herói um nível (testar W e R sem esperar).
      this.onMessage("dev:level", (client) => {
        const hero = this.playingHero(client);
        if (hero) grantXp(hero, xpToNextLevel(hero.level) - hero.xp, this.world);
      });
    }
  }

  /**
   * Volta a sala para o lobby depois do fim: ficam os humanos que ainda estão nela (conectados ou
   * esperando reconectar), sem os bots e sem quem saiu no meio. O registro da partida anterior já foi
   * gravado no fim; aqui começa um registro novo, e o que a sala guardava da partida (relatos, resumos
   * da morte, resumo do fim) é esquecido.
   */
  private playAgain(): void {
    const keep = new Set(this.clients.map((c) => c.sessionId));
    for (const [id, human] of this.world.humans) if (!human.left) keep.add(id);
    this.world = resetToLobby(this.world, keep, this.rules);
    this.recorder = new MatchRecorder(this.roomId, this.rules.mode);
    this.endHandled = false;
    this.summary = null;
    this.recentEvents.length = 0;
    this.reportMarks.clear();
    this.lastDeathRecaps.clear();
    void this.unlock();
    console.log(`[sala ${this.roomId}] de volta ao lobby (jogar de novo) com ${this.state.players.size} jogador(es)`);
  }

  private tryStart(): void {
    if (!canStart(this.state, this.rules)) return;
    const dummy = DEV_SOLO && !DEV_BOT;
    if (!dummy) this.addBots();
    startMatch(this.world);
    this.recorder.start(new Date());
    if (Number.isFinite(DEV_MONSTER_SECONDS)) {
      this.state.monsters.forEach((m) => {
        if (m.kind === "ciclope") m.respawnAt = DEV_MONSTER_SECONDS * 1000;
      });
    }
    if (dummy) this.addDummy();
    // Os jogadores de agora: quem cair ou ficar parado vira bot (leaver.ts).
    for (const client of this.clients) registerHuman(this.world, client.sessionId);
    // Partida em andamento: ninguém novo entra (quem caiu ainda pode reconectar).
    void this.lock();
    console.log(
      `[sala ${this.roomId}] partida (${this.state.gameMode}) começou com ${this.state.players.size} herói(s) no mapa ${this.state.mapId}`,
    );
  }

  private update(dtMs: number): void {
    const world = this.world;
    simulate(world, dtMs);

    for (const event of world.events) {
      if (event.type === "afkWarning") {
        this.clients.getById(event.payload.heroId)?.send("afkWarning", event.payload);
        continue;
      }
      if (event.type === "surrender") {
        // Só o time que vota fica sabendo (o outro vê o fim da partida, se passar).
        for (const other of this.clients) {
          if (this.state.players.get(other.sessionId)?.team === event.payload.team) other.send("surrender", event.payload);
        }
        continue;
      }
      if (event.type === "deathRecap") {
        // Só para quem morreu (bot não tem cliente).
        const { victimId } = event.payload;
        this.clients.getById(victimId)?.send("deathRecap", event.payload);
        this.lastDeathRecaps.set(victimId, { relogio: formatClock(this.state.time), ...event.payload });
        continue;
      }
      this.broadcast(event.type, event.payload);
      this.recorder.observe(event, this.state.time);
      if (RECENT_EVENT_TYPES.has(event.type)) {
        this.recentEvents.push({ relogio: formatClock(this.state.time), tipo: event.type, ...event.payload });
        if (this.recentEvents.length > RECENT_EVENTS_MAX) this.recentEvents.shift();
      }
    }
    world.events.length = 0;

    // A partida pode acabar dentro do tick ou num handler de mensagem; tratamos aqui, uma vez.
    if (this.state.phase === "ended" && !this.endHandled) {
      this.endHandled = true;
      console.log(`[sala ${this.roomId}] fim de partida, vitória do time ${this.state.winner}`);
      const log = this.finishMatchLog(world.endReason || "nexus");
      // A tela de fim sai do mesmo registro que é gravado.
      if (log) {
        this.summary = matchSummary(log);
        this.broadcast("matchEnd", this.summary satisfies ServerEvents["matchEnd"]);
        void this.writeMatchLog(log);
      }
    }
  }

  /** Fecha o registro da partida (uma vez por partida) e escreve o ritmo no log. */
  private finishMatchLog(reason: MatchEndReason): MatchLog | null {
    if (!this.recorder.pending) return null;
    const log = this.recorder.finish(this.world, new Date(), reason);
    console.log(`[sala ${this.roomId}] ritmo: ${paceSummary(log)}`);
    return log;
  }

  /** Grava o registro em MATCHES_DIR. */
  private async writeMatchLog(log: MatchLog): Promise<void> {
    try {
      const file = await appendMatchLog(MATCHES_DIR, log);
      console.log(`[sala ${this.roomId}] registro da partida em ${file}`);
    } catch (err) {
      console.error(`[sala ${this.roomId}] não deu para gravar o registro da partida:`, err);
    }
  }

  /**
   * Contexto para um relato desse jogador: a partida de quando ele abriu o painel (report:mark) ou,
   * sem isso, a de agora. Null se ele não está na sala.
   */
  reportContext(sessionId: string): ReportContext | null {
    const mark = this.reportMarks.get(sessionId);
    this.reportMarks.delete(sessionId);
    if (mark && Date.now() - mark.at <= REPORT_MARK_MAX_AGE_MS) return mark.context;
    return this.currentReportContext(sessionId);
  }

  private currentReportContext(sessionId: string): ReportContext | null {
    const hero = this.state.players.get(sessionId);
    if (!hero) return null;
    return {
      reporter: {
        name: hero.name,
        team: hero.team,
        heroType: hero.heroType,
        level: hero.level,
        dead: hero.dead,
        x: hero.x,
        y: hero.y,
      },
      clock: formatClock(this.state.time),
      phase: this.state.phase,
      recentEvents: [...this.recentEvents],
      lastDeathRecap: this.lastDeathRecaps.get(sessionId) ?? null,
      state: this.state.toJSON(),
    };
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
    const hero = this.playingHero(client);
    return hero && !this.world.dashes.has(hero.id) ? hero : undefined;
  }

  /** Herói vivo do cliente com a partida rolando (pode estar no meio de um avanço). */
  private playingHero(client: Client) {
    const hero = this.state.players.get(client.sessionId);
    if (!hero || hero.dead || this.state.phase !== "playing") return undefined;
    return hero;
  }

  /** DEV_SOLO com DEV_BOT=0: um boneco parado na ponte, no meio do mapa, fora do alcance das torres. */
  private addDummy(): void {
    const team: Team = balancedTeam(this.state, this.rules);
    const spawn = spawnPoint(this.world.map, team);
    const dummy = createHero(DUMMY_ID, "Boneco", team, "cavaleiro", this.world.map.widthPx / 2, spawn.y);
    this.state.players.set(DUMMY_ID, dummy);
  }

  /** Vagas vazias do formato da sala viram bots. */
  private addBots(): void {
    const bots = fillWithBots(this.world, this.rules, DEV_BOT_HERO);
    if (bots.length > 0) {
      const list = bots
        .map((b) => {
          const role = this.world.bots.get(b.id)?.role;
          return `${b.heroType} (${b.team === "blue" ? "azul" : "vermelho"}${role ? `, ${ROLE_LABEL[role]}` : ""})`;
        })
        .join(", ");
      console.log(`[sala ${this.roomId}] bots: ${list}`);
    }
  }
}

function sanitizeName(name: unknown): string {
  if (typeof name !== "string") return "";
  return name.trim().slice(0, LOBBY.maxNameLength);
}
