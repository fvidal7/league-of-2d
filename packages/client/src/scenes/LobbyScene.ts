import Phaser from "phaser";
import {
  ARENA,
  ZONE,
  GEMS,
  GAME_MODES,
  GAME_MODE_LABEL,
  HEROES,
  HERO_TYPES,
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_LABEL,
  LOBBY,
  MAP_LABEL,
  SKILL_SLOTS,
  gameMap,
  isHeroType,
  lanePicks,
  mapForMatch,
  mapForTeamSize,
  type ChatLine,
  type HeroType,
  type ServerEvents,
  type Team,
} from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { forgetRoom, sendCommand, type MatchRoom } from "../net/connection";
import { music } from "../audio/music";
import { sfx } from "../audio/sfx";
import { $, copyText, escapeHtml, mountHtml } from "../ui/dom";
import { heroFace, heroSheet, heroSpriteVars, roleIcon } from "../ui/icons";
import { HERO_INFO, passiveHtml, skillHtml } from "../ui/heroInfo";
import { LANE_PICK_LABEL } from "../hud/names";
import { CATEGORY_NAME, HERO_CATEGORY } from "../hud/shopLayout";
import { setMenuNotice } from "./routing";

/** O ✕ de tirar alguém da sala pede um segundo clique dentro deste tempo. */
const KICK_CONFIRM_MS = 3000;

/** Uma linha do chat: nome na cor do time (o próprio em dourado) e o texto. */
function chatLineHtml(line: ChatLine, myId: string): string {
  const who = line.heroId === myId ? "me" : `team-${line.team}`;
  return `<li><b class="${who}">${escapeHtml(line.name)}:</b> ${escapeHtml(line.text)}</li>`;
}

const TEAM_LABEL: Record<Team, string> = { blue: "Time azul", red: "Time vermelho" };
/** Formatos que dá para escolher: 1v1 até 4v4 (3v3 e 4v4 no mapa de 2 lanes). */
const FORMATS = Array.from({ length: LOBBY.maxPerTeam }, (_, i) => i + 1);
/** Explicação curta de cada modo, no botão e embaixo da escolha. */
const MODE_HINT: Record<string, string> = {
  moba: "Lanes, torres e nexus",
  arena: `Mata-mata: ${ARENA.killsToWin} abates ou ${ARENA.durationSeconds / 60} min, nível ${ARENA.startLevel}, ultimate carrega brigando, sem loja`,
  zona: `Dominação: fique sozinho no círculo do meio para somar pontos; ${ZONE.pointsToWin} vencem (ou o maior em ${ARENA.durationSeconds / 60} min). Regras da arena`,
  gemas: `Junte as gemas da mina do meio: com ${GEMS.toWin} e mais que o inimigo, segure por ${GEMS.countdownSeconds} s. Quem morre derruba as dele. Regras da arena`,
};

/** Selo da função (a classe da loja) com o nome dela no texto alternativo. */
function roleBadge(type: HeroType): string {
  const category = HERO_CATEGORY[type];
  return `<img class="role-badge" src="${roleIcon(category)}" alt="${CATEGORY_NAME[category]}" />`;
}

/** Retrato de herói para a grade de escolha, com o selo da função no canto. */
function heroPick(type: HeroType): string {
  const name = HEROES[type].displayName;
  return `<button class="hero-pick" data-hero="${type}" title="${name} · ${CATEGORY_NAME[HERO_CATEGORY[type]]}">
    <span class="hero-face"><img class="face" src="${heroFace(type)}" alt="" />${roleBadge(type)}</span>
    <span>${name}</span>
  </button>`;
}

/** Botão "Aleatório" no fim da grade: o servidor sorteia entre os heróis que nenhum aliado escolheu. */
function randomPick(): string {
  return `<button class="hero-pick random-pick" data-random title="Sorteia um herói que ninguém do seu time escolheu">
    <span class="hero-face"><span class="face random-face">?</span></span>
    <span>Aleatório</span>
  </button>`;
}

