import Phaser from "phaser";
import {
  HEROES,
  HERO_TYPES,
  LOBBY,
  SKILLS,
  SKILL_NAME,
  SKILL_SLOTS,
  SKILL_UNLOCK_LEVEL,
  type HeroType,
  type SkillSlot,
  type Team,
} from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { forgetRoom, sendCommand, type MatchRoom } from "../net/connection";
import { sfx } from "../audio/sfx";
import { $, copyText, escapeHtml, mountHtml } from "../ui/dom";

const TEAM_LABEL: Record<Team, string> = { blue: "Azul", red: "Vermelho" };
/** Formatos que dá para escolher: 1v1 até 5v5. */
const FORMATS = Array.from({ length: LOBBY.maxPerTeam }, (_, i) => i + 1);

/** Textos da tela de escolha: função e descrição das habilidades de cada herói. */
const HERO_INFO: Record<HeroType, { role: string; passive?: string } & Record<SkillSlot, string>> = {
  cavaleiro: {
    role: "Corpo a corpo, tanque",
    Q: `avança ${SKILLS.investidaDistance} px e fere quem atropelar`,
    W: `escudo que absorve ${HEROES.cavaleiro.skills.W.damage} de dano por ${SKILLS.escudoSeconds} s`,
    R: `golpe em volta que fere e atordoa por ${SKILLS.sismoStunSeconds} s`,
  },
  maga: {
    role: "À distância, dano explosivo",
    Q: `bola de fogo que explode em área (raio ${SKILLS.fireballRadius})`,
    W: `área de gelo que fere e deixa lento por ${SKILLS.geadaSlowSeconds} s`,
    R: `meteoro que cai ${SKILLS.meteoroDelaySeconds} s depois numa área grande`,
  },
  arqueiro: {
    role: "À distância, dano contínuo",
    Q: `flecha de ${SKILLS.arrowLength} px que atravessa todos`,
    W: `salto curto e ataque mais rápido por ${SKILLS.passoHasteSeconds} s`,
    R: `flecha longa que para no primeiro herói e o atordoa`,
  },
  monge: {
    role: "À distância, suporte e cura",
    Q: `cura aliados numa área e fere inimigos nela`,
    W: `escudo de ${HEROES.monge.skills.W.damage} nele e nos aliados próximos por ${SKILLS.bencaoSeconds} s`,
    R: `área por ${SKILLS.santuarioSeconds} s que cura aliados e deixa inimigos lentos`,
  },
  ninja: {
    role: "Corpo a corpo, assassino",
    Q: `shuriken que para no primeiro inimigo`,
    W: `teleporte curto; o próximo ataque causa +${HEROES.ninja.skills.W.damage}`,
    R: `aparece atrás de um herói e fere mais quanto menos vida ele tiver`,
  },
  samurai: {
    role: "Corpo a corpo, lutador",
    Q: `corte em arco à frente que fere todos no alcance`,
    W: `por ${SKILLS.sedeSeconds} s cura ${Math.round(SKILLS.sedeLifesteal * 100)}% do dano que causar`,
    R: `atravessa ${SKILLS.milCortesDistance} px e volta, ferindo na ida e na volta`,
  },
  xama: {
    role: "À distância, controle",
    Q: `raio que salta para mais ${SKILLS.raioJumps} inimigos próximos`,
    W: `raízes numa área: fere e prende por ${SKILLS.raizesRootSeconds} s`,
    R: `tempestade por ${SKILLS.tempestadeSeconds} s: um raio na área a cada ${SKILLS.tempestadePulseMs / 1000} s`,
  },
  princesa: {
    role: "Corpo a corpo, suporte e tanque",
    Q: `onda em volta que deixa lento; escudo maior por herói atingido`,
    W: `luz em linha; se acertar um herói, ela avança até ele e o prende`,
    R: `área com aviso: atordoa no centro e deixa lento no resto`,
  },
  envenenador: {
    role: "À distância, desgaste e anti-cura",
    passive: `<b>Toxina</b> — o cuspe mantém o veneno no alvo; envenenado recebe ${SKILLS.woundHealReduction * 100}% menos cura`,
    Q: `cuspe que para no primeiro inimigo e envenena por ${SKILLS.cuspePoisonSeconds} s`,
    W: `avança, some por ${SKILLS.trocaCamoSeconds} s e deixa a casca, que estoura em veneno`,
    R: `detona o veneno de todos os inimigos envenenados por perto`,
  },
  berserker: {
    role: "Corpo a corpo, lutador",
    passive: `<b>Fúria</b> — quanto menos vida, mais dano e mais rápido ataca`,
    Q: `salta até o ponto e, ao cair, fere e deixa lento em volta`,
    W: `inimigos em volta fogem dele por ${SKILLS.gritoFearSeconds} s; ele fica mais rápido`,
    R: `por ${SKILLS.imortalSeconds} s o HP não cai abaixo de 1`,
  },
};

