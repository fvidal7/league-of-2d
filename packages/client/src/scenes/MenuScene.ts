import Phaser from "phaser";
import { LOBBY, ROOM_CODE_LENGTH, normalizeRoomCode } from "@moba/shared";
import { createRoom, describeJoinError, joinRoom, type MatchRoom } from "../net/connection";
import { music } from "../audio/music";
import { sfx } from "../audio/sfx";
import { $, mountHtml } from "../ui/dom";
import { SettingsPanel } from "../ui/SettingsPanel";
import { enterRoom } from "./routing";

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

/** Tela inicial: nome, criar sala ou entrar com código. */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super("Menu");
  }

  create(): void {
    // Com o menu na tela: a música dele começa a baixar (toca no primeiro clique) e a da partida vem junto.
    music.play("menu");
    music.preload("match");
    const root = mountHtml(
      this,
      `<div class="panel narrow">
        <h1>League of 2D</h1>
        <label for="nome">Seu nome</label>
        <input id="nome" data-name maxlength="${LOBBY.maxNameLength}" autocomplete="off" />
        <div class="row">
          <button class="primary" data-create title="Sala para jogar com os amigos (as vagas que sobrarem viram bots)">Criar sala</button>
          <button data-create-bots title="Você (e quem entrar pelo código) no time azul contra um time só de bots">Contra bots</button>
        </div>
        <div class="divider">ou entre na sala de um amigo</div>
        <div class="row">
          <input class="code" data-code maxlength="${ROOM_CODE_LENGTH}" placeholder="CÓDIGO" autocomplete="off" />
          <button data-join>Entrar</button>
        </div>
        <p class="error" data-error></p>
        <button class="menu-settings" data-settings>Configurações</button>
      </div>`,
    );
    const nameInput = $<HTMLInputElement>(root, "[data-name]");
    const codeInput = $<HTMLInputElement>(root, "[data-code]");
    const createBtn = $<HTMLButtonElement>(root, "[data-create]");
    const createBotsBtn = $<HTMLButtonElement>(root, "[data-create-bots]");
    const joinBtn = $<HTMLButtonElement>(root, "[data-join]");
    const error = $(root, "[data-error]");

    nameInput.value = loadName();

    // Configurações (som, controles, tela) no lugar do menu enquanto estão abertas.
    const menu = $(root, ".panel");
    const settings = new SettingsPanel(this, { inMatch: false, onClose: () => (menu.hidden = false) });
    $(root, "[data-settings]").addEventListener("click", () => {
      menu.hidden = true;
      settings.setOpen(true);
    });
    // Link compartilhado (?sala=K7QF) já vem com o código preenchido.
    const fromLink = new URLSearchParams(window.location.search).get("sala");
    if (fromLink) codeInput.value = normalizeRoomCode(fromLink);
    (nameInput.value ? (fromLink ? joinBtn : createBtn) : nameInput).focus();

    const busy = (on: boolean) => {
      createBtn.disabled = on;
      joinBtn.disabled = on;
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
      if (e.key === "Enter") (codeInput.value ? join() : void go((name) => createRoom({ name })));
    });
  }
}
