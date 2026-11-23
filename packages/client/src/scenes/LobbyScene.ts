import Phaser from "phaser";
import {
  HEROES,
  HERO_TYPES,
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_LABEL,
  LOBBY,
  MAP_LABEL,
  SKILLS,
  SKILL_NAME,
  SKILL_SLOTS,
  SKILL_UNLOCK_LEVEL,
  gameMap,
  isHeroType,
  lanePicks,
  mapForTeamSize,
  type HeroType,
  type SkillDamageType,
  type SkillSlot,
  type Team,
} from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { forgetRoom, sendCommand, type MatchRoom } from "../net/connection";
import { sfx } from "../audio/sfx";
import { $, copyText, escapeHtml, mountHtml } from "../ui/dom";
import { heroFace, heroSheet, roleIcon, skillIcon } from "../ui/icons";
import { LANE_PICK_LABEL } from "../hud/names";
import { CATEGORY_NAME, HERO_CATEGORY } from "../hud/shopLayout";

const TEAM_LABEL: Record<Team, string> = { blue: "Time azul", red: "Time vermelho" };
/** Formatos que dá para escolher: 1v1 até 4v4 (3v3 e 4v4 no mapa de 2 lanes). */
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
    R: `meteoro que cai ${String(SKILLS.meteoroDelaySeconds).replace(".", ",")} s depois numa área grande`,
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
    Q: `cuspe que atravessa até ${SKILLS.cuspeMaxHeroes} heróis e ${SKILLS.cuspeMaxMinions} minions e envenena por ${SKILLS.cuspePoisonSeconds} s`,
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
  malabarista: {
    role: "À distância, dano contínuo",
    passive: `<b>Ricochete</b> — todo ${SKILLS.ricocheteEvery}º ataque e todo crítico pulam para o inimigo mais perto com ${SKILLS.ricocheteFraction * 100}% do dano (as facas girando em volta dele contam)`,
    Q: `faca que vai ${SKILLS.bumerangueLength} px e volta; o herói pego na ida e na volta leva a volta como crítico`,
    W: `pirueta curta; o próximo ataque sai na hora e alcança +${SKILLS.piruetaRange} px`,
    R: `por ${SKILLS.lequeSeconds} s ataca mais rápido e cada ataque solta ${SKILLS.lequeKnives} facas em inimigos perto do alvo`,
  },
  coruja: {
    role: "Corpo a corpo, assassina",
    passive: `<b>Olhos da noite</b> — vê heróis inimigos escondidos em arbusto a até ${SKILLS.olhosNoiteRadius} px`,
    Q: `avança e para no primeiro inimigo, que fica marcado: o próximo golpe nele fere mais e a cura`,
    W: `voa por ${SKILLS.vooSeconds} s, ${SKILLS.vooSpeedBonus * 100}% mais rápida, guiada como andando, por cima de paredes e água`,
    R: `sobe, some por ${SKILLS.mergulhoSeconds} s e cai no ponto: atordoa no centro e deixa lento em volta`,
  },
  carcereiro: {
    role: "Corpo a corpo, tanque",
    passive: `<b>Grilhões</b> — cada golpe dele num herói põe um grilhão; no ${SKILLS.grilhoesStacks}º o herói fica preso por ${SKILLS.grilhoesRootSeconds} s`,
    Q: `chicotada da corrente num leque à frente (${SKILLS.acoiteRange} px); cura ${SKILLS.acoiteHeal * 100}% do dano causado em heróis`,
    W: `prende a corrente num herói por ${SKILLS.eloSeconds} s; se ele se afastar mais de ${SKILLS.eloBreakRange} px, é puxado de volta e atordoado; senão, fica lento no fim`,
    R: `sentencia um herói: por ${SKILLS.sentencaSeconds} s ele leva +${SKILLS.sentencaDamageBonus * 100}% de dano do time; se morrer, ele se cura e a W volta`,
  },
  guardia: {
    role: "À distância, suporte",
    passive: `<b>Ressaca</b> — inimigo que ela empurra contra parede, água ou torre fica atordoado por ${SKILLS.ressacaStunSeconds} s`,
    Q: `jato d'água em linha que fere inimigos e cura os aliados no caminho; ela também se cura (${Math.round(SKILLS.jatoSelfHealFraction * 100)}%)`,
    W: `bolha num aliado (ou nela): escudo de ${HEROES.guardia.skills.W.damage} que, ao estourar, empurra os inimigos em volta`,
    R: `onda gigante que arrasta os inimigos até o fim (${SKILLS.maremotoLength} px) e os deixa lentos`,
  },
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

