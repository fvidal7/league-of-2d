import Phaser from "phaser";
import { LOBBY, ROOM_CODE_LENGTH, normalizeRoomCode } from "@moba/shared";
import { createRoom, describeJoinError, joinRoom, type MatchRoom } from "../net/connection";
import { music } from "../audio/music";
import { sfx } from "../audio/sfx";
import { MenuBackdrop } from "../gfx/menuBackdrop";
import { $, escapeHtml, mountHtml } from "../ui/dom";
import { CreditsPanel, HowToPlayPanel } from "../ui/MenuPanels";
import { SettingsPanel } from "../ui/SettingsPanel";
import { GAME_VERSION } from "../version";
import { enterRoom, takeMenuNotice } from "./routing";

const NAME_KEY = "moba:nome";

function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // sem storage: tudo bem, só não lembra o nome
  }
}

/**
 * Tela inicial: o mapa passando ao fundo e, por cima, o nome do jogador e os botões Jogar com amigos
 * (criar sala ou entrar com código), Contra bots, Como jogar, Configurações e Créditos.
 */
export class MenuScene extends Phaser.Scene {
  private backdrop?: MenuBackdrop;

  constructor() {
    super("Menu");
  }

  create(): void {
    // Com o menu na tela: a música dele começa a baixar (toca no primeiro clique) e a da partida vem junto.
    music.play("menu");
    music.preload("match");
    this.backdrop = new MenuBackdrop(this);

    const root = mountHtml(
      this,
      `<div class="menu-shade"></div>
      <div class="panel narrow main-menu">
        <h1 class="menu-logo">League of 2D</h1>
        <p class="beta-tag" title="Versão do jogo">beta ${escapeHtml(GAME_VERSION)}</p>
        <label for="nome">Seu nome</label>
        <input id="nome" data-name maxlength="${LOBBY.maxNameLength}" autocomplete="off" />
        <div class="menu-buttons" data-home>
          <button class="primary" data-friends title="Criar uma sala para os amigos ou entrar com o código de uma">Jogar com amigos</button>
          <button data-create-bots title="Você (e quem entrar pelo código) no time azul contra um time só de bots">Contra bots</button>
          <button data-how>Como jogar</button>
          <button data-settings>Configurações</button>
          <button data-credits>Créditos</button>
        </div>
        <div class="menu-friends" data-friends-box hidden>
          <button class="primary" data-create title="As vagas que sobrarem viram bots">Criar sala</button>
          <div class="divider">ou entre na sala de um amigo</div>
          <div class="row">
            <input class="code" data-code maxlength="${ROOM_CODE_LENGTH}" placeholder="CÓDIGO" autocomplete="off" />
            <button data-join>Entrar</button>
          </div>
          <button class="menu-back" data-back>Voltar</button>
        </div>
        <p class="error" data-error></p>
      </div>`,
    );
    const menu = $(root, ".main-menu");
    const home = $(root, "[data-home]");
    const friends = $(root, "[data-friends-box]");
    const nameInput = $<HTMLInputElement>(root, "[data-name]");
    const codeInput = $<HTMLInputElement>(root, "[data-code]");
    const createBtn = $<HTMLButtonElement>(root, "[data-create]");
    const createBotsBtn = $<HTMLButtonElement>(root, "[data-create-bots]");
    const joinBtn = $<HTMLButtonElement>(root, "[data-join]");
    const error = $(root, "[data-error]");

    nameInput.value = loadName();

    // Jogar com amigos troca os botões pelo criar/entrar; Voltar desfaz.
    const showFriends = (on: boolean) => {
      home.hidden = on;
      friends.hidden = !on;
      error.textContent = "";
    };
    $(root, "[data-friends]").addEventListener("click", () => {
      sfx.play("click");
      showFriends(true);
      (nameInput.value.trim() ? createBtn : nameInput).focus();
    });
    $(root, "[data-back]").addEventListener("click", () => {
      sfx.play("click");
      showFriends(false);
    });

    // Como jogar, Configurações e Créditos abrem no lugar do menu.
    const back = () => (menu.hidden = false);
    const howTo = new HowToPlayPanel(this, back);
    const credits = new CreditsPanel(this, back);
    const settings = new SettingsPanel(this, { inMatch: false, onClose: back });
    const open = (panel: { setOpen(open: boolean): void }) => {
      menu.hidden = true;
      panel.setOpen(true);
    };
    $(root, "[data-how]").addEventListener("click", () => open(howTo));
    $(root, "[data-settings]").addEventListener("click", () => open(settings));
    $(root, "[data-credits]").addEventListener("click", () => open(credits));
    this.input.keyboard?.on("keydown-ESC", () => {
      if (howTo.open) howTo.setOpen(false);
      else if (credits.open) credits.setOpen(false);
      else if (!friends.hidden) showFriends(false);
    });

    // Link compartilhado (?sala=K7QF): já abre o entrar com o código preenchido.
    const fromLink = new URLSearchParams(window.location.search).get("sala");
    if (fromLink) {
      codeInput.value = normalizeRoomCode(fromLink);
      showFriends(true);
    }
    (nameInput.value ? (fromLink ? joinBtn : $(root, "[data-friends]")) : nameInput).focus();
    // Aviso de quem chegou aqui sem querer (o dono tirou da sala). Depois do link, que limpa o erro.
    error.textContent = takeMenuNotice();

    const busy = (on: boolean) => {
      for (const b of [createBtn, createBotsBtn, joinBtn]) b.disabled = on;
    };
    const go = async (action: (name: string) => Promise<MatchRoom>) => {
      const name = nameInput.value.trim();
      if (!name) {
        error.textContent = "Digite seu nome.";
        nameInput.focus();
        return;
      }
      saveName(name);
      sfx.play("click");
      error.textContent = "";
      busy(true);
      try {
        const room = await action(name);
        enterRoom(this, room);
      } catch (err) {
        console.error(err);
        error.textContent = describeJoinError(err);
        busy(false);
      }
    };

    createBtn.addEventListener("click", () => void go((name) => createRoom({ name, mode: "amigos" })));
    createBotsBtn.addEventListener("click", () => void go((name) => createRoom({ name, mode: "bots" })));
    const join = () => {
      const code = normalizeRoomCode(codeInput.value);
      if (code.length !== ROOM_CODE_LENGTH) {
        error.textContent = `O código tem ${ROOM_CODE_LENGTH} caracteres.`;
        codeInput.focus();
        return;
      }
      void go((name) => joinRoom(code, { name }));
    };
    joinBtn.addEventListener("click", join);
    codeInput.addEventListener("keydown", (e) => e.key === "Enter" && join());
    nameInput.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      // Enter no nome: entra com o código, se já houver um; senão abre o Jogar com amigos.
      if (!friends.hidden && codeInput.value) join();
      else if (friends.hidden) showFriends(true);
      else void go((name) => createRoom({ name, mode: "amigos" }));
    });
  }

  override update(_time: number, delta: number): void {
    this.backdrop?.update(delta);
  }
}