/** Detalhe do herói: boneco andando, função, atributos, passiva e Q/W/R com ícone (números do nível 1). */
function heroDetail(type: HeroType): string {
  const s = HEROES[type];
  const hero = { heroType: type, level: 1, items: [] };
  const skills = SKILL_SLOTS.map((slot) => `<li>${skillHtml(hero, slot, { icon: true })}</li>`);
  const stat = (label: string, value: string | number) => `<span><small>${label}</small>${value}</span>`;
  return `<div class="hero-side">
      <div class="hero-stage"><div class="hero-sprite" style="background-image:url('${heroSheet(type)}');${heroSpriteVars(type)}"></div></div>
      <h2>${s.displayName}</h2>
      <span class="hero-class">${roleBadge(type)}${CATEGORY_NAME[HERO_CATEGORY[type]]}</span>
      <span class="role">${HERO_INFO[type].role}</span>
      <div class="hero-stats">${stat("HP", s.hp)}${stat("Mana", s.mana)}${stat("Dano", s.damage)}${stat("Atq/s", s.attacksPerSecond)}${stat("Alcance", s.range)}${stat("Vel.", s.speed)}</div>
    </div>
    <div class="hero-info">
      ${passiveHtml(type)}
      <ul class="hero-skills">${skills.join("")}</ul>
    </div>`;
}

/** Sala antes da partida: código para compartilhar, times, escolha de herói e "Pronto". */
export class LobbyScene extends Phaser.Scene {
  private room!: MatchRoom;
  /** Herói mostrado no detalhe agora (o escolhido, ou o que está sob o mouse). */
  private shownHero = "";
  private hoverHero?: HeroType;
  /** Mensagens do chat na tela (as últimas LOBBY.chatHistory). */
  private chatLines: ChatLine[] = [];
  /** Quando o próprio jogador mandou as últimas mensagens (o mesmo limite do servidor, para avisar). */
  private chatSentAt: number[] = [];
  /** ✕ apertado uma vez: tira esse jogador se apertar de novo antes de `kickArmedUntil`. */
  private kickArmed = "";
  private kickArmedUntil = 0;

  constructor() {
    super("Lobby");
  }

  init(data: { room: MatchRoom }): void {
    this.room = data.room;
    this.shownHero = "";
    this.hoverHero = undefined;
    this.chatLines = [];
    this.chatSentAt = [];
    this.kickArmed = "";
  }

