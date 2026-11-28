import Phaser from "phaser";
import {
  ARENA,
  MONSTER,
  RUNE,
  SKILL_SLOTS,
  SKILL_UNLOCK_LEVEL,
  WAVE,
  PING_LABEL,
  isPingKind,
  isRuneKind,
  canUseShop,
  ZONE,
  GEMS,
  arenaTimeLeftMs,
  gemCountdownSeconds,
  teamGems,
  zoneScore,
  gameMap,
  skillName,
  type RuneKind,
  type ServerEvents,
  type GameMap,
} from "@moba/shared";
import { music } from "../audio/music";
import { sfx } from "../audio/sfx";
import type { CameraController } from "../camera/CameraController";
import { recentErrors } from "../debug/errorLog";
import { NEXUS_FALL_EVENT, NEXUS_FALL_MS } from "../entities/structureFx";
import { EndScreen } from "../hud/EndScreen";
import { DeathRecapPanel } from "../hud/DeathRecapPanel";
import { GameMenu } from "../hud/GameMenu";
import { SurrenderPanel } from "../hud/SurrenderPanel";
import { KillFeed } from "../hud/KillFeed";
import { Minimap } from "../hud/Minimap";
import { MINIMAP_FRAME_OUT, minimapRect } from "../hud/minimapLayout";
import { LANE_NAME, clock, destroyedWord, multiKillName, pingColor, towerName, unitName } from "../hud/names";
import { PlayerPanel } from "../hud/PlayerPanel";
import { QuickBuy } from "../hud/QuickBuy";
import { ReportPanel } from "../hud/ReportPanel";
import { Scoreboard } from "../hud/Scoreboard";
import { ShopPanel } from "../hud/ShopPanel";
import { safeAreaInsets } from "../hud/safeArea";
import { TouchControls } from "../hud/TouchControls";
import { resizePanel, TextButton, woodPanel } from "../hud/uiKit";
import { TOUCH_ITEMS_HEIGHT, TOUCH_STATUS_WIDTH, TouchStatus } from "../hud/TouchStatus";
import { isTouchMode, onTouchMode, TOUCH_EVENTS } from "../input/touch";
import { PING_EVENT } from "../input/pingInput";
import type { MatchRoom } from "../net/connection";
import type { RttMeter } from "../net/rtt";
import type { MatchScene } from "./MatchScene";
import { UI_FONT } from "../theme";
import { CAMERA_LOCK_EVENT } from "../input/controls";
import { livingAllies, SPECTATE_EVENT } from "../camera/spectate";
import { ControlsPanel, countMatchPlayed, loadMatchesPlayed } from "../hud/ControlsPanel";
import { HudTip } from "../hud/HudTip";
import { HeroSheetPanel } from "../hud/HeroSheetPanel";
import { SettingsPanel } from "../ui/SettingsPanel";
import { getSettings, onSettingsChange } from "../settings";

/** Evento do jogo para mostrar um aviso curto no HUD (ex.: "Sem mana"). Args: texto, ms visível (0 = fixo). */
export const HUD_NOTICE = "hud:notice";

/** Nome de cada runa para o jogador (o id "cura" regenera; o "escudo" reduz o dano). */
export const RUNE_NAME: Record<RuneKind, string> = {
  velocidade: "velocidade",
  cura: "regeneração",
  escudo: "proteção",
};

/** O que cada runa faz para o time que capturou. */
const RUNE_EFFECT: Record<RuneKind, string> = {
  velocidade: `+${Math.round(RUNE.speedBonus * 100)}% de velocidade`,
  cura: `${Math.round(RUNE.regenFraction * 100)}% de HP e mana por segundo`,
  escudo: `${Math.round(RUNE.damageReduction * 100)}% menos dano recebido`,
};

/** Barra do placar no topo: no toque, menor (só o placar e o relógio). */
const TOP_BAR = { width: 360, height: 64 };
const TOP_BAR_TOUCH = { width: 160, height: 50 };

/** HUD numa cena própria, com câmera sem zoom, por cima da partida. */
export class HudScene extends Phaser.Scene {
  /** Mapa da partida (o da sala). */
  private get map(): GameMap {
    return gameMap(this.room.state.mapId ?? "");
  }