/** Com que atributo de item as habilidades do herói crescem (ver SKILL_SCALING). */
const SKILL_TYPE_TEXT: Record<SkillDamageType, string> = {
  fisico: "Habilidades <b>físicas</b>: crescem com o dano dos itens.",
  magico: "Habilidades <b>mágicas</b>: crescem com o poder de habilidade.",
};

/** Detalhe do herói: boneco andando, função, atributos, passiva e Q/W/R com ícone. */
function heroDetail(type: HeroType): string {
  const s = HEROES[type];
  const info = HERO_INFO[type];
  const skills = SKILL_SLOTS.map((slot) => {
    const sk = s.skills[slot];
    const unlock = SKILL_UNLOCK_LEVEL[slot] > 1 ? ` · nível ${SKILL_UNLOCK_LEVEL[slot]}` : "";
    return `<li>
      <img class="skill-icon" src="${skillIcon(type, slot)}" alt="" />
      <div><b><span class="key">${slot}</span> ${SKILL_NAME[type][slot]}</b>
      <small>${sk.cooldownSeconds} s · ${sk.manaCost} mana${unlock}</small>
      <p>${info[slot]}</p></div>
    </li>`;
  });
  const stat = (label: string, value: string | number) => `<span><small>${label}</small>${value}</span>`;
  return `<div class="hero-side">
      <div class="hero-stage"><div class="hero-sprite" style="background-image:url('${heroSheet(type)}')"></div></div>
      <h2>${s.displayName}</h2>
      <span class="hero-class">${roleBadge(type)}${CATEGORY_NAME[HERO_CATEGORY[type]]}</span>
      <span class="role">${info.role}</span>
      <div class="hero-stats">${stat("HP", s.hp)}${stat("Mana", s.mana)}${stat("Dano", s.damage)}${stat("Atq/s", s.attacksPerSecond)}${stat("Alcance", s.range)}${stat("Vel.", s.speed)}</div>
    </div>
    <div class="hero-info">
      ${info.passive ? `<p class="passive">Passiva: ${info.passive}</p>` : ""}
      <p class="passive">${SKILL_TYPE_TEXT[s.skillType]}</p>
      <ul class="hero-skills">${skills.join("")}</ul>
    </div>`;
}

/** Sala antes da partida: código para compartilhar, times, escolha de herói e "Pronto". */
export class LobbyScene extends Phaser.Scene {
  private room!: MatchRoom;
  /** Herói mostrado no detalhe agora (o escolhido, ou o que está sob o mouse). */
  private shownHero = "";
  private hoverHero?: HeroType;

  constructor() {
    super("Lobby");
  }

  init(data: { room: MatchRoom }): void {
    this.room = data.room;
    this.shownHero = "";
    this.hoverHero = undefined;
  }

  create(): void {
    const room = this.room;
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
          ${team("blue")}
          <div class="lobby-center">
            <div class="hero-grid" data-grid>${HERO_TYPES.map(heroPick).join("")}${randomPick()}</div>
            <div class="hero-detail" data-detail></div>
          </div>
          ${team("red")}
        </div>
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
        items.push(
          `<li class="${hero.ready ? "is-ready" : ""}"><img class="face" src="${heroFace(hero.heroType)}" alt="" />
            <div><span><span class="${hero.id === myId ? "me" : ""}">${name}${hero.id === myId ? " (você)" : ""}</span>${host}</span>
            <small>${heroName}${lane} · ${status}</small></div></li>`,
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

    $(root, "[data-map-label]").textContent = `Mapa de ${MAP_LABEL[mapForTeamSize(size)]}`;
    $(root, "[data-mode]").textContent = vsBots ? "· contra bots" : "";
    root.querySelectorAll<HTMLButtonElement>("[data-difficulty]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.difficulty === state.botDifficulty);
      btn.disabled = !isHost;
    });
    this.renderLanes(root, mapForTeamSize(size), me?.lanePick ?? "");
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