  create(): void {
    const room = this.room;
    music.play("menu");
    const team = (t: Team) =>
      `<div class="team ${t}">
        <h4>${TEAM_LABEL[t]} <span data-count="${t}"></span></h4>
        <ul data-list="${t}"></ul>
        <button data-team="${t}">Entrar no ${TEAM_LABEL[t].toLowerCase()}</button>
      </div>`;
    const root = mountHtml(
      this,
      `<div class="panel lobby">
        <div class="lobby-head">
          <div class="code-line">
            <div>Sala <span class="code-value">${escapeHtml(room.roomId)}</span> <span class="mode-tag" data-mode></span></div>
            <button data-copy>Copiar link</button>
          </div>
          <div class="format">
            <span>Modo</span>
            <div class="format-options">${GAME_MODES.map((m) => `<button data-game-mode="${m}" title="${MODE_HINT[m]}">${GAME_MODE_LABEL[m]}</button>`).join("")}</div>
            <span class="format-map" data-game-mode-label></span>
          </div>
          <div class="format">
            <span>Formato</span>
            <div class="format-options">${FORMATS.map((n) => `<button data-format="${n}" title="Mapa de ${MAP_LABEL[mapForTeamSize(n)]}">${n}v${n}</button>`).join("")}</div>
            <span class="format-map" data-map-label></span>
          </div>
          <div class="format" title="Vale para os bots dos dois times">
            <span>Bots</span>
            <div class="format-options">${BOT_DIFFICULTIES.map((d) => `<button data-difficulty="${d}">${BOT_DIFFICULTY_LABEL[d]}</button>`).join("")}</div>
          </div>
          <div class="format lane-pick" title="Onde você pretende jogar: os bots do seu time se dividem contando com isso">
            <span>Você vai</span>
            <div class="format-options" data-lanes></div>
          </div>
        </div>
        <div class="lobby-body">
          <div class="lobby-side">
            ${team("blue")}
            <div class="lobby-chat">
              <ul class="chat-lines" data-chat-lines><li class="chat-empty">Ninguém falou nada ainda.</li></ul>
              <form class="chat-form" data-chat-form>
                <input data-chat-input maxlength="${LOBBY.chatMaxLength}" placeholder="Mensagem para a sala" autocomplete="off" enterkeyhint="send" />
                <button type="submit">Enviar</button>
              </form>
            </div>
          </div>
          <div class="lobby-center">
            <div class="hero-grid" data-grid>${HERO_TYPES.map(heroPick).join("")}${randomPick()}</div>
            <div class="hero-detail" data-detail></div>
          </div>
          ${team("red")}
        </div>
        <div class="row">
          <button class="primary" data-ready>Pronto</button>
          <button class="quiet" data-leave>Sair</button>
        </div>
        <p class="hint" data-hint></p>
      </div>`,
    );

    const copyBtn = $<HTMLButtonElement>(root, "[data-copy]");
    copyBtn.addEventListener("click", () => {
      const url = `${window.location.origin}${window.location.pathname}?sala=${room.roomId}`;
      sfx.play("click");
      // Se nem o método antigo funcionar, mostra o link no botão para copiar à mão.
      void copyText(url).then((ok) => (copyBtn.textContent = ok ? "Link copiado!" : url));
    });
    root.querySelectorAll<HTMLButtonElement>("[data-team]").forEach((btn) =>
      btn.addEventListener("click", () => {
        sfx.play("click");
        sendCommand(room, "lobby:team", { team: btn.dataset.team as Team });
      }),
    );
    root.querySelectorAll<HTMLButtonElement>("[data-game-mode]").forEach((btn) =>
      btn.addEventListener("click", () => {
        sfx.play("click");
        sendCommand(room, "lobby:gameMode", { gameMode: btn.dataset.gameMode ?? "moba" });
      }),
    );
    root.querySelectorAll<HTMLButtonElement>("[data-format]").forEach((btn) =>
      btn.addEventListener("click", () => {
        sfx.play("click");
        sendCommand(room, "lobby:format", { teamSize: Number(btn.dataset.format) });
      }),
    );
    root.querySelectorAll<HTMLButtonElement>("[data-difficulty]").forEach((btn) =>
      btn.addEventListener("click", () => {
        sfx.play("click");
        sendCommand(room, "lobby:bots", { difficulty: btn.dataset.difficulty! });
      }),
    );
    // Os botões de lane mudam com o mapa do formato: um ouvinte só, no contêiner.
    $(root, "[data-lanes]").addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-lane]");
      if (!btn || btn.disabled) return;
      sfx.play("click");
      sendCommand(room, "lobby:lane", { lane: btn.dataset.lane ?? "" });
    });
    root.querySelectorAll<HTMLButtonElement>("[data-hero]").forEach((btn) => {
      btn.addEventListener("click", () => {
        // Herói de um aliado: cada um só uma vez por time (o servidor recusa também).
        if (btn.classList.contains("ally-taken")) return;
        sfx.play("click");
        sendCommand(room, "lobby:hero", { heroType: btn.dataset.hero! });
      });
      // Passar o mouse mostra o herói no detalhe sem escolher (no toque, tocar já escolhe).
      btn.addEventListener("pointerenter", (e) => {
        if (e.pointerType !== "mouse") return;
        this.hoverHero = btn.dataset.hero as HeroType;
        this.renderDetail(root);
      });
    });
    const randomBtn = $(root, "[data-random]");
    randomBtn.addEventListener("click", () => {
      sfx.play("click");
      sendCommand(room, "lobby:randomHero", {});
    });
    // Sobre o Aleatório, o detalhe volta para o herói escolhido (e mostra o sorteado).
    randomBtn.addEventListener("pointerenter", () => {
      this.hoverHero = undefined;
      this.renderDetail(root);
    });
    $(root, "[data-grid]").addEventListener("pointerleave", () => {
      this.hoverHero = undefined;
      this.renderDetail(root);
    });
    $(root, "[data-ready]").addEventListener("click", () => {
      const me = room.state.players.get(room.sessionId);
      if (!me) return;
      sfx.play(me.ready ? "click" : "ready");
      sendCommand(room, "lobby:ready", { ready: !me.ready });
    });
    $(root, "[data-leave]").addEventListener("click", () => {
      forgetRoom();
      void room.leave();
    });

    // Chat: as últimas mensagens da sala chegam ao entrar; as novas, uma a uma.
    const chatInput = $<HTMLInputElement>(root, "[data-chat-input]");
    $(root, "[data-chat-form]").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;
      const now = Date.now();
      this.chatSentAt = this.chatSentAt.filter((t) => now - t < LOBBY.chatWindowSeconds * 1000);
      if (this.chatSentAt.length >= LOBBY.chatBurst) {
        $(root, "[data-hint]").textContent = "Calma: espere alguns segundos para mandar mais mensagens.";
        return;
      }
      this.chatSentAt.push(now);
      sendCommand(room, "lobby:chat", { text });
      chatInput.value = "";
    });
    const offChat = room.onMessage("chat", (line: ServerEvents["chat"]) => {
      if (line.heroId !== room.sessionId) sfx.play("click");
      this.addChat(root, [line]);
    });
    const offHistory = room.onMessage("chatHistory", (e: ServerEvents["chatHistory"]) => this.addChat(root, e.lines));
    // O dono tirou este jogador: o aviso aparece no menu, para onde a saída leva.
    const offKicked = room.onMessage("kicked", () => setMenuNotice("O dono da sala tirou você da sala."));
    sendCommand(room, "lobby:chatHistory", {});

    // ✕ ao lado de cada jogador (só para o dono): o primeiro clique pede confirmação, o segundo tira.
    root.querySelectorAll<HTMLElement>("[data-list]").forEach((list) =>
      list.addEventListener("click", (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-kick]");
        if (!btn) return;
        const id = btn.dataset.kick!;
        sfx.play("click");
        if (this.kickArmed === id && performance.now() < this.kickArmedUntil) {
          this.kickArmed = "";
          sendCommand(room, "lobby:kick", { id });
        } else {
          this.kickArmed = id;
          this.kickArmedUntil = performance.now() + KICK_CONFIRM_MS;
          // Sem o segundo clique, o botão volta a ser ✕.
          this.time.delayedCall(KICK_CONFIRM_MS, () => this.render(root, room.state));
        }
        this.render(root, room.state);
      }),
    );

    const onState = (state: MatchState) => {
      if (state.phase !== "lobby") {
        this.scene.start("Match", { room });
        return;
      }
      this.render(root, state);
    };
    const onLeave = () => {
      forgetRoom();
      this.scene.start("Menu");
    };
    room.onStateChange(onState);
    room.onLeave(onLeave);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      room.onStateChange.remove(onState);
      room.onLeave.remove(onLeave);
      offChat();
      offHistory();
      offKicked();
    });
    this.render(root, room.state);
  }

  /** Acrescenta mensagens ao chat (sem repetir) e rola até a mais nova. */
  private addChat(root: HTMLElement, lines: readonly ChatLine[]): void {
    const known = new Set(this.chatLines.map((l) => l.id));
    for (const line of lines) if (!known.has(line.id)) this.chatLines.push(line);
    this.chatLines.sort((a, b) => a.id - b.id);
    this.chatLines = this.chatLines.slice(-LOBBY.chatHistory);
    if (this.chatLines.length === 0) return;
    const list = $(root, "[data-chat-lines]");
    list.innerHTML = this.chatLines.map((l) => chatLineHtml(l, this.room.sessionId)).join("");
    list.scrollTop = list.scrollHeight;
  }

  /** Escolha de lane: refeita só quando o mapa do formato muda; o resto é marcar a escolhida. */
  private renderLanes(root: HTMLElement, mapId: string, mine: string): void {
    const box = $(root, "[data-lanes]");
    if (box.dataset.map !== mapId) {
      box.dataset.map = mapId;
      box.innerHTML = lanePicks(gameMap(mapId))
        .map((pick) => `<button data-lane="${pick}">${LANE_PICK_LABEL[pick] ?? pick}</button>`)
        .join("");
    }
    box.querySelectorAll<HTMLButtonElement>("[data-lane]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.lane === mine);
    });
  }

  /** Mostra no detalhe o herói sob o mouse ou, sem ele, o escolhido. */
  private renderDetail(root: HTMLElement): void {
    const mine = this.room.state.players?.get(this.room.sessionId)?.heroType;
    const type = this.hoverHero ?? (isHeroType(mine) ? mine : HERO_TYPES[0]!);
    if (type === this.shownHero) return;
    this.shownHero = type;
    $(root, "[data-detail]").innerHTML = heroDetail(type);
  }

  private render(root: HTMLElement, state: MatchState): void {
    if (!state.players) return;
    const myId = this.room.sessionId;
    const me = state.players.get(myId);
    const count: Record<Team, number> = { blue: 0, red: 0 };
    const size = state.teamSize;
    const isHost = state.hostId === myId;
    // Contra bots: os humanos ficam no azul e o vermelho é só de bots.
    const vsBots = state.mode === "bots";
    const picked: Record<Team, Set<string>> = { blue: new Set(), red: new Set() };

    for (const team of ["blue", "red"] as const) {
      const items: string[] = [];
      state.players.forEach((hero) => {
        if (hero.team !== team) return;
        count[team]++;
        picked[team].add(hero.heroType);
        const name = escapeHtml(hero.name);
        const heroName = HEROES[hero.heroType as HeroType]?.displayName ?? hero.heroType;
        const status = !hero.connected
          ? `<span class="off">caiu…</span>`
          : hero.ready
            ? `<span class="ok">✔ pronto</span>`
            : `<span class="off">escolhendo</span>`;
        const lane = hero.lanePick ? ` · ${LANE_PICK_LABEL[hero.lanePick] ?? hero.lanePick}` : "";
        const host = hero.id === state.hostId ? ` <span class="host" title="Dono da sala">★</span>` : "";
        // O dono pode tirar os outros da sala (segundo clique confirma).
        const armed = this.kickArmed === hero.id && performance.now() < this.kickArmedUntil;
        const kick =
          isHost && hero.id !== myId
            ? `<button class="kick${armed ? " armed" : ""}" data-kick="${escapeHtml(hero.id)}" title="Tirar ${name} da sala">${armed ? "Tirar?" : "✕"}</button>`
            : "";
        items.push(
          `<li class="${hero.ready ? "is-ready" : ""}"><img class="face" src="${heroFace(hero.heroType)}" alt="" />
            <div><span><span class="${hero.id === myId ? "me" : ""}">${name}${hero.id === myId ? " (você)" : ""}</span>${host}</span>
            <small>${heroName}${lane} · ${status}</small></div>${kick}</li>`,
        );
      });
      // Vagas que ninguém ocupou viram bots quando a partida começar.
      for (let i = count[team]; i < size; i++) {
        const label = vsBots && team === "red" ? "Bot" : "Vaga livre";
        items.push(`<li class="slot"><span class="face empty"></span><div>${label}<small>vira bot</small></div></li>`);
      }
      $(root, `[data-list="${team}"]`).innerHTML = items.join("");
      $(root, `[data-count="${team}"]`).textContent = `${count[team]}/${size}`;
    }

    const gameMode = state.gameMode ?? "moba";
    const mapId = mapForMatch(gameMode, size);
    $(root, "[data-game-mode-label]").textContent = MODE_HINT[gameMode] ?? "";
    root.querySelectorAll<HTMLButtonElement>("[data-game-mode]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.gameMode === gameMode);
      btn.disabled = !isHost;
    });
    $(root, "[data-map-label]").textContent = `Mapa de ${MAP_LABEL[mapId]}`;
    $(root, "[data-mode]").textContent = vsBots ? "· contra bots" : "";
    root.querySelectorAll<HTMLButtonElement>("[data-difficulty]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.difficulty === state.botDifficulty);
      btn.disabled = !isHost;
    });
    // Na arena não tem lane nem selva para escolher.
    $(root, ".lane-pick").hidden = gameMap(mapId).arena;
    this.renderLanes(root, mapId, me?.lanePick ?? "");
    root.querySelectorAll<HTMLButtonElement>("[data-format]").forEach((btn) => {
      const n = Number(btn.dataset.format);
      btn.classList.toggle("selected", n === size);
      // Só o dono muda, e não dá para encolher abaixo de quem já está num time.
      btn.disabled = !isHost || n < Math.max(count.blue, count.red);
    });

    root.querySelectorAll<HTMLButtonElement>("[data-team]").forEach((btn) => {
      const team = btn.dataset.team as Team;
      btn.disabled = !me || me.team === team || count[team] >= size;
      btn.hidden = vsBots;
    });
    root.querySelectorAll<HTMLButtonElement>("[data-hero]").forEach((btn) => {
      const type = btn.dataset.hero!;
      btn.classList.toggle("selected", type === me?.heroType);
      // Marquinha do time de quem já escolheu esse herói.
      btn.classList.toggle("taken-blue", picked.blue.has(type));
      btn.classList.toggle("taken-red", picked.red.has(type));
      // Escolhido por um aliado: apagado e sem clique.
      const allyTaken = !!me && type !== me.heroType && picked[me.team as Team]?.has(type);
      btn.classList.toggle("ally-taken", allyTaken);
      btn.setAttribute("aria-disabled", String(allyTaken));
      btn.title = `${HEROES[type as HeroType].displayName} · ${CATEGORY_NAME[HERO_CATEGORY[type as HeroType]]}${allyTaken ? " · já é de um aliado" : ""}`;
    });
    this.renderDetail(root);

    const readyBtn = $<HTMLButtonElement>(root, "[data-ready]");
    readyBtn.textContent = me?.ready ? "Cancelar pronto" : "Pronto";
    readyBtn.classList.toggle("ready-on", !!me?.ready);
    readyBtn.classList.toggle("primary", !me?.ready);

    const total = count.blue + count.red;
    const waiting = [...state.players.values()].filter((h) => !h.ready).length;
    const free = size * 2 - total;
    let hint = "A partida começa quando todos estiverem prontos.";
    if (free > 0) hint += ` As ${free} vaga(s) livre(s) viram bots.`;
    if (count.blue === 0 || count.red === 0) hint = "Precisa de pelo menos 1 jogador em cada time.";
    if (total < LOBBY.minPlayers) hint = "Mande o código para seus amigos: precisa de pelo menos 2 jogadores.";
    if (total >= LOBBY.minPlayers && count.blue > 0 && count.red > 0 && waiting > 0) {
      hint = `Esperando ${waiting} jogador(es) ficar(em) pronto(s).`;
    }
    if (vsBots) {
      hint = waiting > 0 ? "Contra bots: a partida começa quando todos estiverem prontos." : "Começando…";
      if (count.blue < size) hint += " Amigos podem entrar pelo código e jogar no seu time.";
    }
    if (!isHost) hint += " Só o dono da sala (★) muda o formato e a dificuldade dos bots.";
    $(root, "[data-hint]").textContent = hint;
  }
}