function heroCard(type: HeroType): string {
  const s = HEROES[type];
  const info = HERO_INFO[type];
  const skills = SKILL_SLOTS.map((slot) => {
    const sk = s.skills[slot];
    const unlock = SKILL_UNLOCK_LEVEL[slot] > 1 ? `, nível ${SKILL_UNLOCK_LEVEL[slot]}` : "";
    return `${slot}: <b>${SKILL_NAME[type][slot]}</b> — ${info[slot]} (${sk.cooldownSeconds} s, ${sk.manaCost} mana${unlock})`;
  });
  return `<button class="hero-card" data-hero="${type}">
    <strong>${s.displayName}</strong><br />
    <span class="role">${info.role}</span><br />
    HP ${s.hp} · Dano ${s.damage} · Alcance ${s.range}<br />
    ${info.passive ? `Passiva: ${info.passive}<br />` : ""}${skills.join("<br />")}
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
        <div class="format">
          <span>Formato</span>
          <div class="format-options">${FORMATS.map((n) => `<button data-format="${n}">${n}v${n}</button>`).join("")}</div>
        </div>
        <div class="teams">
          <div class="team blue"><h4>${TEAM_LABEL.blue} <span data-count="blue"></span></h4><ul data-list="blue"></ul><button data-team="blue">Entrar no azul</button></div>
          <div class="team red"><h4>${TEAM_LABEL.red} <span data-count="red"></span></h4><ul data-list="red"></ul><button data-team="red">Entrar no vermelho</button></div>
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
    root.querySelectorAll<HTMLButtonElement>("[data-format]").forEach((btn) =>
      btn.addEventListener("click", () => {
        sfx.play("click");
        sendCommand(room, "lobby:format", { teamSize: Number(btn.dataset.format) });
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
    const size = state.teamSize;
    const isHost = state.hostId === myId;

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
        const host = hero.id === state.hostId ? ` <span class="host" title="Dono da sala">★</span>` : "";
        items.push(
          `<li>${hero.id === myId ? `<span class="me">${name} (você)</span>` : name}${host} — ${heroName} ${status}</li>`,
        );
      });
      // Vagas que ninguém ocupou viram bots quando a partida começar.
      for (let i = count[team]; i < size; i++) items.push(`<li class="slot">vaga livre · bot</li>`);
      $(root, `[data-list="${team}"]`).innerHTML = items.join("");
      $(root, `[data-count="${team}"]`).textContent = `${count[team]}/${size}`;
    }

    root.querySelectorAll<HTMLButtonElement>("[data-format]").forEach((btn) => {
      const n = Number(btn.dataset.format);
      btn.classList.toggle("selected", n === size);
      // Só o dono muda, e não dá para encolher abaixo de quem já está num time.
      btn.disabled = !isHost || n < Math.max(count.blue, count.red);
    });

    root.querySelectorAll<HTMLButtonElement>("[data-team]").forEach((btn) => {
      const team = btn.dataset.team as Team;
      btn.disabled = !me || me.team === team || count[team] >= size;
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
    const free = size * 2 - total;
    let hint = "A partida começa quando todos estiverem prontos.";
    if (free > 0) hint += ` As ${free} vaga(s) livre(s) viram bots.`;
    if (count.blue === 0 || count.red === 0) hint = "Precisa de pelo menos 1 jogador em cada time.";
    if (total < LOBBY.minPlayers) hint = "Mande o código para seus amigos: precisa de pelo menos 2 jogadores.";
    if (total >= LOBBY.minPlayers && count.blue > 0 && count.red > 0 && waiting > 0) {
      hint = `Esperando ${waiting} jogador(es) ficar(em) pronto(s).`;
    }
    if (!isHost) hint += " Só o dono da sala (★) muda o formato.";
    $(root, "[data-hint]").textContent = hint;
  }
}