  private room!: MatchRoom;
  private camera!: CameraController;
  private topBar!: Phaser.GameObjects.NineSlice;
  private score!: Phaser.GameObjects.Text;
  private clockText!: Phaser.GameObjects.Text;
  /** Modo gemas: "Seu time vence em 12", embaixo do placar, enquanto a contagem corre. */
  private gemCountdown!: Phaser.GameObjects.Text;
  private lastGemCountdownTeam = "";
  /** Atraso medido (ms), no canto de baixo à direita da barra do placar. */
  private pingText!: Phaser.GameObjects.Text;
  private rtt!: RttMeter;
  /** "F1: controles" no canto de cima, até o jogador terminar a primeira partida. */
  private controlsHint!: Phaser.GameObjects.Text;
  private controlsPanel!: ControlsPanel;
  private settingsPanel!: SettingsPanel;
  private panel!: PlayerPanel;
  private feed!: KillFeed;
  private minimap!: Minimap;
  private scoreboard!: Scoreboard;
  private shop!: ShopPanel;
  private report!: ReportPanel;
  private reportButton!: TextButton;
  private notice!: Phaser.GameObjects.Text;
  private noticeTween?: Phaser.Tweens.Tween;
  /** Aviso importante na tela até este horário (this.time.now); um comum que chegar antes espera. */
  private importantNoticeUntil = 0;
  private queuedNotice?: { msg: string; holdMs: number };
  private shade!: Phaser.GameObjects.Rectangle;
  private death!: Phaser.GameObjects.Text;
  private recap!: DeathRecapPanel;
  /** Estava morto no quadro anterior (o resumo da morte some quando renasce). */
  private wasDead = false;
  /** Tela de fim (HTML) e se o resumo já foi pedido de novo ao servidor. */
  private endScreen!: EndScreen;
  private summaryAsked = false;
  private tabKey?: Phaser.Input.Keyboard.Key;
  private touch!: TouchControls;
  /** No toque, no lugar do painel grande: quadro compacto perto do minimapa e itens embaixo. */
  private touchStatus!: TouchStatus;
  /** Ficha do herói do toque (tocar no retrato do quadro). */
  private heroSheet!: HeroSheetPanel;
  private quickBuy!: QuickBuy;
  /** Celular em pé: pede para girar (o mapa é largo e baixo). */
  private rotateShade!: Phaser.GameObjects.Rectangle;
  private rotateText!: Phaser.GameObjects.Text;
  private killedBy = "";
  private endPlayed = false;
  /** Zona: quem dominava no último quadro (para avisar só na troca). */
  private lastZoneControl = "";
  /** O nexus caiu: a tela de fim espera as explosões até aqui (`performance.now()`). */
  private endHoldUntil = 0;
  /** Menu da partida (Esc) e votação para se render. */
  private gameMenu!: GameMenu;
  private surrender!: SurrenderPanel;

  constructor() {
    super("Hud");
  }

  init(data: { room: MatchRoom; camera: CameraController; rtt: RttMeter }): void {
    this.room = data.room;
    this.camera = data.camera;
    this.rtt = data.rtt;
    this.killedBy = "";
    this.wasDead = false;
    this.endPlayed = false;
    this.summaryAsked = false;
    this.endHoldUntil = 0;
    this.importantNoticeUntil = 0;
    this.queuedNotice = undefined;
  }

