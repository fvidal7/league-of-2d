import Phaser from "phaser";
import { HEROES, HERO_TYPES, LOBBY, Q_NAME, SKILLS, type HeroType, type Team } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { forgetRoom, sendCommand, type MatchRoom } from "../net/connection";
import { sfx } from "../audio/sfx";
import { $, copyText, escapeHtml, mountHtml } from "../ui/dom";

const TEAM_LABEL: Record<Team, string> = { blue: "Azul", red: "Vermelho" };

/** Textos da tela de escolha: função e descrição da Q de cada herói. */
const HERO_INFO: Record<HeroType, { role: string; q: string }> = {
  cavaleiro: {
    role: "Corpo a corpo, tanque",
    q: `avança ${SKILLS.investidaDistance} px e fere quem atropelar`,
  },
  maga: {
    role: "À distância, dano explosivo",
    q: `bola de fogo que explode em área (raio ${SKILLS.fireballRadius})`,
  },
  arqueiro: {
    role: "À distância, dano contínuo",
    q: `flecha de ${SKILLS.arrowLength} px que atravessa todos`,
  },
};

function heroCard(type: HeroType): string {
  const s = HEROES[type];
  const info = HERO_INFO[type];
  return `<button class="hero-card" data-hero="${type}">
    <strong>${s.displayName}</strong><br />
    <span class="role">${info.role}</span><br />
    HP ${s.hp} · Dano ${s.damage} · Alcance ${s.range}<br />
    Q: <b>${Q_NAME[type]}</b> — ${info.q} (${s.q.cooldownSeconds} s, ${s.q.manaCost} mana)
  </button>`;
}

/** Sala antes da partida: código para compartilhar, times, escolha de herói e "Pronto". */
export class LobbyScene extends Phaser.Scene {
  private room!: MatchRoom;

  constructor() {
    super("Lobby");
  }

  init(data: { room: MatchRoom }): void {
    this.room = data.room;
  }

  create(): void {
    const room = this.room;
    const root = mountHtml(
      this,
      `<div class="panel">
        <div class="code-line">
          <div>Sala <span class="code-value">${escapeHtml(room.roomId)}</span></div>
          <button data-copy>Copiar link</button>
        </div>
        <div class="teams">
          <div class="team blue"><h4>${TEAM_LABEL.blue}</h4><ul data-list="blue"></ul><button data-team="blue">Entrar no azul</button></div>
          <div class="team red"><h4>${TEAM_LABEL.red}</h4><ul data-list="red"></ul><button data-team="red">Entrar no vermelho</button></div>
        </div>
        <h3>Escolha seu herói</h3>
        <div class="heroes">${HERO_TYPES.map(heroCard).join("")}</div>
        <div class="row">
          <button class="primary" data-ready>Pronto</button>
          <button data-leave>Sair</button>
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
    root.querySelectorAll<HTMLButtonElement>("[data-hero]").forEach((btn) =>
      btn.addEventListener("click", () => {
        sfx.play("click");
        sendCommand(room, "lobby:hero", { heroType: btn.dataset.hero! });
      }),
    );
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
    });
    this.render(root, room.state);
  }

  private render(root: HTMLElement, state: MatchState): void {
    if (!state.players) return;
    const myId = this.room.sessionId;
    const me = state.players.get(myId);
    const count: Record<Team, number> = { blue: 0, red: 0 };

    for (const team of ["blue", "red"] as const) {
      const items: string[] = [];
      state.players.forEach((hero) => {
        if (hero.team !== team) return;
        count[team]++;
        const name = escapeHtml(hero.name);
        const heroName = HEROES[hero.heroType as HeroType]?.displayName ?? hero.heroType;
        const status = !hero.connected
          ? `<span class="off">caiu…</span>`
          : hero.ready
            ? `<span class="ok">✔ pronto</span>`
            : `<span class="off">escolhendo</span>`;
        items.push(
          `<li>${hero.id === myId ? `<span class="me">${name} (você)</span>` : name} — ${heroName} ${status}</li>`,
        );
      });
      $(root, `[data-list="${team}"]`).innerHTML = items.join("") || `<li class="off">ninguém ainda</li>`;
    }

    root.querySelectorAll<HTMLButtonElement>("[data-team]").forEach((btn) => {
      const team = btn.dataset.team as Team;
      btn.disabled = !me || me.team === team || count[team] >= LOBBY.maxPerTeam;
    });
    root.querySelectorAll<HTMLButtonElement>("[data-hero]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.hero === me?.heroType);
    });

    const readyBtn = $<HTMLButtonElement>(root, "[data-ready]");
    readyBtn.textContent = me?.ready ? "Cancelar pronto" : "Pronto";
    readyBtn.classList.toggle("ready-on", !!me?.ready);
    readyBtn.classList.toggle("primary", !me?.ready);

    const total = count.blue + count.red;
    const waiting = [...state.players.values()].filter((h) => !h.ready).length;
    let hint = "A partida começa quando todos estiverem prontos.";
    if (count.blue === 0 || count.red === 0) hint = "Precisa de pelo menos 1 jogador em cada time.";
    if (total < LOBBY.minPlayers) hint = "Mande o código para seus amigos: precisa de pelo menos 2 jogadores.";
    if (total >= LOBBY.minPlayers && count.blue > 0 && count.red > 0 && waiting > 0) {
      hint = `Esperando ${waiting} jogador(es) ficar(em) pronto(s).`;
    }
    $(root, "[data-hint]").textContent = hint;
  }
}
