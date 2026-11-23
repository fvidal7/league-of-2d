import Phaser from "phaser";
import { LOBBY, ROOM_CODE_LENGTH, normalizeRoomCode } from "@moba/shared";
import { createRoom, describeJoinError, joinRoom, type MatchRoom } from "../net/connection";
import { sfx } from "../audio/sfx";
import { $, mountHtml } from "../ui/dom";
import {
  CONTROL_SCHEME_LABEL,
  isControlScheme,
  loadCameraLock,
  loadControlScheme,
  loadQuickAttack,
  saveCameraLock,
  saveControlScheme,
  saveQuickAttack,
  type ControlScheme,
} from "../input/controls";
import { isTouchMode } from "../input/touch";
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
    const root = mountHtml(
      this,
      `<div class="panel narrow">
        <h1>League of 2D</h1>
        <label for="nome">Seu nome</label>
        <input id="nome" data-name maxlength="${LOBBY.maxNameLength}" autocomplete="off" />
        <div data-controls-box${isTouchMode() ? " hidden" : ""}>
          <label style="margin-top: 12px">Controles</label>
          <div class="controls-options">${(Object.keys(CONTROL_SCHEME_LABEL) as ControlScheme[])
            .map((s) => `<button data-controls="${s}">${CONTROL_SCHEME_LABEL[s]}</button>`)
            .join("")}</div>
          <div class="controls-options" data-quick-box>
            <button data-quick-attack title="Apertar A já ataca andando até o cursor, sem clicar">A ataca no cursor (sem clicar)</button>
          </div>
          <div class="controls-options" data-camera-box>
            <button data-camera-lock title="A câmera acompanha o herói (arrastar solta; Espaço prende de novo; Y liga/desliga na partida)">Câmera presa no herói</button>
          </div>
        </div>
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
      </div>`,
    );
    const nameInput = $<HTMLInputElement>(root, "[data-name]");
    const codeInput = $<HTMLInputElement>(root, "[data-code]");
    const createBtn = $<HTMLButtonElement>(root, "[data-create]");
    const createBotsBtn = $<HTMLButtonElement>(root, "[data-create-bots]");
    const joinBtn = $<HTMLButtonElement>(root, "[data-join]");
    const error = $(root, "[data-error]");

    nameInput.value = loadName();

    const controlButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-controls]")];
    const quickBox = $(root, "[data-quick-box]");
    const quickBtn = $<HTMLButtonElement>(root, "[data-quick-attack]");
    const cameraBox = $(root, "[data-camera-box]");
    const cameraBtn = $<HTMLButtonElement>(root, "[data-camera-lock]");
    // O ataque rápido e a câmera presa só existem no esquema de mouse (no WASD o A anda e a câmera
    // já segue o herói).
    const showControls = (scheme: ControlScheme) => {
      controlButtons.forEach((b) => b.classList.toggle("selected", b.dataset.controls === scheme));
      // `hidden` não basta: o `display: flex` da classe ganha dele.
      quickBox.style.display = scheme === "mouse" ? "" : "none";
      cameraBox.style.display = scheme === "mouse" ? "" : "none";
    };
    const showCamera = (on: boolean) => {
      cameraBtn.classList.toggle("selected", on);
      cameraBtn.textContent = on ? "Câmera presa no herói: ligada" : "Câmera presa no herói: desligada";
    };
    showCamera(loadCameraLock());
    cameraBtn.addEventListener("click", () => {
      const on = !loadCameraLock();
      saveCameraLock(on);
      showCamera(on);
      sfx.play("click");
    });
    const showQuick = (on: boolean) => {
      quickBtn.classList.toggle("selected", on);
      quickBtn.textContent = on ? "A ataca no cursor: ligado" : "A ataca no cursor: desligado";
    };
    showControls(loadControlScheme());
    showQuick(loadQuickAttack());
    quickBtn.addEventListener("click", () => {
      const on = !loadQuickAttack();
      saveQuickAttack(on);
      showQuick(on);
      sfx.play("click");
    });
    controlButtons.forEach((b) =>
      b.addEventListener("click", () => {
        const scheme = b.dataset.controls;
        if (!isControlScheme(scheme)) return;
        saveControlScheme(scheme);
        showControls(scheme);
        sfx.play("click");
      }),
    );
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