  create(): void {
    const text = (size: number, color = "#ffffff") =>
      this.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: "center" }).setStroke("#000000", 4);

    // Topo: placar de abates e relógio.
    this.topBar = woodPanel(this, TOP_BAR.width, TOP_BAR.height, 2);
    this.score = text(22).setOrigin(0.5, 0);
    this.clockText = text(14, "#c9d4e8").setOrigin(0.5, 0);
    this.gemCountdown = text(20).setOrigin(0.5, 0).setVisible(false);
    this.pingText = text(11).setOrigin(1, 1).setStroke("#000000", 3);
    this.controlsHint = text(12, "#9aa7bd").setOrigin(0, 0).setText("F1: controles");

    // Dicas do PC: passar o mouse em Q/W/R, no retrato e nos itens do painel.
    this.panel = new PlayerPanel(this, new HudTip(this));
    this.feed = new KillFeed(this);
    this.minimap = new Minimap(this, this.room, this.camera);
    // Ancorado pela base: aviso de várias linhas cresce para cima, sem cobrir o painel de baixo.
    this.notice = text(18, "#ffd84a").setOrigin(0.5, 1).setAlpha(0);

    // Sobreposições: morte e fim de partida escurecem a tela.
    this.shade = this.add.rectangle(0, 0, 10, 10, 0x000000, 0.5).setOrigin(0).setVisible(false);
    this.death = text(30, "#ff6b6b").setOrigin(0.5).setVisible(false);
    this.recap = new DeathRecapPanel(this);
    this.scoreboard = new Scoreboard(
      this,
      () => {
        this.touch.boardOpen = false;
        sfx.play("click");
      },
      // Morto, tocar num aliado vivo leva a câmera até ele (e fecha o placar do toque).
      (id) => {
        this.game.events.emit(SPECTATE_EVENT, id);
        this.touch.boardOpen = false;
      },
    );
    this.endScreen = new EndScreen(
      this,
      () => {
        sfx.play("click");
        // Sair da sala faz a cena da partida voltar ao menu.
        void this.room.leave();
      },
      () => {
        sfx.play("click");
        // A sala volta para o lobby e a cena da partida vai junto (MatchScene).
        this.room.send("match:again");
      },
    );

    this.heroSheet = new HeroSheetPanel(this);
    this.touchStatus = new TouchStatus(this, () => this.heroSheet.toggle());
    // Compra rápida: o próximo item da lista do herói, sem abrir a loja (a loja valida e avisa).
    this.quickBuy = new QuickBuy(this, (pick) => this.shop.purchase(pick.id));
    this.touch = new TouchControls(this);
    this.shop = new ShopPanel(this, this.room, (msg) => this.showNotice(msg));
    this.report = new ReportPanel(this, this.room, () => this.clientInfo(), (msg) => this.showNotice(msg, 1200));
    this.surrender = new SurrenderPanel(this, this.room);
    this.controlsPanel = new ControlsPanel(this);
    this.settingsPanel = new SettingsPanel(this, { inMatch: true });
    this.gameMenu = new GameMenu(
      this,
      this.room,
      this.surrender,
      () => this.controlsPanel.setOpen(true),
      () => this.settingsPanel.setOpen(true),
    );
    // Embaixo do placar: discreto, mas sempre à mão (também no fim da partida).
    this.reportButton = new TextButton(this, "Relatar problema · F8", 12, () => this.report.toggle());
    // Interativo para engolir os toques: com o aviso na tela, nada chega no mapa nem nos botões.
    this.rotateShade = this.add.rectangle(0, 0, 10, 10, 0x05080f, 0.92).setOrigin(0).setVisible(false).setInteractive().setDepth(100);
    this.rotateText = text(20).setText("Gire o celular\npara jogar deitado").setOrigin(0.5).setVisible(false).setDepth(101);
    const applyTouchMode = () => {
      const touch = isTouchMode();
      this.touch.setVisible(touch);
      this.touchStatus.setVisible(touch);
      if (!touch) this.heroSheet.setOpen(false);
      // No toque: sem painel grande, sem textos de ajuda; o relato fica no menu "···".
      this.panel.container.setVisible(!touch && this.room.state.phase !== "ended");
      this.controlsHint.setVisible(this.showControlsHint());
      this.reportButton.setVisible(!touch).setText("Relatar problema · F8");
      this.layout();
    };
    applyTouchMode();
    const offTouchMode = onTouchMode(applyTouchMode);

    this.tabKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.TAB, true);
    this.input.keyboard?.on("keydown-I", () => this.toggleShop());
    // Esc: desiste da mira; senão fecha o que estiver aberto (loja, relato); senão abre o menu da partida.
    this.input.keyboard?.on("keydown-ESC", () => {
      if ((this.scene.get("Match") as MatchScene).cancelAim()) return;
      if (this.shop.open || this.report.open || this.controlsPanel.open || this.heroSheet.open || this.settingsPanel.open) {
        this.shop.setOpen(false);
        this.report.setOpen(false);
        this.controlsPanel.setOpen(false);
        this.settingsPanel.setOpen(false);
        this.heroSheet.setOpen(false);
        return;
      }
      if (this.room.state.phase === "playing" || this.gameMenu.open) this.gameMenu.toggle();
    });
    this.input.keyboard?.on("keydown-F8", () => this.report.toggle());
    // F1: os controles do esquema em uso (sem abrir a ajuda do navegador).
    this.input.keyboard?.addCapture(Phaser.Input.Keyboard.KeyCodes.F1);
    this.input.keyboard?.on("keydown-F1", () => this.controlsPanel.toggle());
    const onCameraLock = (on: boolean) => this.showNotice(on ? "Câmera presa no herói" : "Câmera solta", 1200);
    this.game.events.on(CAMERA_LOCK_EVENT, onCameraLock);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(CAMERA_LOCK_EVENT, onCameraLock));
    this.input.keyboard?.on("keydown-M", () => {
      const muted = sfx.toggleMute();
      this.showNotice(muted ? "Som desligado" : "Som ligado");
    });

    const onNotice = (msg: string, holdMs?: number) => this.showNotice(msg, holdMs);
    const onShop = () => this.toggleShop();
    const onReport = () => this.report.toggle();
    const onMenu = () => this.gameMenu.toggle();
    const onPing = (ping: ServerEvents["ping"]) => this.onPing(ping);
    const onNexusFall = () => (this.endHoldUntil = performance.now() + NEXUS_FALL_MS);
    this.game.events.on(PING_EVENT, onPing);
    this.game.events.on(NEXUS_FALL_EVENT, onNexusFall);
    this.game.events.on(HUD_NOTICE, onNotice);
    this.game.events.on(TOUCH_EVENTS.shop, onShop);
    this.game.events.on(TOUCH_EVENTS.report, onReport);
    this.game.events.on(TOUCH_EVENTS.menu, onMenu);
    const offs = [
      offTouchMode,
      () => this.game.events.off(HUD_NOTICE, onNotice),
      () => this.game.events.off(PING_EVENT, onPing),
      () => this.game.events.off(NEXUS_FALL_EVENT, onNexusFall),
      () => this.game.events.off(TOUCH_EVENTS.shop, onShop),
      () => this.game.events.off(TOUCH_EVENTS.report, onReport),
      () => this.game.events.off(TOUCH_EVENTS.menu, onMenu),
      this.room.onMessage("kill", (e: ServerEvents["kill"]) => this.onKill(e)),
      this.room.onMessage("matchEnd", (e: ServerEvents["matchEnd"]) => this.endScreen.setSummary(e)),
      this.room.onMessage("deathRecap", (e: ServerEvents["deathRecap"]) => {
        const team = this.room.state.players.get(this.room.sessionId)?.team ?? "";
        this.recap.set(e, this.room.state, team);
      }),
      this.room.onMessage("towerDown", (e: ServerEvents["towerDown"]) => this.onTowerDown(e)),
      this.room.onMessage("levelUp", (e: ServerEvents["levelUp"]) => this.onLevelUp(e)),
      this.room.onMessage("monster", (e: ServerEvents["monster"]) => this.onMonster(e)),
      this.room.onMessage("rune", (e: ServerEvents["rune"]) => this.onRune(e)),
      this.room.onMessage("lateWaves", () => this.onLateWaves()),
      this.room.onMessage("baseExposed", (e: ServerEvents["baseExposed"]) => this.onBaseExposed(e)),
      this.room.onMessage("afkWarning", (e: ServerEvents["afkWarning"]) =>
        this.showNotice(`Você vai virar bot em ${e.seconds} s\nMande qualquer comando para continuar jogando`, 4000, true),
      ),
      this.room.onMessage("botTakeover", (e: ServerEvents["botTakeover"]) => this.onBotTakeover(e)),
      this.room.onMessage("surrender", (e: ServerEvents["surrender"]) => {
        const myTeam = this.room.state.players.get(this.room.sessionId)?.team ?? "";
        const msg = this.surrender.onEvent(e, myTeam, (id) => this.room.state.players.get(id)?.name ?? "Alguém");
        if (msg) this.showNotice(msg, 2500);
      }),
      this.room.onMessage("suddenDeath", () => this.onSuddenDeath()),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((off) => off()));

    // Configurações que valem na hora: tamanho do HUD, ping e dicas.
    const offSettings = onSettingsChange((_, changed) => {
      if (changed.includes("hudScale")) this.applyHudScale();
      if (changed.includes("firstMatchTips")) this.controlsHint.setVisible(this.showControlsHint());
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offSettings);

    this.applyHudScale();
    if (this.room.state.gameMode === "zona") this.showNotice(`Zona: fique sozinho no círculo do meio\n${ZONE.pointsToWin} pontos vencem`, 3000);
    else if (this.room.state.gameMode === "gemas")
      this.showNotice(`Gemas: junte ${GEMS.toWin} gemas da mina do meio\ne segure por ${GEMS.countdownSeconds} s`, 3000);
    else if (this.map.arena) this.showNotice(`Arena: ${ARENA.killsToWin} abates vencem`, 2500);
    // O ScaleManager é do jogo inteiro: sem desligar, a próxima partida redimensionaria os objetos
    // desta cena já destruídos.
    const onResize = () => this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, onResize));
  }

  override update(time: number): void {
    const state = this.room.state;
    if (!state.players) return;

    const arena = this.map.arena;
    // Na arena o placar mostra até quanto vai e o relógio conta para baixo (zerado = morte súbita).
    // Na zona, o placar é dos pontos da zona.
    // No modo gemas, o placar é das gemas que cada time leva agora.
    const zone = state.gameMode === "zona";
    const gems = state.gameMode === "gemas";
    const blue = zone ? Math.floor(zoneScore(state, "blue", state.time)) : gems ? teamGems(state.players.values(), "blue") : state.killsBlue;
    const red = zone ? Math.floor(zoneScore(state, "red", state.time)) : gems ? teamGems(state.players.values(), "red") : state.killsRed;
    const goalValue = zone ? ZONE.pointsToWin : gems ? GEMS.toWin : ARENA.killsToWin;
    const goal = arena && !this.touch.visible ? `  ·  ${gems ? "gemas, " : ""}até ${goalValue}` : "";
    this.score.setText((this.touch.visible ? `${blue} × ${red}` : `Azul ${blue}  ×  ${red} Vermelho`) + goal);
    if (zone) this.watchZone(state.zoneTeam);
    if (gems) this.watchGemCountdown();
    const left = arenaTimeLeftMs(state.time, state.gameMode);
    const suddenDeath = state.phase === "playing" && blue === red;
    this.clockText.setText(!arena ? clock(state.time) : left > 0 || !suddenDeath ? clock(left) : "Morte súbita");
    const rtt = Math.round(this.rtt.ms);
    this.pingText.setText(rtt > 0 && getSettings().showPing ? `${rtt} ms` : "").setColor(pingColor(rtt));
    this.feed.update(time);
    this.minimap.update(time);
    if (this.queuedNotice && this.time.now >= this.importantNoticeUntil) {
      const { msg, holdMs } = this.queuedNotice;
      this.queuedNotice = undefined;
      this.showNotice(msg, holdMs);
    }

    const me = state.players.get(this.room.sessionId);
    if (!me) return;
    const map = this.map;
    this.panel.update(me, state.time, map);
    this.touchStatus.update(me, state.time, map);
    this.heroSheet.update(me);
    this.shop.update(me);
    this.quickBuy.update(me, state.phase === "playing" && canUseShop(map, me) && !this.shop.open);
    this.touch.setShopOpen(this.shop.open);
    this.touch.update(me, state.time, map);

    this.surrender.update(state.time, state.phase === "ended");
    this.gameMenu.update(state.time);
    if (state.phase === "ended") {
      const won = state.winner === me.team;
      this.gameMenu.setOpen(false);
      if (performance.now() < this.endHoldUntil) {
        // O nexus está explodindo (a câmera foi até ele): a tela de fim vem depois.
        this.shop.setOpen(false);
        this.settingsPanel.setOpen(false);
        this.controlsPanel.setOpen(false);
        this.heroSheet.setOpen(false);
        this.shade.setVisible(false);
        this.death.setVisible(false);
        this.recap.update(false, "", 0);
        this.scoreboard.setVisible(false);
        this.endScreen.setVisible(false);
        this.touch.setVisible(false);
        return;
      }
      if (!this.endPlayed) {
        this.endPlayed = true;
        // Terminou uma partida: o "F1: controles" do canto não aparece mais nas próximas.
        countMatchPlayed();
        this.controlsHint.setVisible(false);
        this.controlsPanel.setOpen(false);
        this.settingsPanel.setOpen(false);
        music.stop();
        sfx.play(won ? "victory" : "defeat");
        this.noticeTween?.stop();
        this.notice.setAlpha(0);
      }
      this.shade.setVisible(true);
      this.death.setVisible(false);
      this.recap.update(false, "", 0);
      // Só a tela de fim: o painel de baixo, a compra rápida, o minimapa e os controles do toque somem.
      this.touch.setVisible(false);
      this.touchStatus.setVisible(false);
      this.panel.container.setVisible(false);
      this.heroSheet.setOpen(false);
      this.minimap.setVisible(false);
      this.shop.setOpen(false);
      this.scoreboard.setVisible(false);
      this.endScreen.setVisible(true);
      this.endScreen.update(won, this.room.sessionId, state.hostId === this.room.sessionId);
      // Voltou depois do fim (o `matchEnd` foi antes de ele chegar): pede o resumo uma vez.
      if (!this.endScreen.hasSummary && !this.summaryAsked) {
        this.summaryAsked = true;
        this.room.send("matchEnd:get");
      }
      return;
    }

    const tabHeld = !!this.tabKey?.isDown;
    const showBoard = tabHeld || this.touch.boardOpen;

    if (me.dead) {
      const left = Math.max(0, Math.ceil((me.respawnAt - state.time) / 1000));
      // Com aliado vivo: como levar a câmera até eles.
      const allies = livingAllies(state.players.values(), me.id, me.team).length > 0;
      const watch = allies ? (this.touch.visible ? "Placar: toque num aliado para vê-lo" : "Espaço: ver os aliados") : "";
      // Resumo da morte por cima (some com a loja ou o placar abertos, que ficam no mesmo lugar).
      this.recap.update(!this.shop.open && !showBoard, this.killedBy, left, watch);
      const by = this.killedBy ? `Abatido por ${this.killedBy}\n` : "";
      this.death.setText(`Você morreu\n${by}Renasce em ${left} s${watch ? `\n${watch}` : ""}`).setVisible(!this.recap.shown);
      this.shade.setVisible(true);
    } else {
      // Só ao renascer: o resumo chega antes do patch que marca a morte.
      if (this.wasDead) this.recap.clear();
      this.death.setVisible(false);
      this.shade.setVisible(false);
    }
    this.wasDead = me.dead;

    this.scoreboard.setClosable(this.touch.boardOpen && !tabHeld);
    this.scoreboard.setVisible(showBoard);
    if (showBoard) this.scoreboard.update(state, this.room.sessionId);
  }

  private onKill(e: ServerEvents["kill"]): void {
    const state = this.room.state;
    const killer = unitName(state, e.killerId);
    const victim = unitName(state, e.victimId);
    const multi = multiKillName(e.multi);
    // Assistências: "A abateu B (+C, D)", com os nomes na cor do time.
    const helpers: [string, string][] = [];
    e.assistIds.forEach((id, i) => {
      const helper = unitName(state, id);
      helpers.push([i === 0 ? " (+" : ", ", ""], [helper.name, helper.team]);
    });
    if (helpers.length > 0) helpers.push([")", ""]);
    this.feed.push([
      [killer.name, killer.team],
      [" abateu ", ""],
      [victim.name, victim.team],
      ...helpers,
      ...(multi ? ([[` (${multi.toLowerCase()})`, ""]] as [string, string][]) : []),
    ]);
    if (e.bounty > 0) {
      this.feed.push([
        [killer.name, killer.team],
        [" encerrou a sequência de ", ""],
        [victim.name, victim.team],
        [` (+${e.bounty})`, ""],
      ]);
    }
    const myId = this.room.sessionId;
    const mine = e.killerId === myId;
    const assisted = e.assistIds.includes(myId);
    // Abates seguidos e sequência encerrada: anúncio para todos.
    const lines: string[] = [];
    if (multi) lines.push(mine ? `${multi}!` : `${killer.name}: ${multi}!`);
    if (e.bounty > 0) {
      lines.push(
        mine
          ? `Você encerrou a sequência de ${victim.name}! +${e.bounty} de ouro`
          : `${killer.name} encerrou a sequência de ${victim.name} (${e.victimStreak} abates)`,
      );
    }
    if (e.victimId === myId) {
      this.killedBy = killer.name;
      sfx.play("death");
    } else if (mine || assisted || lines.length > 0) {
      sfx.play("kill");
    }
    if (lines.length > 0) this.showNotice(lines.join("\n"), 2200, true);
    else if (mine) this.showNotice(`Você abateu ${victim.name}!`, 1200);
    else if (assisted) this.showNotice(`Assistência! +${e.assistGold}`, 1200);
  }

  private onTowerDown(e: ServerEvents["towerDown"]): void {
    const mine = this.room.state.players.get(this.room.sessionId)?.team === e.team;
    this.feed.push([[`${towerName(e.tier, e.team, e.lane)} ${destroyedWord(e.tier)}`, e.team]]);
    // A torre interna libera os super minions do time que a derrubou (depois da virada os dois já
    // têm). O nexus encerra a partida: a tela de fim já diz tudo.
    const lateWaves = this.room.state.time >= WAVE.superForAllMinutes * 60_000;
    if (e.tier === "inner" && !lateWaves) {
      // No mapa de 2 lanes, o super minion vem só na lane da torre.
      const lane = LANE_NAME[e.lane] ? ` da lane ${LANE_NAME[e.lane]}` : "";
      this.showNotice(
        mine
          ? `Uma torre aliada caiu!\nO inimigo agora tem super minions${lane}`
          : `Torre inimiga destruída!\nSuas ondas${lane} agora trazem super minions`,
        2500,
      );
    } else if (e.tier !== "nexus") this.showNotice(mine ? "Uma torre aliada caiu!" : "Torre inimiga destruída!", 1500);
    // O nexus tem o som nas explosões da queda (MatchScene).
    if (e.tier !== "nexus") sfx.play("towerDown");
  }

  /** Virada: daqui em diante as ondas dos dois times trazem super minions. */
  private onLateWaves(): void {
    this.showNotice("Virada!\nAs ondas dos dois times agora trazem super minions", 3000);
    this.feed.push([["Virada: super minions para os dois times", ""]]);
    sfx.play("towerDown");
  }

  /** Um time ficou sem torres: o nexus dele bate menos e apanha mais dos minions. */
  private onBaseExposed(e: ServerEvents["baseExposed"]): void {
    const mine = this.room.state.players.get(this.room.sessionId)?.team === e.team;
    this.showNotice(
      mine
        ? "Base exposta!\nSem torres, o nosso nexus bate menos e apanha mais dos minions"
        : "Base inimiga exposta!\nO nexus deles bate menos e apanha mais dos seus minions",
      3000,
    );
    this.feed.push([[`Base ${e.team === "blue" ? "azul" : "vermelha"} exposta`, e.team]]);
    sfx.play("towerDown");
  }

  /** Um bot assumiu o herói de quem caiu, saiu ou ficou parado, ou o jogador voltou. */
  private onBotTakeover(e: ServerEvents["botTakeover"]): void {
    const hero = this.room.state.players.get(e.heroId);
    if (!hero) return;
    if (e.heroId === this.room.sessionId) {
      if (e.active) this.showNotice("Você ficou parado e um bot assumiu o seu herói\nMande qualquer comando para voltar", 4000, true);
      else this.showNotice("Você voltou a controlar o seu herói", 1500);
      return;
    }
    const what = !e.active ? " voltou" : e.reason === "saiu" ? " saiu: um bot fica no lugar" : e.reason === "caiu" ? " caiu: um bot assumiu" : " ficou parado: um bot assumiu";
    this.feed.push([[hero.name, hero.team], [what, ""]]);
  }

  /** Arena: o tempo acabou empatado e o próximo abate decide. */
  private onSuddenDeath(): void {
    const mode = this.room.state.gameMode;
    const rule =
      mode === "zona" ? "o primeiro a dominar a zona vence" : mode === "gemas" ? "o primeiro a ficar com mais gemas vence" : "o próximo abate decide";
    this.showNotice(`Morte súbita!\n${rule[0]!.toUpperCase()}${rule.slice(1)}`, 3000, true);
    this.feed.push([[`Morte súbita: ${rule}`, ""]]);
    sfx.play("towerDown");
  }

  /**
   * Gemas: o número da contagem embaixo do placar, na cor do time, e avisos quando ela começa
   * (com a dica do que fazer) e quando para.
   */
  private watchGemCountdown(): void {
    const state = this.room.state;
    const team = state.phase === "playing" ? state.gemCountdownTeam : "";
    const mine = state.players.get(this.room.sessionId)?.team === team;
    if (team !== this.lastGemCountdownTeam) {
      const was = this.lastGemCountdownTeam;
      this.lastGemCountdownTeam = team;
      if (team) {
        this.showNotice(
          mine ? `Seu time tem ${GEMS.toWin} gemas!\nSegure por ${GEMS.countdownSeconds} s` : `O inimigo tem ${GEMS.toWin} gemas!\nPegue quem está com elas`,
          2200,
          true,
        );
        sfx.play(mine ? "levelUp" : "pingAlert");
      } else if (was && state.phase === "playing") {
        this.showNotice("Contagem parada!", 1500);
      }
    }
    if (!team) {
      this.gemCountdown.setVisible(false);
      return;
    }
    const seconds = gemCountdownSeconds(state, state.time);
    const label = `${mine ? "Seu time vence" : "O inimigo vence"} em ${seconds}`;
    if (this.gemCountdown.text !== label) this.gemCountdown.setText(label);
    this.gemCountdown.setColor(team === "blue" ? "#7fb4ff" : "#ff7f7f").setVisible(true);
  }

  /** Zona: avisa quando um time passa a dominar sozinho (o outro saiu ou morreu). */
  private watchZone(control: string): void {
    if (control === this.lastZoneControl) return;
    this.lastZoneControl = control;
    if (control !== "blue" && control !== "red") return;
    const mine = this.room.state.players.get(this.room.sessionId)?.team === control;
    this.showNotice(mine ? "Seu time está dominando a zona" : "O time inimigo está dominando a zona", 1500);
  }

  /** Runa apareceu no rio de baixo, um time começou a capturar ou capturou. */
  private onRune(e: ServerEvents["rune"]): void {
    if (!isRuneKind(e.kind)) return;
    const name = RUNE_NAME[e.kind];
    if (e.action === "spawn") {
      this.showNotice(`Runa de ${name} no rio de baixo`, 1500);
      return;
    }
    const mine = this.room.state.players.get(this.room.sessionId)?.team === e.team;
    if (e.action === "capturing") {
      // Só o time que não está capturando precisa saber.
      if (!mine) this.showNotice(`O inimigo está capturando a runa de ${name}!`, 1500);
      return;
    }
    if (mine) {
      this.showNotice(`Seu time capturou a runa de ${name}:
${RUNE_EFFECT[e.kind]} por ${RUNE.buffSeconds} s`, 2500);
      sfx.play(e.kind === "cura" ? "heal" : "ready");
    } else {
      this.showNotice(`O inimigo capturou a runa de ${name}`, 1500);
    }
    this.feed.push([
      [`Time ${e.team === "red" ? "vermelho" : "azul"}`, e.team],
      [` capturou a runa de ${name}`, ""],
    ]);
  }

  /** Sinal de um aliado: pulsa no minimapa, vira linha no feed e toca (alerta para Recuar e Cuidado). */
  private onPing(ping: ServerEvents["ping"]): void {
    if (!isPingKind(ping.kind)) return;
    const state = this.room.state;
    const from = state.players.get(ping.heroId);
    if (!from) return;
    this.minimap.addPing({ ...ping, kind: ping.kind });
    const target = ping.targetId ? unitName(state, ping.targetId) : undefined;
    const parts: [string, string][] = [
      [from.name, from.team],
      [`: ${PING_LABEL[ping.kind]}`, ""],
    ];
    if (target && target.team !== from.team) parts.push([` ${target.name}`, target.team]);
    this.feed.push(parts);
    sfx.play(ping.kind === "recuar" || ping.kind === "cuidado" ? "pingAlert" : "ping");
  }

  /** Ciclope apareceu no covil ou caiu. */
  private onMonster(e: ServerEvents["monster"]): void {
    if (e.kind === "spawn") {
      this.feed.push([[`${MONSTER.name} despertou no rio`, "neutral"]]);
      this.showNotice(`O ${MONSTER.name} despertou no covil do rio!`, 2000);
      sfx.play("magic");
      return;
    }
    const killer = unitName(this.room.state, e.killerId);
    this.feed.push([
      [killer.name, killer.team],
      [" derrotou o ", ""],
      [MONSTER.name, "neutral"],
    ]);
    const mine = this.room.state.players.get(this.room.sessionId)?.team === e.team;
    const bonus = Math.round(MONSTER.buffDamage * 100);
    const structure = Math.round(MONSTER.buffStructureDamage * 100);
    this.showNotice(
      mine
        ? `Seu time derrotou o ${MONSTER.name}!
Bênção: +${bonus}% de dano (+${structure}% em torres)
e minions por perto mais fortes por ${MONSTER.buffSeconds} s`
        : `O time inimigo derrotou o ${MONSTER.name}!`,
      2500,
    );
    sfx.play(mine ? "victory" : "towerDown");
  }

  private onLevelUp(e: ServerEvents["levelUp"]): void {
    if (e.heroId !== this.room.sessionId) return;
    const me = this.room.state.players.get(this.room.sessionId);
    const unlocked = SKILL_SLOTS.find((slot) => SKILL_UNLOCK_LEVEL[slot] === e.level && SKILL_UNLOCK_LEVEL[slot] > 1);
    const extra = unlocked && me ? `\nNova habilidade: ${unlocked} — ${skillName(me.heroType, unlocked)}` : "";
    this.showNotice(`Nível ${e.level}!${extra}`, unlocked ? 2500 : 1200);
    sfx.play("levelUp");
  }

  /** Navegador, tela, câmera e erros do console, para o relato de problema. */
  private clientInfo(): Record<string, unknown> {
    const view = this.camera.view;
    return {
      navegador: navigator.userAgent,
      tela: `${window.innerWidth}x${window.innerHeight} (dpr ${window.devicePixelRatio})`,
      toque: isTouchMode(),
      fps: Math.round(this.game.loop.actualFps),
      camera: {
        x: Math.round(view.centerX),
        y: Math.round(view.centerY),
        zoom: Number(this.camera.zoom.toFixed(2)),
        seguindoHeroi: this.camera.following,
      },
      lojaAberta: this.shop.open,
      erros: recentErrors(),
    };
  }

  private toggleShop(): void {
    if (this.room.state.phase !== "playing") return;
    if (this.map.arena) {
      this.showNotice("A arena não tem loja", 1200);
      return;
    }
    this.shop.toggle();
  }

  /** Aviso curto no centro de baixo. `holdMs = 0` deixa fixo até o próximo aviso. */
  /**
   * Aviso no meio da tela. `important` (abates seguidos, sequência encerrada) não é substituído por
   * um aviso comum que chegue enquanto ele está na tela: o comum espera ele acabar (o último fica).
   */
  private showNotice(msg: string, holdMs = 700, important = false): void {
    const now = this.time.now;
    if (!important && now < this.importantNoticeUntil) {
      this.queuedNotice = { msg, holdMs };
      return;
    }
    if (important) this.importantNoticeUntil = now + holdMs;
    this.noticeTween?.stop();
    this.notice.setText(msg).setAlpha(1);
    if (holdMs === 0) return;
    this.noticeTween = this.tweens.add({ targets: this.notice, alpha: 0, delay: holdMs, duration: 400 });
  }

  /** "F1: controles" no canto: no PC, até terminar a primeira partida (e com as dicas ligadas). */
  private showControlsHint(): boolean {
    return !isTouchMode() && loadMatchesPlayed() === 0 && getSettings().firstMatchTips && this.room.state.phase !== "ended";
  }

  /**
   * Tamanho do HUD (Configurações): zoom da câmera desta cena, a partir do canto de cima à esquerda.
   * O layout trabalha no tamanho da tela dividido pelo zoom, e quem lê a posição do ponteiro
   * converte com `hudPoint`.
   */
  private applyHudScale(): void {
    this.cameras.main.setOrigin(0, 0).setZoom(getSettings().hudScale);
    this.layout();
  }

  private layout(): void {
    const zoom = this.cameras.main.zoom;
    const width = this.scale.width / zoom;
    const height = this.scale.height / zoom;
    const touch = this.touch.visible;
    const screenInsets = touch ? safeAreaInsets() : { top: 0, right: 0, bottom: 0, left: 0 };
    const insets = {
      top: screenInsets.top / zoom,
      right: screenInsets.right / zoom,
      bottom: screenInsets.bottom / zoom,
      left: screenInsets.left / zoom,
    };
    const bar = touch ? TOP_BAR_TOUCH : TOP_BAR;
    const barTop = touch ? Math.max(6, insets.top) : 6;
    this.topBar.setPosition(width / 2 - bar.width / 2, barTop);
    resizePanel(this.topBar, bar.width, bar.height);
    this.score.setPosition(width / 2, barTop + (touch ? 8 : 10)).setFontSize(touch ? 18 : 22);
    this.clockText.setPosition(width / 2, barTop + (touch ? 28 : 36)).setFontSize(touch ? 12 : 14);
    this.pingText.setPosition(width / 2 + bar.width / 2 - 8, barTop + bar.height - 6).setFontSize(touch ? 10 : 11);
    this.reportButton.setPosition(width / 2, barTop + bar.height + 16);
    this.gemCountdown.setPosition(width / 2, barTop + bar.height + (touch ? 8 : 34)).setFontSize(touch ? 16 : 20);
    this.controlsHint.setPosition(12, 10);
    const map = this.map;
    const world = { width: map.widthPx, height: map.heightPx };

    if (touch) {
      // Minimapa no canto de cima à esquerda; o quadro do herói ao lado dele (ou embaixo, se não
      // couber antes da barra do placar); itens embaixo no meio; feed embaixo dos botões da direita.
      const mini = minimapRect({ width, height }, world, {
        touch: true,
        panelWidth: 0,
        insetLeft: insets.left,
        insetTop: insets.top,
      });
      this.minimap.layout(mini);
      // Alinhado com a moldura do minimapa (que passa MINIMAP_FRAME_OUT por fora dele): embaixo,
      // com a mesma largura e a mesma borda esquerda; ao lado, com o mesmo topo.
      const frame = {
        x: mini.x - MINIMAP_FRAME_OUT,
        y: mini.y - MINIMAP_FRAME_OUT,
        width: mini.width + MINIMAP_FRAME_OUT * 2,
        height: mini.height + MINIMAP_FRAME_OUT * 2,
      };
      const besideX = frame.x + frame.width + 6;
      const fits = besideX + TOUCH_STATUS_WIDTH <= width / 2 - bar.width / 2 - 8;
      if (fits) this.touchStatus.layout(besideX, frame.y, TOUCH_STATUS_WIDTH, width / 2, height - insets.bottom - 10);
      else this.touchStatus.layout(frame.x, frame.y + frame.height + 6, frame.width, width / 2, height - insets.bottom - 10);
      this.touch.layout(width, height, insets);
      this.feed.setPosition(width - Math.max(12, insets.right), this.touch.topButtonsBottom + 10);
      this.notice.setPosition(width / 2, Math.round(height * 0.62) + 11);
      // Compra rápida em cima da fileira de itens, no meio.
      this.quickBuy.setAnchor(width / 2, height - insets.bottom - 10 - TOUCH_ITEMS_HEIGHT - 8, true);
    } else {
      this.panel.fitWidth(width - 24);
      this.panel.setPosition(12, height - this.panel.height - 12);
      // Minimapa embaixo à direita, ao lado do painel (se não couber, em cima à direita; aí o feed desce).
      const mini = minimapRect({ width, height }, world, { touch: false, panelWidth: this.panel.width });
      this.minimap.layout(mini);
      this.feed.setPosition(width - 12, mini.corner === "top" ? mini.y + mini.height + 10 : 10);
      this.notice.setPosition(width / 2, height - 139);
      // Compra rápida em cima do painel, alinhada com os itens dele.
      this.quickBuy.setAnchor(this.panel.itemsX, this.panel.container.y - 6);
    }
    this.shade.setSize(width, height);
    this.death.setPosition(width / 2, height / 2 - 40);
    const portrait = this.touch.visible && height > width;
    this.rotateShade.setSize(width, height).setVisible(portrait);
    // A área de toque não acompanha o setSize sozinha.
    (this.rotateShade.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setSize(width, height);
    this.rotateText.setPosition(width / 2, height / 2).setVisible(portrait);
  }
}
