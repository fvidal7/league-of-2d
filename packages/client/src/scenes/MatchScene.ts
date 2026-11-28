import Phaser from "phaser";
import {
  ATTACK_MOVE,
  leadTarget,
  aimLatencyMs,
  CONSUMABLES,
  HEROES,
  RECALL,
  MONSTER,
  SKILL_SLOTS,
  SKILLS,
  SKILL_RANGE,
  SKILL_UNLOCK_LEVEL,
  towerRadius,
  towerStats,
  getTileLayer,
  isCampMonsterKind,
  heroAttackDamage,
  isCastBufferable,
  skillHitTiming,
  isPingKind,
  type PingKind,
  isLethalHit,
  isMinionEmpowered,
  isMobilitySkill,
  isTowerInvulnerable,
  monsterRadius,
  gameMap,
  consumableUseBlockedReason,
  inShopZone,
  isIncapacitated,
  shopZone,
  skillBlockedReason,
  skillName,
  skillTargeting,
  skillLinePadding,
  HERO_RADIUS,
  type ConsumableId,
  type HeroType,
  type ServerEvents,
  type SkillSlot,
  type GameMap,
} from "@moba/shared";
import type { Hero, MatchState } from "@moba/shared/schema";
import { music } from "../audio/music";
import { sfx, type SoundName } from "../audio/sfx";
import { CameraController } from "../camera/CameraController";
import { touchZoom } from "../camera/touchZoom";
import { nextSpectateTarget, SPECTATE_EVENT } from "../camera/spectate";
import { showClickMarker } from "../entities/clickMarker";
import { showFloatingText } from "../entities/floatingText";
import { decoyLook, HeroView } from "../entities/HeroView";
import { bodyHit, type Targetable } from "../entities/hitArea";
import { MinionView } from "../entities/MinionView";
import { OwlMark } from "../entities/OwlMark";
import { BubbleMark, ChainMark, DeathMarkPending, SentenceMark, ShackleMark, type UnitMark } from "../entities/UnitMarks";
import { PingMarker } from "../entities/PingMarker";
import { drawPingIcon, PING_COLOR } from "../gfx/pingStyle";
import { isPingModifier, pingFromDrag, PING_EVENT, PING_WHEEL, PING_WHEEL_DEAD_ZONE, PING_WHEEL_RADIUS } from "../input/pingInput";
import { CampMonsterView } from "../entities/CampMonsterView";
import { MonsterView } from "../entities/MonsterView";
import { RuneView } from "../entities/RuneView";
import { ZoneView } from "../entities/ZoneView";
import { GemField } from "../entities/GemView";
import { ProjectileView } from "../entities/ProjectileView";
import {
  showBladeFan,
  showBladeTrail,
  showBlessing,
  showBoomerangCrit,
  showDiveImpact,
  showDiveWarning,
  showMarkBurst,
  showBubblePop,
  showChainLash,
  showChainPull,
  showSentenceDone,
  showShackleLock,
  showSplash,
  showTakeoff,
  showBloodlust,
  showDecree,
  showDecreeWarning,
  showDashTrail,
  showRoyalCharge,
  showDeathMark,
  showEruption,
  showExplosion,
  showFrost,
  showHealBurst,
  showHunterHit,
  showLeapImpact,
  showLeapTarget,
  showLightning,
  showMeteorWarning,
  showPoisonCloud,
  showRecall,
  showRoots,
  showRoyalShout,
  showSanctuary,
  showShield,
  showShockwave,
  showSkinShed,
  showSlashArc,
  showSlimeSplit,
  showSmokeBomb,
  showStorm,
  showThunderStrike,
  showUndying,
  showWarCry,
} from "../entities/skillEffects";
import { HUD_NOTICE } from "./HudScene";
import { TargetMarker } from "../entities/TargetMarker";
import { NEXUS_FALL_EVENT, NEXUS_PAN_MS, showNexusFall, showTowerCollapse } from "../entities/structureFx";
import { TowerView } from "../entities/TowerView";
import { forgetRoom, sendCommand, type MatchRoom } from "../net/connection";
import { SnapshotBuffer } from "../net/SnapshotBuffer";
import { RttMeter } from "../net/rtt";
import { drawTerrain } from "../gfx/terrain";
import { isTouchMode, onTouchMode, TOUCH_EVENTS, type TouchAttackKind } from "../input/touch";
import {
  aimPoint,
  attackAimRadius,
  pickAimedTarget,
  pickAttackTarget,
  pickLastHitTarget,
  pickLockedTarget,
  pickSkillTarget,
  updateHeading,
  type Candidate,
  type Vec,
} from "../input/autoTarget";
import {
  CAMERA_LOCK_EVENT,
  keyDirection,
  loadCameraLock,
  loadControlScheme,
  loadQuickAttack,
  saveCameraLock,
  skillKey,
  type ControlScheme,
} from "../input/controls";
import { getSettings, onSettingsChange } from "../settings";

/** Ataques com alcance até aqui são corpo a corpo (o golpe aparece no "hit", sem projétil). */
const MELEE_MAX_RANGE = 80;
/** Distância máxima entre quem atirou e o ponto onde o projétil nasceu. */
const SHOOTER_SLOP = 40;
/** Volume das habilidades dos outros heróis (aliados e inimigos), relativo às minhas. */
const OTHER_SKILL_VOLUME = 0.5;

/** Atraso de renderização das outras entidades (ms): ~2 snapshots de folga. */
const REMOTE_DELAY_MS = 100;
/** O próprio herói usa um atraso menor para responder mais rápido ao clique. */
const LOCAL_DELAY_MS = 70;
/** Com o botão direito segurado, reenvia o destino no máximo a cada X ms. */
const HOLD_MOVE_INTERVAL_MS = 120;
/** Folga do clique em volta da unidade para contar como "clicou nela". */
const CLICK_SLOP = 8;
/** Anel do clique de ataque (o de andar é verde). */
const ATTACK_MARKER_COLOR = 0xff5050;
/** Toque: a câmera anda isto por px de dedo ao espiar o mapa. */
const TOUCH_PAN_SPEED = 1.35;
/** O alcance da torre inimiga aparece quando o herói chega a esta distância da borda dele. */
const SHOW_TOWER_RANGE_MARGIN = 150;
/** Toque: habilidades de cura que, tocadas sem inimigo no alcance, saem em cima do próprio herói. */
const QUICK_CAST_ON_SELF = new Set(["monge:Q", "monge:R"]);
/**
 * Fugas: tocadas sem joystick vão para onde o herói está virado, nunca na direção do inimigo
 * (quem foge está andando para longe dele).
 */
const ESCAPE_SKILLS = new Set(["arqueiro:W", "envenenador:W", "malabarista:W"]);
/** Toque: habilidades em aliado (Bolha da Guardiã) vão no aliado com menos vida ao alcance (ou nela). */
const ALLY_SKILLS = new Set(["guardia:W"]);
/** Toque: "Nenhum alvo" aparece no máximo uma vez neste intervalo. */
const NO_TARGET_NOTICE_MS = 1500;

interface Tracked<V> {
  view: V;
  buffer: SnapshotBuffer;
  /** Quando saiu do estado; a view some só depois do atraso de renderização. */
  removedAt?: number;
}

interface PointerTarget {
  id: string;
  /** Inimigo que existe mas não pode levar dano agora (torre protegida). */
  blocked: boolean;
}

/** Cena da partida: desenha o mapa e as entidades e envia comandos. Nenhuma regra de jogo aqui. */
export class MatchScene extends Phaser.Scene {
  /** Mapa da partida (o da sala). */
  private get map(): GameMap {
    return gameMap(this.room.state.mapId ?? "");
  }

  private room!: MatchRoom;
  private camera!: CameraController;
  /** Atraso medido até o servidor (placar, canto do HUD e mira antecipada do toque). */
  private rtt!: RttMeter;
  private overlay!: Phaser.GameObjects.Graphics;
  /** Sinais de aliados na tela. */
  private pingMarkers: PingMarker[] = [];
  /** Marcas do Rasante da Coruja (uma por unidade marcada). */
  private owlMarks: OwlMark[] = [];
  /** Grilhões, corrente do Elo, Sentença e Bolha (uma por chave). */
  private unitMarks: UnitMark[] = [];
  /** PC: Alt/G + botão esquerdo apertado (sinal rápido ou roda), de onde começou e o inimigo embaixo. */
  private pingGesture: { pointerId: number; screen: Vec; world: Vec; enemyId: string } | null = null;
  /** Roda de sinais (desenhada no mundo, com tamanho de tela). */
  private pingWheel!: Phaser.GameObjects.Graphics;
  private readonly heroes = new Map<string, Tracked<HeroView>>();
  private readonly minions = new Map<string, Tracked<MinionView>>();
  private readonly towers = new Map<string, TowerView>();
  /** Monstro épico (parado no covil). */
  private readonly monsters = new Map<string, MonsterView>();
  /** Monstros dos acampamentos (andam: interpolados como os minions). */
  private readonly camps = new Map<string, Tracked<CampMonsterView>>();
  private readonly runes = new Map<string, RuneView>();
  /** Zona de dominação (só no modo zona). */
  private zone: ZoneView | undefined;
  /** Modo gemas: a mina e as gemas no chão. */
  private gemField: GemField | undefined;
  /** Gemas que o próprio herói levava no último quadro (pegar uma toca som). */
  private myGems = 0;
  private readonly projectiles = new Map<string, Tracked<ProjectileView>>();
  /** Cascas da Troca de pele: para o inimigo, o Envenenador parado (não andam: sem interpolação). */
  private readonly decoys = new Map<string, HeroView>();
  private lastHoldMoveAt = 0;
  /**
   * O botão direito foi apertado no chão (andar). Só então segurar o botão faz o herói seguir o
   * cursor; um clique de ataque segurado não pode virar "andar", senão cancela o ataque.
   */
  private holdFollows = false;
  private targetMarker!: TargetMarker;
  /** Último cursor aplicado, para não trocar o cursor do navegador a cada quadro. */
  private cursor = "";
  /** Toque: habilidade sendo mirada (arrastando o botão) e o arraste (tamanho 0 a 1; null = cancelando). */
  private touchAim: { slot: SkillSlot; drag: Vec | null } | null = null;
  /** PC: habilidade com a tecla segurada (mira no cursor; lança ao soltar). */
  private keyAim: SkillSlot | null = null;
  /** Toque: mira arrastada do botão de ataque (foco) e se o dedo está em cima de Cancelar. */
  private touchAttackAim: { drag: Vec; cancelling: boolean } | null = null;
  /**
   * Toque: alvo travado (como no Wild Rift), escolhido mirando o ataque ou tocando no inimigo. Os
   * toques seguintes no ataque e as habilidades tocadas preferem ele; "" = nenhum.
   */
  private touchLockId = "";
  /** Para onde o próprio herói está virado (última direção em que andou): mira do toque sem alvo. */
  private facing: Vec = { x: 1, y: 0 };
  private lastHeroPos?: Vec;
  private noTargetNoticeAt = 0;
  /** Esquema de mouse: a tecla A foi apertada e o próximo clique esquerdo é um ataque-movimento. */
  private attackMoveArmed = false;
  /** Esquema de controle escolhido no menu (mouse ou WASD). */
  private controls: ControlScheme = "mouse";
  /** Esquema de mouse com ataque rápido: o A já dá o ataque-movimento até o cursor. */
  private quickAttack = false;
  /** Teclas de andar do controle WASD (as setas também valem). */
  private moveKeys?: Record<"up" | "down" | "left" | "right", Phaser.Input.Keyboard.Key[]>;
  /** Última direção mandada ao servidor; só manda de novo quando muda. */
  private sentDir = { x: 0, y: 0 };
  /** Morto: aliado que a câmera está acompanhando (Espaço passa para o próximo); "" = nenhum. */
  private spectating = "";

  constructor() {
    super("Match");
  }

  init(data: { room: MatchRoom }): void {
    this.room = data.room;
    this.controls = loadControlScheme();
    this.quickAttack = loadQuickAttack();
    this.attackMoveArmed = false;
    this.moveKeys = undefined;
    this.sentDir = { x: 0, y: 0 };
    this.spectating = "";
    this.touchAim = null;
    this.keyAim = null;
    this.touchAttackAim = null;
    this.touchLockId = "";
    this.pingMarkers = [];
    this.owlMarks = [];
    this.unitMarks = [];
    this.pingGesture = null;
    this.lastHeroPos = undefined;
    this.heroes.clear();
    this.minions.clear();
    this.towers.clear();
    this.monsters.clear();
    this.camps.clear();
    this.runes.clear();
    this.zone = undefined;
    this.projectiles.clear();
    this.decoys.clear();
  }

  create(): void {
    music.play("match");
    // O mapa vem embutido no bundle (pacote shared); o visual é escolhido a partir dos tiles lógicos.
    const ground = getTileLayer(this.map.tiled, "ground");
    const map = drawTerrain(this, { width: ground.width, height: ground.height, data: ground.data });
    // Linhas de mira e círculos de alcance, redesenhados a cada quadro.
    this.overlay = this.add.graphics().setDepth(9);
    this.pingWheel = this.add.graphics().setDepth(70);
    this.targetMarker = new TargetMarker(this);

    this.camera = new CameraController(this, map.widthInPixels, map.heightInPixels);
    this.setupInput();
    this.setupTouch();

    this.rtt = new RttMeter(this.room);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.rtt.stop());
    this.scene.launch("Hud", { room: this.room, camera: this.camera, rtt: this.rtt });

    this.listenToRoom();
  }

  /** Liga os eventos da sala; tudo é desligado quando a cena fecha. */
  private listenToRoom(): void {
    const room = this.room;
    const offs: (() => void)[] = [];

    // Cada patch do servidor vira um snapshot de posição por entidade.
    const onState = (state: MatchState) => this.recordSnapshots(state);
    room.onStateChange(onState);
    offs.push(() => room.onStateChange.remove(onState));

    // Eventos aparecem no mesmo "atraso" em que as entidades estão sendo desenhadas.
    offs.push(
      room.onMessage("hit", (hit: ServerEvents["hit"]) => {
        this.time.delayedCall(REMOTE_DELAY_MS, () => this.showHit(hit));
      }),
      room.onMessage("reward", (reward: ServerEvents["reward"]) => {
        if (reward.heroId !== room.sessionId) return;
        this.time.delayedCall(REMOTE_DELAY_MS, () => {
          // Sem som: ouro chega o tempo todo (last hit), o número já basta.
          showFloatingText(this, reward.x, reward.y - 10, `+${reward.gold}`, "#ffd84a");
        });
      }),
      room.onMessage("skill", (skill: ServerEvents["skill"]) => this.showSkill(skill)),
      room.onMessage("heal", (heal: ServerEvents["heal"]) => {
        this.time.delayedCall(REMOTE_DELAY_MS, () => this.showHeal(heal));
      }),
      room.onMessage("ping", (ping: ServerEvents["ping"]) => this.onPing(ping)),
    );

    // Conexão caiu: o SDK tenta voltar sozinho; o servidor segura o herói por alguns segundos.
    const onDrop = () => this.game.events.emit(HUD_NOTICE, "Conexão caiu, reconectando…", 0);
    const onReconnect = () => {
      this.game.events.emit(HUD_NOTICE, "Reconectado!");
      // O servidor esqueceu a direção quando a conexão caiu: manda de novo se a tecla seguir apertada.
      this.sentDir = { x: 0, y: 0 };
    };
    const onLeave = () => {
      forgetRoom();
      this.scene.stop("Hud");
      this.scene.start("Menu");
    };
    // Jogar de novo: a sala voltou para o lobby (mesmo código); a partida e o HUD dão lugar a ele.
    const onPhase = (state: MatchState) => {
      if (state.phase !== "lobby") return;
      this.scene.stop("Hud");
      this.scene.start("Lobby", { room });
    };
    room.onDrop(onDrop);
    room.onReconnect(onReconnect);
    room.onLeave(onLeave);
    room.onStateChange(onPhase);
    // Configurações mudadas com a partida rolando (painel do menu Esc, tecla Y). O esquema de
    // controle só vale na próxima partida (as teclas são ligadas ao criar a cena).
    offs.push(
      onSettingsChange((settings, changed) => {
        if (changed.includes("quickAttack")) this.quickAttack = settings.quickAttack;
        if (changed.includes("cameraLock") && this.controls === "mouse" && !isTouchMode() && !this.spectating) {
          if (settings.cameraLock) this.followLocalHero();
          else this.camera.follow(undefined);
        }
      }),
    );
    offs.push(
      () => room.onDrop.remove(onDrop),
      () => room.onReconnect.remove(onReconnect),
      () => room.onLeave.remove(onLeave),
      () => room.onStateChange.remove(onPhase),
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((off) => off()));
  }

  override update(): void {
    const now = performance.now();
    const me = this.room.state.players?.get(this.room.sessionId);
    this.updateSpectate(me);

    for (const [id, entry] of this.heroes) {
      const delay = id === this.room.sessionId ? LOCAL_DELAY_MS : REMOTE_DELAY_MS;
      const pos = entry.buffer.sample(now - delay);
      if (pos) entry.view.setPosition(pos.x, pos.y);
    }

    for (const [id, entry] of this.minions) {
      if (entry.removedAt !== undefined && now - REMOTE_DELAY_MS >= entry.removedAt) {
        entry.view.fadeOut();
        this.minions.delete(id);
        continue;
      }
      const pos = entry.buffer.sample(now - REMOTE_DELAY_MS);
      if (pos) entry.view.setPosition(pos.x, pos.y);
    }

    for (const entry of this.camps.values()) {
      const pos = entry.buffer.sample(now - REMOTE_DELAY_MS);
      if (pos) entry.view.setPosition(pos.x, pos.y);
    }

    for (const [id, entry] of this.projectiles) {
      if (entry.removedAt !== undefined && now - REMOTE_DELAY_MS >= entry.removedAt) {
        entry.view.destroy();
        this.projectiles.delete(id);
        continue;
      }
      const pos = entry.buffer.sample(now - REMOTE_DELAY_MS);
      if (pos) entry.view.setPosition(pos.x, pos.y);
    }

    if (this.touchAim && (!me || me.dead)) this.touchAim = null;
    if (this.keyAim && (!me || me.dead)) this.keyAim = null;
    if (this.touchAttackAim && (!me || me.dead)) this.touchAttackAim = null;
    this.updateTouchLock();
    this.updateFacing();
    if (this.attackMoveArmed && (!me || me.dead)) this.setAttackMoveArmed(false);
    this.updateMoveKeys();
    this.drawOverlay();
    this.updatePings();
    this.updateOwlMarks(now);
    this.updateUnitMarks(now);
    this.drawTargets(me?.targetId ?? "");
  }

  /**
   * Cursor e marcadores, a cada quadro: as unidades andam mesmo com o mouse parado, então o
   * cursor de mira tem que acompanhar o que um clique faria agora.
   */
  private drawTargets(targetId: string): void {
    const pointer = this.input.activePointer;
    const world = this.toWorld(pointer);
    // No toque não existe "passar por cima": o último dedo não deve deixar marcador de mira.
    const hover = this.input.isOver && !pointer.wasTouch ? this.enemyAt(world.x, world.y) : undefined;
    const cursor = hover?.blocked ? "not-allowed" : hover || this.attackMoveArmed ? "crosshair" : "default";
    if (cursor !== this.cursor) {
      this.cursor = cursor;
      this.input.setDefaultCursor(cursor);
    }
    const hoverView = hover && !hover.blocked && hover.id !== targetId ? this.targetable(hover.id) : undefined;
    const locked = this.touchLockId ? this.targetable(this.touchLockId) : undefined;
    this.targetMarker.draw(targetId ? this.targetable(targetId) : undefined, hoverView, locked);
  }

  /** View visível (viva) de qualquer unidade, para marcar e clicar. */
  private targetable(id: string): Targetable | undefined {
    const state = this.room.state;
    const hero = this.heroes.get(id);
    if (hero) return this.isDrawn(id) ? hero.view : undefined;
    const minion = this.minions.get(id);
    if (minion) return minion.removedAt === undefined ? minion.view : undefined;
    const tower = this.towers.get(id);
    if (tower) return state.towers.get(id)?.dead ? undefined : tower;
    const monster = this.monsters.get(id);
    if (monster) return state.monsters.get(id)?.dead ? undefined : monster;
    const camp = this.camps.get(id);
    if (camp) return state.monsters.get(id)?.dead ? undefined : camp.view;
    return this.decoys.get(id);
  }

  /** Herói vivo e visível para mim (inimigo escondido num arbusto não conta). */
  private isDrawn(heroId: string): boolean {
    const state = this.room.state;
    const hero = state.players?.get(heroId);
    if (!hero || hero.dead) return false;
    return !hero.hidden || hero.team === state.players.get(this.room.sessionId)?.team;
  }

  /** Posição desenhada de qualquer unidade móvel (herói ou minion). */
  private drawnPosition(id: string): { x: number; y: number } | undefined {
    const hero = this.heroes.get(id);
    if (hero) return { x: hero.view.x, y: hero.view.y };
    const minion = this.minions.get(id);
    if (minion) return { x: minion.view.x, y: minion.view.y };
    const camp = this.camps.get(id);
    if (camp) return { x: camp.view.x, y: camp.view.y };
    const decoy = this.decoys.get(id);
    if (decoy) return { x: decoy.x, y: decoy.y };
    return undefined;
  }

  /** Alcance das torres inimigas perto do herói e linha da torre até o alvo dela. */
  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    const state = this.room.state;
    if (!state.towers) return;
    const myId = this.room.sessionId;
    const me = this.heroes.get(myId);
    const myHero = state.players.get(myId);
    const myTeam = myHero?.team;

    // Voltando para a base: anel no chão que se fecha até a hora de sumir. Poção: brilho verde.
    for (const [id, entry] of this.heroes) {
      const hero = state.players.get(id);
      if (!hero || !this.isDrawn(id)) continue;
      const { x, y } = entry.view;
      if (hero.recallUntil > state.time) {
        const total = RECALL.channelSeconds * 1000;
        const done = Phaser.Math.Clamp(1 - (hero.recallUntil - state.time) / total, 0, 1);
        const color = hero.team === "red" ? 0xff9a8a : 0x9fd0ff;
        g.fillStyle(color, 0.12 + 0.1 * done).fillEllipse(x, y + 12, 64, 28);
        g.lineStyle(2, color, 0.5).strokeEllipse(x, y + 12, 64, 28);
        // Arco do progresso, por cima do chão.
        g.lineStyle(4, 0xeaf6ff, 0.9);
        g.beginPath();
        g.arc(x, y - 4, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * done, false);
        g.strokePath();
      }
      if (hero.potionUntil > state.time) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 180);
        g.lineStyle(2, 0x6dff8a, 0.35 + 0.35 * pulse).strokeEllipse(x, y + 12, 44, 18);
      }
    }

    // Ataque-movimento armado: círculo de onde o herói pega alvo sozinho.
    if (this.attackMoveArmed && me && myHero) {
      const range = Math.max(HEROES[myHero.heroType as HeroType]?.range ?? 0, ATTACK_MOVE.acquireRadius);
      g.lineStyle(2, ATTACK_MARKER_COLOR, 0.6).strokeCircle(me.view.x, me.view.y, range);
    }

    // Mira da habilidade (alcance e onde vai cair, ou a linha da direção): arrastada no toque ou,
    // no PC, com a tecla segurada, até o cursor.
    const skillAim = this.touchAim ?? (this.keyAim && me && myHero ? this.keyAimDrag(this.keyAim, me.view, myHero.heroType) : null);
    if (skillAim && me && myHero) {
      const { slot, drag } = skillAim;
      const range = SKILL_RANGE[myHero.heroType as HeroType]?.[slot] ?? 0;
      const kind = skillTargeting(myHero.heroType, slot);
      g.fillStyle(0xffe066, 0.08).fillCircle(me.view.x, me.view.y, range);
      g.lineStyle(2, drag ? 0xffe066 : 0x888888, 0.7).strokeCircle(me.view.x, me.view.y, range);
      if (drag && kind !== "self" && Math.hypot(drag.x, drag.y) > 0.05) {
        const at = aimPoint({ x: me.view.x, y: me.view.y }, drag, range, kind);
        if (kind === "direction") {
          // Skillshot: a faixa tem a largura do que acerta um herói; avanços, uma faixa fina.
          const padding = skillLinePadding(myHero.heroType, slot);
          const band = padding === undefined ? 14 : 2 * (padding + HERO_RADIUS);
          g.lineStyle(band, 0xffe066, 0.2).lineBetween(me.view.x, me.view.y, at.x, at.y);
          g.lineStyle(2, 0xffe066, 0.9).lineBetween(me.view.x, me.view.y, at.x, at.y);
        } else {
          g.lineStyle(1, 0xffe066, 0.5).lineBetween(me.view.x, me.view.y, at.x, at.y);
          g.fillStyle(0xffe066, 0.25).fillCircle(at.x, at.y, 26);
          g.lineStyle(2, 0xffe066, 0.9).strokeCircle(at.x, at.y, 26);
        }
      }
    }

    // Toque: mira arrastada do ataque (raio, ponto mirado e o alvo que vai ser escolhido).
    if (this.touchAttackAim && me) {
      const { drag, cancelling } = this.touchAttackAim;
      const aim = this.attackAimTarget(drag);
      const color = cancelling ? 0x888888 : ATTACK_MARKER_COLOR;
      if (aim) {
        g.fillStyle(color, 0.08).fillCircle(me.view.x, me.view.y, aim.radius);
        g.lineStyle(2, color, 0.7).strokeCircle(me.view.x, me.view.y, aim.radius);
        const t = cancelling ? undefined : aim.target;
        if (t) {
          // Alvo escolhido: anel grosso nele e a linha até ele.
          const r = Math.max(22, t.radius + 8);
          g.fillStyle(color, 0.25).fillCircle(t.x, t.y, r);
          g.lineStyle(4, color, 1).strokeCircle(t.x, t.y, r);
          g.lineStyle(3, color, 0.9).lineBetween(me.view.x, me.view.y, t.x, t.y);
        } else {
          g.lineStyle(2, color, 0.6).lineBetween(me.view.x, me.view.y, aim.point.x, aim.point.y);
        }
        g.fillStyle(color, 0.8).fillCircle(aim.point.x, aim.point.y, 7);
      }
    }

    // Base do próprio time: é onde a loja funciona.
    if (myTeam) {
      const z = shopZone(this.map, myTeam);
      g.lineStyle(2, 0xffd84a, 0.35).strokeRect(z.x + 2, z.y + 2, z.width - 4, z.height - 4);
    }

    state.towers.forEach((tower) => {
      if (tower.dead) return;
      if (me && tower.team !== myTeam) {
        const d = Math.hypot(me.view.x - tower.x, me.view.y - tower.y);
        const range = towerStats(tower.tier).range;
        if (d <= range + SHOW_TOWER_RANGE_MARGIN) {
          g.lineStyle(2, 0xff5050, 0.5).strokeCircle(tower.x, tower.y, range);
        }
      }
      if (!tower.targetId) return;
      const target = this.drawnPosition(tower.targetId);
      if (!target) return;
      const onMe = tower.targetId === myId;
      g.lineStyle(onMe ? 3 : 1, onMe ? 0xff3030 : 0xffd27f, onMe ? 0.9 : 0.5);
      g.lineBetween(tower.x, tower.y - 10, target.x, target.y);
    });
  }

  private setupInput(): void {
    this.input.mouse?.disableContextMenu();

    const wasd = this.controls === "wasd";
    // Alt/G + botão esquerdo: sinal (rápido ou pela roda). Não arrasta a câmera nem dá ordem.
    const pingClick = (p: Phaser.Input.Pointer) => !p.wasTouch && p.leftButtonDown() && isPingModifier(p.event);
    this.camera.blockPan = pingClick;
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.endPingGesture(p));
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, (p: Phaser.Input.Pointer) => this.endPingGesture(p));
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (pingClick(p)) {
        const world = this.toWorld(p);
        const enemy = this.enemyAt(world.x, world.y);
        this.pingGesture = { pointerId: p.id, screen: { x: p.x, y: p.y }, world, enemyId: enemy?.id ?? "" };
        return;
      }
      if (wasd && !p.wasTouch && p.leftButtonDown()) {
        // WASD: botão esquerdo no inimigo ataca; no chão não faz nada.
        this.attackAt(this.toWorld(p));
        return;
      }
      if (this.attackMoveArmed && !p.wasTouch) {
        // A + clique esquerdo: ataque-movimento. Clique direito desarma e segue como sempre.
        this.setAttackMoveArmed(false);
        if (p.leftButtonDown()) {
          this.attackMoveAt(this.toWorld(p));
          return;
        }
      }
      if (!p.rightButtonDown()) return;
      this.holdFollows = !this.commandAt(this.toWorld(p));
      this.lastHoldMoveAt = this.time.now;
    });

    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      // Segurar o botão direito: o herói segue o cursor. (O cursor de mira é atualizado no update.)
      if (!p.rightButtonDown() || !this.holdFollows) return;
      if (this.time.now - this.lastHoldMoveAt < HOLD_MOVE_INTERVAL_MS) return;
      sendCommand(this.room, "move", this.toWorld(p));
      this.lastHoldMoveAt = this.time.now;
    });

    // Habilidades: segurar a tecla mostra a mira (como arrastar no toque) e soltar lança no cursor.
    // As que saem em volta de si lançam na hora. Clique direito, Esc ou S desistem.
    for (const slot of SKILL_SLOTS) {
      const key = skillKey(slot, this.controls);
      this.input.keyboard?.on(`keydown-${key}`, (e: KeyboardEvent) => {
        if (!e.repeat) this.pressSkillKey(slot);
      });
      this.input.keyboard?.on(`keyup-${key}`, () => {
        if (this.keyAim !== slot) return;
        this.keyAim = null;
        this.castSkill(slot, this.toWorld(this.input.activePointer));
      });
    }
    // Janela perdeu o foco: a tecla solta lá fora não chega, então a mira não pode ficar presa.
    const cancelKeyAim = () => (this.keyAim = null);
    this.game.events.on(Phaser.Core.Events.BLUR, cancelKeyAim);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, cancelKeyAim));
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch && p.rightButtonDown()) this.keyAim = null;
    });

    // Iguais nos dois esquemas: B volta para a base, os números usam os consumíveis.
    this.input.keyboard?.on("keydown-B", () => this.recall());
    this.input.keyboard?.on("keydown-ONE", () => this.useConsumable("pocao"));

    if (!wasd) {
      this.input.keyboard?.on("keydown-A", (e: KeyboardEvent) => {
        const me = this.room.state.players?.get(this.room.sessionId);
        if (!me || me.dead || this.room.state.phase !== "playing") return;
        // Ataque rápido: a ordem sai na hora, no cursor (segurar a tecla não repete).
        if (this.quickAttack) {
          if (!e.repeat) this.attackMoveAt(this.toWorld(this.input.activePointer));
          return;
        }
        this.setAttackMoveArmed(true);
      });
      this.input.keyboard?.on("keydown-S", () => {
        this.setAttackMoveArmed(false);
        this.keyAim = null;
        sendCommand(this.room, "stop", {});
      });
      // Câmera presa (opção do menu): segue o herói; arrastar espia e, ao soltar, ela volta.
      // Desligada, Espaço só centraliza. Y liga/desliga na hora (e fica salvo).
      if (loadCameraLock()) this.followLocalHero();
      this.input.keyboard?.on("keydown-SPACE", () => {
        if (this.spectateNext()) return;
        if (loadCameraLock()) this.followLocalHero();
        else this.centerOnLocalHero();
      });
      // Y liga/desliga (a câmera muda em `onSettingsChange`, como pelo painel de Configurações).
      this.input.keyboard?.on("keydown-Y", () => {
        const on = !loadCameraLock();
        saveCameraLock(on);
        this.game.events.emit(CAMERA_LOCK_EVENT, on);
      });
      return;
    }

    // WASD: o herói anda enquanto as teclas estiverem apertadas e a câmera vai junto com ele.
    // Sem captura: as teclas continuam chegando nos campos de texto (relato de problema).
    const kb = this.input.keyboard;
    if (kb) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      const keys = (...codes: number[]) => codes.map((c) => kb.addKey(c, false));
      this.moveKeys = { up: keys(K.W, K.UP), down: keys(K.S, K.DOWN), left: keys(K.A, K.LEFT), right: keys(K.D, K.RIGHT) };
    }
    this.camera.leftButtonPans = false;
    this.followLocalHero();
    // Arrastar com o botão do meio espia (ao soltar, a câmera volta); Espaço volta do aliado acompanhado.
    this.input.keyboard?.on("keydown-SPACE", () => {
      if (!this.spectateNext()) this.followLocalHero();
    });
  }

  /** WASD: manda a direção das teclas quando ela muda. */
  private updateMoveKeys(): void {
    const keys = this.moveKeys;
    // No toque quem manda a direção é o joystick (as teclas soltas mandariam "parar").
    if (!keys || isTouchMode()) return;
    const held = (list: Phaser.Input.Keyboard.Key[]) => list.some((k) => k.isDown);
    // Digitando num campo de texto (painel de relato): o herói para, e a tecla solta lá dentro
    // (que não chega no jogo) não pode ficar presa como apertada.
    const active = document.activeElement;
    const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
    if (typing) this.input.keyboard?.resetKeys();
    const dir = typing ? { x: 0, y: 0 } : keyDirection(held(keys.up), held(keys.down), held(keys.left), held(keys.right));
    this.sendDir(dir);
  }

  /**
   * Toque (esquema de MOBA de celular, controles em `hud/TouchControls.ts`): o joystick manda a
   * direção (`moveDir`, o mesmo do WASD), os botões de ataque escolhem o alvo sozinhos e as
   * habilidades saem no alvo automático (tocadas) ou na mira arrastada. A câmera fica presa no
   * herói; arrastar o dedo no mapa (ou no minimapa) espia e, ao soltar, ela volta. Tocar num inimigo
   * no mapa ataca ele.
   */
  private setupTouch(): void {
    // Tocar num inimigo ataca e trava nele.
    this.camera.onTap = (p) => {
      const world = this.toWorld(p);
      const target = this.enemyAt(world.x, world.y);
      if (this.attackAt(world) && target) this.touchLockId = target.id;
    };

    const events = this.game.events;
    const onMove = (dir: Vec) => this.sendDir(dir);
    const onAttack = (kind: TouchAttackKind, repeat: boolean, aim?: Vec) => this.touchAttack(kind, repeat, aim);
    const onAttackAim = (drag: Vec | null, cancelling: boolean) => {
      this.touchAttackAim = drag ? { drag, cancelling } : null;
    };
    const onAim = (slot: SkillSlot | null, drag: Vec | null) => {
      this.touchAim = slot ? { slot, drag } : null;
    };
    const onCast = (slot: SkillSlot, drag: Vec | null) => this.touchCast(slot, drag);
    const onCenter = () => this.followLocalHero();
    const onPing = (kind: PingKind) => this.touchPing(kind);
    // Também vêm dos botões do painel de baixo (fora do toque).
    const onRecall = () => this.recall();
    const onConsumable = (id: ConsumableId) => this.useConsumable(id);
    events.on(TOUCH_EVENTS.recall, onRecall);
    events.on(TOUCH_EVENTS.consumable, onConsumable);
    events.on(TOUCH_EVENTS.move, onMove);
    events.on(TOUCH_EVENTS.attack, onAttack);
    events.on(TOUCH_EVENTS.attackAim, onAttackAim);
    events.on(TOUCH_EVENTS.aim, onAim);
    events.on(TOUCH_EVENTS.cast, onCast);
    events.on(TOUCH_EVENTS.center, onCenter);
    events.on(TOUCH_EVENTS.ping, onPing);
    const onSpectate = (id: string) => this.spectateNext(id);
    events.on(SPECTATE_EVENT, onSpectate);

    const applyTouchMode = () => {
      this.camera.touchDrag = "peek";
      // Espiar com o dedo anda um pouco mais que o dedo (a tela do celular é pequena).
      this.camera.touchPanSpeed = TOUCH_PAN_SPEED;
      // Celular deitado: afastada para ver mais do mapa (a pinça continua valendo).
      this.camera.setZoom(touchZoom(this.scale.height));
      this.followLocalHero();
    };
    if (isTouchMode()) applyTouchMode();
    const offTouchMode = onTouchMode(applyTouchMode);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      events.off(TOUCH_EVENTS.move, onMove);
      events.off(TOUCH_EVENTS.attack, onAttack);
      events.off(TOUCH_EVENTS.attackAim, onAttackAim);
      events.off(TOUCH_EVENTS.aim, onAim);
      events.off(TOUCH_EVENTS.cast, onCast);
      events.off(TOUCH_EVENTS.center, onCenter);
      events.off(TOUCH_EVENTS.ping, onPing);
      events.off(SPECTATE_EVENT, onSpectate);
      events.off(TOUCH_EVENTS.recall, onRecall);
      events.off(TOUCH_EVENTS.consumable, onConsumable);
      offTouchMode();
    });
  }

  /** Sinal de um aliado (o servidor só manda os do meu time): marcador no mapa e aviso no HUD. */
  private onPing(ping: ServerEvents["ping"]): void {
    if (!isPingKind(ping.kind)) return;
    const name = this.room.state.players.get(ping.heroId)?.name ?? "";
    this.pingMarkers.push(new PingMarker(this, ping.kind, ping.targetId, ping.x, ping.y, name));
    this.game.events.emit(PING_EVENT, ping);
  }

  /** Marcadores de sinal: acompanham a unidade marcada (enquanto está à vista) e somem no fim. */
  private updatePings(): void {
    this.pingMarkers = this.pingMarkers.filter((m) => {
      if (m.expired) {
        m.destroy();
        return false;
      }
      m.update(m.targetId && this.targetable(m.targetId) ? this.drawnPosition(m.targetId) : undefined);
      return true;
    });
    this.drawPingWheel();
  }

  /** Marcas do Rasante: acompanham a unidade marcada (enquanto está à vista) e somem no fim. */
  private updateOwlMarks(now: number): void {
    this.owlMarks = this.owlMarks.filter((m) => {
      if (m.expired(now)) {
        m.destroy();
        return false;
      }
      m.update(this.targetable(m.targetId) ? this.drawnPosition(m.targetId) : undefined);
      return true;
    });
  }

  /** Marcas do Carcereiro e da Guardiã: acompanham as unidades (enquanto à vista) e somem no fim. */
  private updateUnitMarks(now: number): void {
    const pos = (id: string) => (this.targetable(id) || (this.heroes.has(id) && this.isDrawn(id)) ? this.drawnPosition(id) : undefined);
    this.unitMarks = this.unitMarks.filter((m) => {
      if (m.expired(now)) {
        m.destroy();
        return false;
      }
      m.update(pos);
      return true;
    });
  }

  /** Põe uma marca (troca a que tinha a mesma chave). */
  private addUnitMark(mark: UnitMark): void {
    this.dropUnitMark(mark.key);
    this.unitMarks.push(mark);
  }

  private dropUnitMark(key: string): void {
    this.unitMarks = this.unitMarks.filter((m) => {
      if (m.key !== key) return true;
      m.destroy();
      return false;
    });
  }

  /** Tira a marca do Rasante de uma unidade (gasta ou trocada por outra). */
  private dropOwlMark(targetId: string): void {
    this.owlMarks = this.owlMarks.filter((m) => {
      if (m.targetId !== targetId) return true;
      m.destroy();
      return false;
    });
  }

  /** Roda de sinais do PC, enquanto o Alt/G + botão esquerdo está apertado e o mouse arrastou. */
  private drawPingWheel(): void {
    const g = this.pingWheel;
    g.clear();
    const gesture = this.pingGesture;
    if (!gesture) return;
    const p = this.input.activePointer;
    const dx = p.x - gesture.screen.x;
    const dy = p.y - gesture.screen.y;
    if (Math.hypot(dx, dy) < PING_WHEEL_DEAD_ZONE / 2) return;
    // Tamanho de tela: divide pelo zoom da câmera.
    const k = 1 / this.cameras.main.zoom;
    const { x, y } = gesture.world;
    const r = PING_WHEEL_RADIUS * k;
    const chosen = pingFromDrag(dx, dy, !!gesture.enemyId);
    g.fillStyle(0x0b1020, 0.55).fillCircle(x, y, r);
    g.lineStyle(2 * k, 0xffffff, 0.35).strokeCircle(x, y, r).strokeCircle(x, y, PING_WHEEL_DEAD_ZONE * k);
    for (const option of PING_WHEEL) {
      const ox = x + Math.cos(option.angle) * r * 0.62;
      const oy = y + Math.sin(option.angle) * r * 0.62;
      const on = option.kind === chosen;
      if (on) g.fillStyle(PING_COLOR[option.kind], 0.3).fillCircle(ox, oy, 17 * k);
      drawPingIcon(g, option.kind, ox, oy, (on ? 22 : 16) * k, PING_COLOR[option.kind], on ? 1 : 0.6);
    }
    g.lineStyle(2 * k, PING_COLOR[chosen], 0.8).lineBetween(x, y, x + dx * k, y + dy * k);
  }

  /** Soltou o Alt/G + botão esquerdo: manda o sinal escolhido (no inimigo de onde começou, se for "atacar"). */
  private endPingGesture(p: Phaser.Input.Pointer): void {
    const gesture = this.pingGesture;
    if (!gesture || gesture.pointerId !== p.id) return;
    this.pingGesture = null;
    this.pingWheel.clear();
    const kind = pingFromDrag(p.x - gesture.screen.x, p.y - gesture.screen.y, !!gesture.enemyId);
    const targetId = kind === "atacar" ? gesture.enemyId : "";
    sendCommand(this.room, "ping", { kind, x: Math.round(gesture.world.x), y: Math.round(gesture.world.y), targetId });
  }

  /**
   * Toque: botão de sinais. "Atacar" marca o alvo travado (ou o do auto-ataque), se estiver à vista;
   * os outros, e "atacar" sem alvo, saem onde o herói está.
   */
  private touchPing(kind: PingKind): void {
    const state = this.room.state;
    const me = state.players?.get(this.room.sessionId);
    const view = this.heroes.get(this.room.sessionId)?.view;
    if (!me || !view || state.phase !== "playing") return;
    const targetId = kind === "atacar" ? ([this.touchLockId, me.targetId].find((id) => id && this.targetable(id)) ?? "") : "";
    const at = (targetId && this.drawnPosition(targetId)) || { x: view.x, y: view.y };
    sendCommand(this.room, "ping", { kind, x: Math.round(at.x), y: Math.round(at.y), targetId });
  }

  /** Manda a direção de andar (joystick ou WASD) quando ela muda. */
  private sendDir(dir: Vec): void {
    if (dir.x === this.sentDir.x && dir.y === this.sentDir.y) return;
    this.sentDir = dir;
    sendCommand(this.room, "moveDir", dir);
  }

  /**
   * Para onde o próprio herói está virado: a direção em que ele andou os últimos px (empurrões entre
   * unidades e o tremido da interpolação não contam). Com o joystick apertado, a do joystick.
   */
  private updateFacing(): void {
    const me = this.heroes.get(this.room.sessionId)?.view;
    if (!me) return;
    const pos = { x: me.x, y: me.y };
    if (!this.lastHeroPos) {
      // Começa virado para a base inimiga.
      this.facing = { x: this.room.state.players.get(this.room.sessionId)?.team === "red" ? -1 : 1, y: 0 };
      this.lastHeroPos = pos;
      return;
    }
    if (this.sentDir.x !== 0 || this.sentDir.y !== 0) {
      this.facing = this.sentDir;
      this.lastHeroPos = pos;
      return;
    }
    const next = updateHeading(this.lastHeroPos, pos, this.facing);
    this.lastHeroPos = next.anchor;
    this.facing = next.heading;
  }

  /**
   * Inimigos que os botões de toque podem escolher agora, nas posições desenhadas (o que o jogador
   * vê). Com `latest`, na posição do último estado do servidor, uns 100 ms à frente do desenho: é a
   * que as habilidades usam para mirar, para não sair atrás de quem está andando.
   */
  private touchCandidates(latest = false): Candidate[] {
    const state = this.room.state;
    const me = state.players.get(this.room.sessionId);
    if (!me) return [];
    const out: Candidate[] = [];
    for (const [id, entry] of this.heroes) {
      const hero = state.players.get(id);
      if (!hero || hero.team === me.team || !this.isDrawn(id)) continue;
      const at = latest ? hero : entry.view;
      out.push({ id, kind: "hero", x: at.x, y: at.y, hp: hero.hp, maxHp: hero.maxHp, radius: 0 });
    }
    // A casca é, para o inimigo, o próprio herói: conta como herói.
    state.decoys?.forEach((decoy, id) => {
      const view = this.decoys.get(id);
      if (!view || decoy.team === me.team) return;
      const at = latest ? decoy : view;
      out.push({ id, kind: "hero", x: at.x, y: at.y, hp: decoy.hp, maxHp: decoy.maxHp, radius: 0 });
    });
    for (const [id, entry] of this.minions) {
      const minion = state.minions.get(id);
      if (!minion || minion.dead || minion.team === me.team || entry.removedAt !== undefined) continue;
      const at = latest ? minion : entry.view;
      out.push({ id, kind: "minion", x: at.x, y: at.y, hp: minion.hp, maxHp: minion.maxHp, radius: 0 });
    }
    state.monsters?.forEach((monster, id) => {
      if (monster.dead) return;
      const view = this.camps.get(id)?.view ?? this.monsters.get(id);
      if (!view) return;
      const at = latest ? monster : view;
      out.push({ id, kind: "monster", x: at.x, y: at.y, hp: monster.hp, maxHp: monster.maxHp, radius: monsterRadius(monster.kind) });
    });
    state.towers.forEach((tower, id) => {
      if (tower.dead || tower.team === me.team || isTowerInvulnerable(state.towers.values(), tower)) return;
      out.push({ id, kind: "tower", x: tower.x, y: tower.y, hp: tower.hp, maxHp: tower.maxHp, radius: towerRadius(tower.tier) });
    });
    return out;
  }

  /** O próprio herói vivo na partida e onde ele está desenhado (os botões contam alcance dali). */
  private touchOrigin(): { hero: Hero; at: Vec } | undefined {
    const state = this.room.state;
    const hero = state.players?.get(this.room.sessionId);
    const view = this.heroes.get(this.room.sessionId)?.view;
    if (!hero || !view || hero.dead || state.phase !== "playing") return undefined;
    return { hero, at: { x: view.x, y: view.y } };
  }

  /**
   * Botão de ataque (ou de minion): escolhe o alvo e ataca; segurando, troca quando o alvo some.
   * Andando pelo joystick o herói não persegue (o servidor só bate no alcance): fora do alcance só
   * vale alvo à frente de para onde ele anda. Com `aim` (soltou depois de arrastar), o alvo é o mais
   * perto do ponto mirado; sem ninguém lá, o automático.
   */
  private touchAttack(kind: TouchAttackKind, repeat: boolean, aim?: Vec): void {
    const origin = this.touchOrigin();
    if (!origin) return;
    const { hero, at } = origin;
    const range = HEROES[hero.heroType as HeroType]?.range ?? 0;
    const heading = this.sentDir.x !== 0 || this.sentDir.y !== 0 ? this.sentDir : undefined;
    const acquire = Math.max(range, ATTACK_MOVE.acquireRadius);
    const candidates = this.touchCandidates();
    // Mirar escolhe e trava o alvo (mirar no vazio solta a trava); o botão de minion não mexe nela.
    if (aim) this.touchLockId = this.attackAimTarget(aim)?.target?.id ?? "";
    // Mirou e não tinha ninguém perto do ponto: vale o alvo automático (o Cancelar é que desiste).
    const locked = kind === "any" ? pickLockedTarget(at, candidates, this.touchLockId, range, acquire) : undefined;
    const target =
      locked ??
      (kind === "minion"
        ? pickLastHitTarget(at, candidates, range, heading ? range : acquire)
        : pickAttackTarget(at, candidates, range, acquire, heading));
    if (!target) {
      if (!repeat && this.time.now >= this.noTargetNoticeAt) {
        this.noTargetNoticeAt = this.time.now + NO_TARGET_NOTICE_MS;
        const msg = kind === "minion" ? "Nenhum minion por perto" : "Nenhum alvo por perto";
        this.game.events.emit(HUD_NOTICE, msg);
      }
      return;
    }
    if (target.id === hero.targetId) return;
    sendCommand(this.room, "attack", { targetId: target.id });
    showClickMarker(this, target.x, target.y, ATTACK_MARKER_COLOR);
  }

  /**
   * Solta o alvo travado quando ele morre, some (arbusto, torre que voltou a ser protegida) ou
   * passa de `lockKeepRadius`, ou quando o próprio herói morre.
   */
  private updateTouchLock(): void {
    if (!this.touchLockId) return;
    const origin = this.touchOrigin();
    if (!origin) {
      this.touchLockId = "";
      return;
    }
    const range = HEROES[origin.hero.heroType as HeroType]?.range ?? 0;
    const acquire = Math.max(range, ATTACK_MOVE.acquireRadius);
    if (!pickLockedTarget(origin.at, this.touchCandidates(), this.touchLockId, range, acquire)) this.touchLockId = "";
  }

  /** Mira arrastada do ataque: raio, ponto mirado (no mundo) e o inimigo que seria escolhido. */
  private attackAimTarget(drag: Vec): { radius: number; point: Vec; target?: Candidate } | undefined {
    const origin = this.touchOrigin();
    if (!origin) return undefined;
    const range = HEROES[origin.hero.heroType as HeroType]?.range ?? 0;
    const radius = attackAimRadius(range, ATTACK_MOVE.acquireRadius);
    const point = aimPoint(origin.at, drag, radius, "point");
    return { radius, point, target: pickAimedTarget(point, this.touchCandidates()) };
  }

  /**
   * Soltou o botão da habilidade. Arrastado: sai na mira. Tocado: deslocamento vai na direção do
   * joystick (se apertado) e as fugas, sem joystick, para onde o herói está virado; o resto vai no
   * alvo escolhido por `pickSkillTarget` (o do auto-ataque primeiro), na posição mais nova que o
   * servidor mandou, senão para onde o herói está virado (as curas do Monge, em cima dele).
   */
  private touchCast(slot: SkillSlot, drag: Vec | null): void {
    this.touchAim = null;
    if (!this.skillUsable(slot)) return;
    const origin = this.touchOrigin();
    if (!origin) return;
    const { hero, at } = origin;
    const kind = skillTargeting(hero.heroType, slot);
    const send = (p: Vec) => sendCommand(this.room, "cast", { slot, x: Math.round(p.x), y: Math.round(p.y) });
    if (kind === "self") return send(at);
    const range = SKILL_RANGE[hero.heroType as HeroType]?.[slot] ?? 0;
    if (drag) return send(aimPoint(at, drag, range, kind));

    const stick = this.sentDir.x !== 0 || this.sentDir.y !== 0 ? this.sentDir : undefined;
    const key = `${hero.heroType}:${slot}`;
    if (stick && isMobilitySkill(hero.heroType, slot)) return send(aimPoint(at, stick, range, "direction"));
    if (ESCAPE_SKILLS.has(key)) return send(aimPoint(at, this.facing, range, "direction"));
    if (ALLY_SKILLS.has(key)) return send(this.weakestAlly(hero, range) ?? at);
    // Alcance contado da posição mais nova do próprio herói (o servidor lança dali).
    const prefer = this.touchLockId || hero.targetId;
    const target = pickSkillTarget({ x: hero.x, y: hero.y }, this.touchCandidates(true), range, prefer);
    if (target) {
      // Habilidade que viaja ou cai depois: mira onde o alvo vai estar quando o golpe chegar.
      const timing = skillHitTiming(hero.heroType, slot);
      const velocity = timing ? this.unitVelocity(target.id) : undefined;
      return send(timing && velocity ? leadTarget({ x: hero.x, y: hero.y }, target, velocity, timing, aimLatencyMs(this.rtt.ms)) : target);
    }
    if (QUICK_CAST_ON_SELF.has(key)) return send(at);
    send(aimPoint(at, stick ?? this.facing, range, "direction"));
  }

  /** Herói aliado vivo (eu incluso) com menos vida proporcional a até `range` de mim, na posição mais nova. */
  private weakestAlly(me: { x: number; y: number; team: string }, range: number): Vec | undefined {
    let best: Vec | undefined;
    let bestRatio = Infinity;
    this.room.state.players?.forEach((h) => {
      if (h.dead || h.team !== me.team || Math.hypot(h.x - me.x, h.y - me.y) > range) return;
      const ratio = h.maxHp > 0 ? h.hp / h.maxHp : 1;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = { x: h.x, y: h.y };
      }
    });
    return best;
  }

  /** Velocidade (px/s) de uma unidade que anda, pelas últimas posições do servidor. */
  private unitVelocity(id: string): Vec | undefined {
    const buffer = this.heroes.get(id)?.buffer ?? this.minions.get(id)?.buffer ?? this.camps.get(id)?.buffer;
    return buffer?.velocity();
  }

  /**
   * Arma ou desarma o ataque-movimento. Armado, o botão esquerdo não arrasta a câmera (o clique é a
   * ordem); ao desarmar, ele volta a arrastar só depois de soltar o botão, para o clique não virar arraste.
   */
  /**
   * Esc (o HUD chama): desiste da mira de tecla e do ataque-movimento armado. True se havia algo
   * para desistir (aí o Esc não abre o menu da partida).
   */
  cancelAim(): boolean {
    const had = this.keyAim !== null || this.attackMoveArmed;
    this.keyAim = null;
    this.setAttackMoveArmed(false);
    return had;
  }

  private setAttackMoveArmed(armed: boolean): void {
    if (this.attackMoveArmed === armed) return;
    this.attackMoveArmed = armed;
    if (armed) {
      this.camera.leftButtonPans = false;
      return;
    }
    const restore = () => (this.camera.leftButtonPans = !this.attackMoveArmed);
    if (this.input.activePointer.isDown) this.input.once(Phaser.Input.Events.POINTER_UP, restore);
    else restore();
  }

  /** A + clique: no inimigo ataca ele; no chão anda até lá atacando o que encontrar. */
  private attackMoveAt(world: { x: number; y: number }): void {
    if (this.attackAt(world)) return;
    showClickMarker(this, world.x, world.y, ATTACK_MARKER_COLOR);
    sendCommand(this.room, "attackMove", world);
  }

  /** Ataca o inimigo sob o ponto, se houver um que possa levar dano. Devolve true se atacou. */
  private attackAt(world: { x: number; y: number }): boolean {
    const target = this.enemyAt(world.x, world.y);
    if (!target || target.blocked) return false;
    sendCommand(this.room, "attack", { targetId: target.id });
    showClickMarker(this, world.x, world.y, ATTACK_MARKER_COLOR);
    return true;
  }

  /** Clique direito ou toque no mapa: ataca o inimigo sob o ponto ou anda até lá. Devolve true se atacou. */
  private commandAt(world: { x: number; y: number }): boolean {
    if (this.attackAt(world)) return true;
    showClickMarker(this, world.x, world.y);
    sendCommand(this.room, "move", world);
    return false;
  }

  /** Dá para usar a habilidade agora? Se o servidor certamente vai recusar, avisa já. */
  private skillUsable(slot: SkillSlot): boolean {
    const state = this.room.state;
    const me = state.players?.get(this.room.sessionId);
    if (!me || state.phase !== "playing") return false;
    // Quase pronta (recarga ou atordoar acabando): manda assim mesmo, o servidor guarda e lança quando der.
    if (isCastBufferable(me, slot, state.time)) return true;
    const blocked = skillBlockedReason(me, slot, state.time);
    const notice = (msg: string) => this.game.events.emit(HUD_NOTICE, msg);
    const key = skillKey(slot, this.controls);
    if (blocked === "locked") notice(`${skillName(me.heroType, slot)} (${key}) libera no nível ${SKILL_UNLOCK_LEVEL[slot]}`);
    else if (blocked === "stunned") notice("Atordoado!");
    else if (blocked === "rooted") notice("Preso!");
    else if (blocked === "feared") notice("Com medo!");
    else if (blocked === "knocked") notice("Sendo arrastado!");
    else if (blocked === "flying") notice("Voando!");
    else if (blocked === "cooldown") notice(`${key} em recarga`);
    else if (blocked === "charge") notice(`Ultimate carregando: ${Math.floor((me.ultCharge ?? 1) * 100)}%`);
    else if (blocked === "mana") notice("Sem mana");
    if (blocked && blocked !== "dead") sfx.play("error");
    return !blocked;
  }

  /**
   * B (ou o botão): começa a voltar para a base; apertar de novo enquanto canaliza desiste. Se o
   * servidor certamente vai recusar, avisa e nem envia.
   */
  private recall(): void {
    const state = this.room.state;
    const me = state.players?.get(this.room.sessionId);
    if (!me || me.dead || state.phase !== "playing") return;
    const refuse = (msg: string) => {
      sfx.play("error");
      this.game.events.emit(HUD_NOTICE, msg);
    };
    if (me.recallUntil > 0) {
      sendCommand(this.room, "stop", {});
      return;
    }
    if (inShopZone(this.map, me.team, me.x, me.y)) return refuse("Você já está na base");
    if (isIncapacitated(me, state.time)) return refuse("Não dá para voltar agora");
    this.setAttackMoveArmed(false);
    sendCommand(this.room, "recall", {});
  }

  /** Tecla numérica (ou botão): usa o consumível. Se o servidor certamente vai recusar, avisa e nem envia. */
  private useConsumable(id: ConsumableId): void {
    const state = this.room.state;
    const me = state.players?.get(this.room.sessionId);
    if (!me || state.phase !== "playing") return;
    const blocked = consumableUseBlockedReason(me, id, state.time);
    if (blocked === "dead" || blocked === "unknown") return;
    if (blocked) {
      sfx.play("error");
      this.game.events.emit(HUD_NOTICE, blocked === "none" ? `Sem ${CONSUMABLES[id].name.toLowerCase()}: compre na loja (I)` : "A poção ainda está fazendo efeito");
      return;
    }
    sfx.play("heal");
    sendCommand(this.room, "useConsumable", { id });
  }

  /**
   * Tecla da habilidade apertada (PC). Em volta de si: lança na hora. As outras começam a mira, que
   * lança ao soltar (apertar outra troca a mira). Travada pelo nível: avisa e nem mira; recarga e
   * mana são conferidas ao soltar, quando ela pode já ter voltado.
   */
  private pressSkillKey(slot: SkillSlot): void {
    const state = this.room.state;
    const me = state.players?.get(this.room.sessionId);
    if (!me || me.dead || state.phase !== "playing") return;
    const cursor = this.toWorld(this.input.activePointer);
    if (skillTargeting(me.heroType, slot) === "self") {
      this.keyAim = null;
      this.castSkill(slot, cursor);
      return;
    }
    if (skillBlockedReason(me, slot, state.time) === "locked") {
      this.skillUsable(slot);
      return;
    }
    this.keyAim = slot;
  }

  /** Mira da tecla segurada no formato da do toque: do herói até o cursor, dividido pelo alcance. */
  private keyAimDrag(slot: SkillSlot, hero: Vec, heroType: string): { slot: SkillSlot; drag: Vec } {
    const cursor = this.toWorld(this.input.activePointer);
    const range = SKILL_RANGE[heroType as HeroType]?.[slot] ?? 0;
    const dx = cursor.x - hero.x;
    const dy = cursor.y - hero.y;
    const len = Math.hypot(dx, dy);
    if (range <= 0 || len < 1e-6) return { slot, drag: { x: 0, y: 0 } };
    const scale = Math.min(len, range) / len / range;
    return { slot, drag: { x: dx * scale, y: dy * scale } };
  }

  /** Habilidade no ponto (cursor ou toque). Se o servidor certamente vai recusar, avisa e nem envia. */
  private castSkill(slot: SkillSlot, at: { x: number; y: number }): void {
    if (!this.skillUsable(slot)) return;
    sendCommand(this.room, "cast", { slot, ...at });
  }

  /** Efeito visual e som de uma habilidade (evento do servidor). */
  private showSkill(skill: ServerEvents["skill"]): void {
    const { x, y, radius } = skill;
    // As minhas no volume cheio; as dos outros mais baixas, para a briga não virar barulho.
    const volume = skill.heroId === this.room.sessionId ? 1 : OTHER_SKILL_VOLUME;
    const play = (name: SoundName, px: number, py: number) => this.playAt(name, px, py, volume);
    switch (skill.kind) {
      case "investida":
      case "passo":
      case "pirueta":
      case "rasante": {
        // O rastro sai de onde o herói está sendo desenhado agora até o fim do salto.
        const from = this.drawnPosition(skill.heroId);
        if (from) showDashTrail(this, from.x, from.y, x, y);
        play("dash", x, y);
        return;
      }
      case "meteoroAviso":
        // O aviso aparece na hora: é ele que dá tempo de fugir.
        showMeteorWarning(this, x, y, radius, SKILLS.meteoroDelaySeconds * 1000);
        play("fireball", x, y);
        return;
      case "retorno": {
        // Some de onde estava (só se eu o via: escondido no arbusto não entrega) e aparece na base.
        const color = this.room.state.players?.get(skill.heroId)?.team === "red" ? 0xff9a8a : 0x9fd0ff;
        if (skill.fromX !== undefined && skill.fromY !== undefined && this.isDrawn(skill.heroId)) {
          showRecall(this, skill.fromX, skill.fromY, color);
          play("magic", skill.fromX, skill.fromY);
        }
        showRecall(this, x, y, color);
        play("ready", x, y);
        return;
      }
      case "golpeAviso":
        // Ciclope prestes a bater no chão: mesma marca do meteoro, também na hora.
        showMeteorWarning(this, x, y, radius, MONSTER.slamDelaySeconds * 1000);
        play("magic", x, y);
        return;
      case "fumaca": {
        // Fumaça onde o Ninja está sendo desenhado agora e onde ele aparece.
        const from = this.drawnPosition(skill.heroId);
        if (from) showSmokeBomb(this, from.x, from.y);
        showSmokeBomb(this, x, y);
        play("smoke", x, y);
        return;
      }
      case "marcaAviso": {
        if (!skill.targetId) return;
        const until = performance.now() + SKILLS.marcaWindupSeconds * 1000;
        this.addUnitMark(new DeathMarkPending(this, skill.heroId, skill.targetId, until));
        play("magic", x, y);
        return;
      }
      case "marcaFalha":
        this.dropUnitMark(`marca:${skill.heroId}`);
        return;
      case "marca": {
        this.dropUnitMark(`marca:${skill.heroId}`);
        const from = this.drawnPosition(skill.heroId);
        if (from) showSmokeBomb(this, from.x, from.y);
        showDeathMark(this, x, y);
        play("smoke", x, y);
        return;
      }
      case "santuario":
        // Fica no chão o tempo todo em que cura; aparece na hora para os dois times verem.
        showSanctuary(this, x, y, radius, SKILLS.santuarioSeconds * 1000);
        play("magic", x, y);
        return;
      case "tempestade":
        showStorm(this, x, y, radius, SKILLS.tempestadeSeconds * 1000);
        play("magic", x, y);
        return;
      case "decretoAviso":
        // O aviso aparece na hora: é ele que dá tempo de sair.
        showDecreeWarning(this, x, y, radius, SKILLS.decretoCenterRadius, SKILLS.decretoDelaySeconds * 1000);
        play("magic", x, y);
        return;
      case "chamado": {
        // A Princesa avança até o herói atingido, num rastro de luz.
        const from = this.drawnPosition(skill.heroId);
        if (from) showRoyalCharge(this, from.x, from.y, x, y);
        play("dash", x, y);
        return;
      }
      case "troca": {
        // A casca aparece na hora (no mesmo patch em que ele some): as escamas também.
        showSkinShed(this, skill.fromX ?? x, skill.fromY ?? y, x, y);
        play("smoke", skill.fromX ?? x, skill.fromY ?? y);
        return;
      }
      case "casca":
        // Junto com a casca sumindo do estado.
        showPoisonCloud(this, x, y, radius, SKILLS.cascaCloudSeconds * 1000);
        play("smoke", x, y);
        return;
      case "salto": {
        // Marca onde ele vai cair, pelo tempo do salto.
        const from = this.drawnPosition(skill.heroId) ?? { x, y };
        const ms = (Math.hypot(x - from.x, y - from.y) / SKILLS.saltoSpeed) * 1000 + REMOTE_DELAY_MS;
        showLeapTarget(this, x, y, radius, ms);
        play("dash", from.x, from.y);
        return;
      }
      case "voo":
      case "pouso": {
        // Penas onde ela levanta voo e onde pousa (só se eu a via: no arbusto não entrega).
        if (!this.isDrawn(skill.heroId)) return;
        const at = this.drawnPosition(skill.heroId) ?? { x, y };
        showTakeoff(this, at.x, at.y);
        play(skill.kind === "voo" ? "smoke" : "dash", at.x, at.y);
        return;
      }
      case "mergulhoAviso": {
        // Ela some de onde estava (se eu a via) e a sombra aparece na hora onde vai cair: é o aviso.
        const from = this.drawnPosition(skill.heroId);
        if (from && this.isDrawn(skill.heroId)) showTakeoff(this, from.x, from.y);
        showDiveWarning(this, x, y, radius, SKILLS.mergulhoCenterRadius, SKILLS.mergulhoSeconds * 1000);
        play("smoke", x, y);
        return;
      }
      case "marcaCoruja": {
        if (!skill.targetId) return;
        // Uma marca por Coruja: a nova troca a anterior.
        for (const m of this.owlMarks.filter((m) => m.targetId === skill.targetId)) this.dropOwlMark(m.targetId);
        this.owlMarks.push(new OwlMark(this, skill.targetId, performance.now() + SKILLS.rasanteMarkSeconds * 1000));
        play("hit", x, y);
        return;
      }
      case "marcaGasta": {
        if (skill.targetId) this.dropOwlMark(skill.targetId);
        const at = (skill.targetId && this.drawnPosition(skill.targetId)) || { x, y };
        showMarkBurst(this, at.x, at.y);
        play("hurt", at.x, at.y);
        return;
      }
      case "grilhao": {
        if (!skill.targetId) return;
        const until = performance.now() + SKILLS.grilhoesSeconds * 1000;
        this.addUnitMark(new ShackleMark(this, skill.targetId, skill.stacks ?? 1, until));
        return;
      }
      case "grilhaoPreso": {
        if (!skill.targetId) return;
        this.dropUnitMark(`grilhao:${skill.targetId}`);
        const at = this.drawnPosition(skill.targetId) ?? { x, y };
        showShackleLock(this, at.x, at.y);
        play("hurt", at.x, at.y);
        return;
      }
      case "elo": {
        if (!skill.targetId) return;
        const until = performance.now() + SKILLS.eloSeconds * 1000;
        this.addUnitMark(new ChainMark(this, skill.heroId, skill.targetId, until, SKILLS.eloBreakRange));
        play("hit", x, y);
        return;
      }
      case "eloFim":
        this.dropUnitMark(`elo:${skill.heroId}`);
        return;
      case "eloPuxao": {
        this.dropUnitMark(`elo:${skill.heroId}`);
        const from = (skill.targetId && this.drawnPosition(skill.targetId)) || { x: skill.fromX ?? x, y: skill.fromY ?? y };
        showChainPull(this, from.x, from.y, x, y);
        play("dash", x, y);
        return;
      }
      case "sentenca": {
        if (!skill.targetId) return;
        this.addUnitMark(new SentenceMark(this, skill.targetId, performance.now() + SKILLS.sentencaSeconds * 1000));
        play("magic", x, y);
        return;
      }
      case "sentencaCumprida":
        if (skill.targetId) this.dropUnitMark(`sentenca:${skill.targetId}`);
        showSentenceDone(this, x, y);
        play("kill", x, y);
        return;
      case "bolha": {
        if (!skill.targetId) return;
        // Um pouco mais que o escudo: quem tira a bolha é o estouro que o servidor manda.
        this.addUnitMark(new BubbleMark(this, skill.targetId, performance.now() + SKILLS.bolhaSeconds * 1000 + 500));
        play("heal", x, y);
        return;
      }
      case "bolhaEstoura": {
        if (skill.targetId) this.dropUnitMark(`bolha:${skill.targetId}`);
        const at = (skill.targetId && this.isDrawn(skill.targetId) && this.drawnPosition(skill.targetId)) || { x, y };
        showBubblePop(this, at.x, at.y, radius);
        if (radius > 0) play("smoke", at.x, at.y);
        return;
      }
      case "milCortes": {
        // Ida (x, y = ponta) e volta (x, y = ponto de partida): cortes de onde ele está sendo desenhado.
        const from = this.drawnPosition(skill.heroId);
        if (from) showBladeTrail(this, from.x, from.y, x, y);
        play("dash", x, y);
        return;
      }
    }
    // Os outros acontecem no mesmo atraso em que as unidades estão sendo desenhadas.
    this.time.delayedCall(REMOTE_DELAY_MS, () => {
      switch (skill.kind) {
        case "escudo": {
          const at = this.drawnPosition(skill.heroId) ?? { x, y };
          showShield(this, at.x, at.y);
          play("ready", at.x, at.y);
          break;
        }
        case "sismo":
        case "golpe":
          showShockwave(this, x, y, radius);
          play("explosion", x, y);
          this.shake(x, y, 180, 0.004);
          break;
        case "geada":
          showFrost(this, x, y, radius);
          play("hit", x, y);
          break;
        case "meteoro":
          showExplosion(this, x, y, radius);
          play("explosion", x, y);
          this.shake(x, y, 220, 0.006);
          break;
        case "cacador":
          showHunterHit(this, x, y);
          play("hit", x, y);
          break;
        case "palma":
          showHealBurst(this, x, y, radius);
          play("heal", x, y);
          break;
        case "bencao": {
          const at = this.drawnPosition(skill.heroId) ?? { x, y };
          showBlessing(this, at.x, at.y, radius);
          play("magic", at.x, at.y);
          break;
        }
        case "corte": {
          const ox = skill.fromX ?? x;
          const oy = skill.fromY ?? y;
          showSlashArc(this, ox, oy, x - ox, y - oy, radius, SKILLS.corteAngle);
          play("arrow", ox, oy);
          break;
        }
        case "sede": {
          const at = this.drawnPosition(skill.heroId) ?? { x, y };
          showBloodlust(this, at.x, at.y);
          play("ready", at.x, at.y);
          break;
        }
        case "raio":
          showLightning(this, skill.fromX ?? x, skill.fromY ?? y, x, y);
          play("magic", x, y);
          break;
        case "raizes":
          showRoots(this, x, y, radius);
          play("hit", x, y);
          break;
        case "trovao":
          // Sem som: são 6 raios em 3 s, e a Tempestade já soou ao ser lançada.
          showThunderStrike(this, x, y, radius);
          break;
        case "brado": {
          const at = this.drawnPosition(skill.heroId) ?? { x, y };
          showRoyalShout(this, at.x, at.y, radius);
          play("ready", at.x, at.y);
          break;
        }
        case "decreto":
          showDecree(this, x, y, radius, SKILLS.decretoCenterRadius);
          play("explosion", x, y);
          this.shake(x, y, 160, 0.004);
          break;
        case "erupcao": {
          const from = this.drawnPosition(skill.heroId) ?? { x: skill.fromX ?? x, y: skill.fromY ?? y };
          showEruption(this, from.x, from.y, x, y);
          play("magic", x, y);
          break;
        }
        case "saltoImpacto":
          showLeapImpact(this, x, y, radius);
          play("explosion", x, y);
          this.shake(x, y, 120, 0.003);
          break;
        case "grito": {
          const at = this.drawnPosition(skill.heroId) ?? { x, y };
          showWarCry(this, at.x, at.y, radius);
          play("hurt", at.x, at.y);
          break;
        }
        case "imortal": {
          const at = this.drawnPosition(skill.heroId) ?? { x, y };
          showUndying(this, at.x, at.y);
          play("ready", at.x, at.y);
          break;
        }
        case "leque": {
          const at = this.drawnPosition(skill.heroId) ?? { x, y };
          showBladeFan(this, at.x, at.y);
          play("arrow", at.x, at.y);
          break;
        }
        case "bumerangue":
          showBoomerangCrit(this, x, y);
          play("hit", x, y);
          break;
        case "acoite": {
          const ox = skill.fromX ?? x;
          const oy = skill.fromY ?? y;
          showChainLash(this, ox, oy, x - ox, y - oy, radius, SKILLS.acoiteAngle);
          play("arrow", ox, oy);
          break;
        }
        case "ressaca":
          showSplash(this, x, y);
          play("hurt", x, y);
          this.shake(x, y, 100, 0.003);
          break;
        case "mergulho":
          showDiveImpact(this, x, y, radius);
          play("explosion", x, y);
          this.shake(x, y, 140, 0.004);
          break;
        default:
          showExplosion(this, x, y, radius);
          play("explosion", x, y);
      }
    });
  }

  private onScreen(x: number, y: number): boolean {
    return this.cameras.main.worldView.contains(x, y);
  }

  /**
   * Torre caiu: explosão pequena e tremor leve se estiver na tela. Nexus: a câmera desliza até ele,
   * explosões em sequência com tremor, e o HUD segura a tela de fim até acabar (`NEXUS_FALL_MS`).
   */
  private onStructureFell(view: TowerView, nexus: boolean): void {
    const { x, y } = view.center;
    const depth = view.depth + 0.01;
    if (!nexus) {
      if (!this.onScreen(x, y)) return;
      showTowerCollapse(this, x, y, depth);
      this.playAt("explosion", x, y);
      this.shake(x, y, 200, 0.004);
      return;
    }
    this.game.events.emit(NEXUS_FALL_EVENT);
    // A partida acabou: a câmera deixa o herói (ou o aliado acompanhado) e vai até o nexus.
    this.spectating = "";
    this.camera.follow(undefined);
    const cam = this.cameras.main;
    const from = { x: cam.midPoint.x, y: cam.midPoint.y };
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: NEXUS_PAN_MS,
      ease: "Sine.InOut",
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 1;
        this.camera.centerOn(from.x + (x - from.x) * t, from.y + (y - from.y) * t);
      },
    });
    const shake = getSettings().screenShake;
    showNexusFall(this, x, y, depth, (final) => {
      sfx.play(final ? "towerDown" : "explosion", final ? 1 : 0.7);
      if (shake) cam.shake(final ? 450 : 160, final ? 0.012 : 0.005);
    });
  }

  /** Tremor de tela num impacto que está na tela (dá para desligar nas Configurações). */
  private shake(x: number, y: number, durationMs: number, intensity: number): void {
    if (getSettings().screenShake && this.onScreen(x, y)) this.cameras.main.shake(durationMs, intensity);
  }

  private toWorld(p: Phaser.Input.Pointer): { x: number; y: number } {
    const world = p.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    return { x: Math.round(world.x), y: Math.round(world.y) };
  }

  /**
   * Inimigo vivo sob o ponto, pelo corpo desenhado (o que o jogador vê, da cabeça aos pés).
   * Heróis e minions têm prioridade sobre torres; entre eles, o mais perto do centro do corpo vence.
   */
  private enemyAt(x: number, y: number): PointerTarget | undefined {
    const state = this.room.state;
    const me = state.players?.get(this.room.sessionId);
    if (!me) return undefined;

    let best: PointerTarget | undefined;
    let bestScore = Infinity;
    const consider = (id: string, unit: Targetable) => {
      const score = bodyHit(unit, x, y, CLICK_SLOP);
      if (score !== undefined && score < bestScore) {
        bestScore = score;
        best = { id, blocked: false };
      }
    };
    for (const [id, entry] of this.heroes) {
      const hero = state.players.get(id);
      if (hero && hero.team !== me.team && this.isDrawn(id)) consider(id, entry.view);
    }
    for (const [id, entry] of this.minions) {
      const minion = state.minions.get(id);
      if (minion && minion.team !== me.team) consider(id, entry.view);
    }
    for (const [id, view] of this.monsters) {
      if (state.monsters.get(id)?.dead === false) consider(id, view);
    }
    for (const [id, entry] of this.camps) {
      if (state.monsters.get(id)?.dead === false) consider(id, entry.view);
    }
    for (const [id, view] of this.decoys) {
      if (state.decoys?.get(id)?.team !== me.team) consider(id, view);
    }
    if (best) return best;

    for (const [id, view] of this.towers) {
      const tower = state.towers.get(id);
      if (!tower || tower.dead || tower.team === me.team) continue;
      if (bodyHit(view, x, y, CLICK_SLOP) !== undefined) {
        return { id, blocked: isTowerInvulnerable(state.towers.values(), tower) };
      }
    }
    return undefined;
  }

  private recordSnapshots(state: MatchState): void {
    const now = performance.now();

    const viewerTeam = state.players.get(this.room.sessionId)?.team ?? "";
    state.players.forEach((hero, id) => {
      let entry = this.heroes.get(id);
      if (!entry) {
        const isLocal = id === this.room.sessionId;
        entry = { view: new HeroView(this, hero, isLocal), buffer: new SnapshotBuffer() };
        this.heroes.set(id, entry);
        // A câmera começa no próprio herói assim que ele aparece no estado.
        if (isLocal) this.camera.centerOn(hero.x, hero.y);
      }
      entry.buffer.push(now, hero.x, hero.y);
      entry.view.syncStats(hero, state.time, viewerTeam);
    });
    for (const [id, entry] of this.heroes) {
      if (!state.players.has(id)) {
        entry.view.destroy();
        this.heroes.delete(id);
      }
    }

    // Aviso de último golpe: quanto um auto-ataque do próprio herói tira agora (0 = morto ou fora).
    const me = state.players.get(this.room.sessionId);
    const myHit = me && !me.dead && state.phase === "playing" ? heroAttackDamage(me, state.time) : 0;
    const lethal = (hp: number, empowered = false) => myHit > 0 && isLethalHit(hp, myHit, empowered);

    state.minions.forEach((minion, id) => {
      let entry = this.minions.get(id);
      if (!entry) {
        entry = { view: new MinionView(this, minion.kind, minion), buffer: new SnapshotBuffer() };
        this.minions.set(id, entry);
      }
      entry.buffer.push(now, minion.x, minion.y);
      const empowered = isMinionEmpowered(minion, state.players.values(), state.time);
      const enemy = !!me && minion.team !== me.team && !minion.dead;
      entry.view.sync(minion, state.time, empowered, enemy && lethal(minion.hp, empowered));
    });
    for (const [id, entry] of this.minions) {
      if (!state.minions.has(id) && entry.removedAt === undefined) entry.removedAt = now;
    }

    // Torres não andam: sem interpolação, só HP, escudo e escombros.
    state.towers.forEach((tower, id) => {
      let view = this.towers.get(id);
      if (!view) {
        view = new TowerView(this, tower);
        this.towers.set(id, view);
      }
      if (view.sync(tower, isTowerInvulnerable(state.towers.values(), tower))) this.onStructureFell(view, tower.tier === "nexus");
    });

    // O Ciclope fica parado no covil (sem interpolação); os dos acampamentos andam.
    state.monsters?.forEach((monster, id) => {
      if (isCampMonsterKind(monster.kind)) {
        let entry = this.camps.get(id);
        if (!entry) {
          entry = { view: new CampMonsterView(this, monster), buffer: new SnapshotBuffer() };
          this.camps.set(id, entry);
        }
        // Acabou de nascer em casa: esquece onde morreu, para não deslizar até lá. Os filhos do
        // Slime nascem onde ele morreu, com um respingo.
        if (entry.view.sync(monster, !monster.dead && lethal(monster.hp))) {
          entry.buffer = new SnapshotBuffer();
          if (monster.kind === "slimeMini") showSlimeSplit(this, monster.x, monster.y);
        }
        entry.buffer.push(now, monster.x, monster.y);
        return;
      }
      let view = this.monsters.get(id);
      if (!view) {
        view = new MonsterView(this, monster);
        this.monsters.set(id, view);
      }
      view.sync(monster, state.time);
    });

    // Casca da Troca de pele: igual ao dono, sólida para todos (o dono camuflado é que fica translúcido
    // para o próprio time, então a casca não pode parecer escondida também).
    state.decoys?.forEach((decoy, id) => {
      const owner = state.players.get(decoy.ownerId);
      if (!owner) return;
      let view = this.decoys.get(id);
      if (!view) {
        view = new HeroView(this, decoyLook(owner, decoy), false);
        view.setPosition(decoy.x, decoy.y);
        const ownerView = this.heroes.get(decoy.ownerId)?.view;
        if (ownerView) view.direction = ownerView.direction;
        this.decoys.set(id, view);
      }
      view.syncStats(decoyLook(owner, decoy), state.time, viewerTeam);
    });
    for (const [id, view] of this.decoys) {
      if (!state.decoys?.has(id)) {
        view.destroy();
        this.decoys.delete(id);
      }
    }

    const zoneCenter = state.gameMode === "zona" ? this.map.zones[0] : undefined;
    if (zoneCenter) (this.zone ??= new ZoneView(this, zoneCenter)).sync(state, this.time.now);
    const mine = state.gameMode === "gemas" ? this.map.gemMine : undefined;
    if (mine) {
      (this.gemField ??= new GemField(this, mine)).sync(state, this.time.now);
      const myGems = state.players.get(this.room.sessionId)?.gems ?? 0;
      if (myGems > this.myGems) sfx.play("gold");
      this.myGems = myGems;
    }

    state.runes?.forEach((rune, id) => {
      let view = this.runes.get(id);
      if (!view) {
        view = new RuneView(this, rune);
        this.runes.set(id, view);
      }
      view.sync(rune, state.time);
    });

    state.projectiles.forEach((p, id) => {
      let entry = this.projectiles.get(id);
      if (!entry) {
        // Teleguiado mira na unidade; skillshot, no ponto final.
        const aim = p.targetId ? this.drawnPosition(p.targetId) : { x: p.targetX, y: p.targetY };
        entry = { view: new ProjectileView(this, p, aim), buffer: new SnapshotBuffer() };
        this.projectiles.set(id, entry);
        this.projectileSound(p.kind, p.targetId, p.x, p.y);
        if (p.kind !== "tower") {
          const { x, y, ownerTeam, targetId, targetX, targetY } = p;
          // No mesmo atraso em que as unidades estão sendo desenhadas.
          this.time.delayedCall(REMOTE_DELAY_MS, () => this.shooterPose(x, y, ownerTeam, targetId, targetX, targetY));
        }
      }
      entry.buffer.push(now, p.x, p.y);
    });
    for (const [id, entry] of this.projectiles) {
      if (!state.projectiles.has(id) && entry.removedAt === undefined) entry.removedAt = now;
    }
  }

  /**
   * Cura de habilidade: "+N" verde em cima do herói. A cura fora de combate da arena (um pulso por
   * segundo, sourceId "regen") sai menor, mais clara e sem som.
   */
  private showHeal(heal: ServerEvents["heal"]): void {
    const view = this.heroes.get(heal.targetId)?.view;
    if (!view || !this.isDrawn(heal.targetId)) return;
    if (heal.sourceId === "regen") {
      showFloatingText(this, view.x, view.y, `+${heal.amount}`, "#b6ffc4", 12);
      return;
    }
    if (heal.targetId === this.room.sessionId) sfx.play("heal");
    showFloatingText(this, view.x, view.y, `+${heal.amount}`, "#6dff8a", 16);
  }

  private showHit(hit: ServerEvents["hit"]): void {
    const view =
      this.heroes.get(hit.targetId)?.view ??
      this.minions.get(hit.targetId)?.view ??
      this.towers.get(hit.targetId) ??
      this.monsters.get(hit.targetId) ??
      this.camps.get(hit.targetId)?.view;
    if (!view) return;
    // Inimigo escondido num arbusto levou dano (de uma skillshot): nada aparece onde ele está.
    if (this.heroes.has(hit.targetId) && !this.isDrawn(hit.targetId)) return;
    // Golpe corpo a corpo: quem bateu faz a pose de ataque agora (à distância, foi no disparo).
    if (this.isMelee(hit.sourceId)) this.attackPose(hit.sourceId, view.x, view.y);
    view.flash();
    const mine = hit.sourceId === this.room.sessionId;
    const onMe = hit.targetId === this.room.sessionId;
    // Som só no que importa: golpe meu em herói e golpe de herói, torre ou Ciclope em mim. Minion
    // e acampamento batem o tempo todo e ficam mudos.
    const onHero = this.heroes.has(hit.targetId);
    if (onMe && (this.heroes.has(hit.sourceId) || this.towers.has(hit.sourceId) || this.monsters.has(hit.sourceId))) {
      sfx.play("hurt");
    } else if (mine && onHero) sfx.play("hit");
    // Dano em minion só aparece se fui eu que bati, para não poluir a tela.
    if (this.minions.has(hit.targetId) && !mine) return;
    // Golpe de herói que eu levo ou dou fica maior e mais visível; o crítico, maior ainda e laranja.
    const size = (onHero ? 18 : 14) + (hit.crit ? 6 : 0);
    const color = onMe ? "#ff6b6b" : hit.crit ? "#ffa53a" : mine ? "#fff3b0" : "#ffffff";
    showFloatingText(this, view.x, view.y, hit.crit ? `-${hit.amount}!` : `-${hit.amount}`, color, size);
  }

  private isMelee(unitId: string): boolean {
    const hero = this.room.state.players?.get(unitId);
    if (hero) return (HEROES[hero.heroType as HeroType]?.range ?? 0) <= MELEE_MAX_RANGE;
    if (this.monsters.has(unitId) || this.camps.has(unitId)) return true; // monstros acertam na hora, sem projétil
    const kind = this.minions.get(unitId)?.view.kind;
    return kind === "melee" || kind === "super";
  }

  private attackPose(unitId: string, toX: number, toY: number): void {
    (
      this.heroes.get(unitId)?.view ??
      this.minions.get(unitId)?.view ??
      this.monsters.get(unitId) ??
      this.camps.get(unitId)?.view
    )?.attack(toX, toY);
  }

  /** Projétil novo: a unidade do time que está onde ele nasceu faz a pose de ataque. */
  private shooterPose(x: number, y: number, team: string, targetId: string, targetX: number, targetY: number): void {
    const state = this.room.state;
    let shooter: string | undefined;
    let best = SHOOTER_SLOP;
    const consider = (id: string, vx: number, vy: number) => {
      const d = Math.hypot(vx - x, vy - y);
      if (d < best) {
        best = d;
        shooter = id;
      }
    };
    for (const [id, e] of this.heroes) if (state.players.get(id)?.team === team) consider(id, e.view.x, e.view.y);
    for (const [id, e] of this.minions) if (state.minions.get(id)?.team === team) consider(id, e.view.x, e.view.y);
    if (!shooter) return;
    const target = this.drawnPosition(targetId) ?? { x: targetX, y: targetY };
    this.attackPose(shooter, target.x, target.y);
  }

  /**
   * Som de um projétil novo: torre atirando em mim e projéteis de habilidade na tela (os meus mais
   * altos). Ataque básico à distância não soa: é o tempo todo.
   */
  private projectileSound(kind: string, targetId: string, x: number, y: number): void {
    const myId = this.room.sessionId;
    if (kind === "tower") {
      if (targetId === myId) sfx.play("tower");
      return;
    }
    const me = this.heroes.get(myId);
    const fromMe = !!me && Math.hypot(me.view.x - x, me.view.y - y) < 30;
    const volume = fromMe ? 1 : OTHER_SKILL_VOLUME;
    if (kind === "fireball") this.playAt("fireball", x, y, volume);
    else if (kind === "arrow" || kind === "cacador" || kind === "shuriken" || kind === "chamado" || kind === "cuspeVenenoso") {
      this.playAt("arrow", x, y, volume);
    } else if (kind === "jato" || kind === "maremoto") this.playAt("magic", x, y, volume);
  }

  /** Toca um som do mundo só se o ponto estiver na tela (com folga), mais baixo longe do centro. */
  private playAt(name: SoundName, x: number, y: number, volume = 1): void {
    const view = this.cameras.main.worldView;
    const margin = 200;
    if (x < view.x - margin || x > view.right + margin || y < view.y - margin || y > view.bottom + margin) return;
    const d = Math.hypot(x - view.centerX, y - view.centerY);
    sfx.play(name, volume * Phaser.Math.Clamp(1.2 - d / 900, 0.3, 1));
  }

  /**
   * Morto: leva a câmera ao próximo aliado vivo (`id`, se dado e válido). Devolve se levou; vivo, ou
   * sem aliado vivo, não faz nada (a tecla volta a valer para o próprio herói).
   */
  private spectateNext(id?: string): boolean {
    const state = this.room.state;
    const me = state.players?.get(this.room.sessionId);
    if (!me?.dead || state.phase !== "playing") return false;
    const target = id ?? nextSpectateTarget(state.players.values(), me.id, me.team, this.spectating);
    const ally = target ? state.players.get(target) : undefined;
    if (!ally || ally.dead || ally.team !== me.team || ally.id === me.id) return false;
    this.spectating = ally.id;
    this.camera.follow(() => {
      const entry = this.heroes.get(ally.id);
      return entry && { x: entry.view.x, y: entry.view.y };
    });
    return true;
  }

  /** A cada quadro: renasceu, o aliado acompanhado morreu ou saiu — passa ao próximo ou volta ao próprio herói. */
  private updateSpectate(me: Hero | undefined): void {
    if (!this.spectating) return;
    const ally = this.room.state.players?.get(this.spectating);
    if (me?.dead && ally && !ally.dead) return;
    if (me?.dead && this.spectateNext()) return;
    this.spectating = "";
    // Volta ao jeito de sempre: presa no herói (WASD, toque, câmera presa) ou centralizada nele.
    if (this.controls === "wasd" || isTouchMode() || loadCameraLock()) this.followLocalHero();
    else {
      this.camera.follow(undefined);
      this.centerOnLocalHero();
    }
  }

  private centerOnLocalHero(): void {
    const entry = this.heroes.get(this.room.sessionId);
    if (entry) this.camera.centerOn(entry.view.x, entry.view.y);
  }

  /** Prende a câmera no próprio herói (toque: o botão de centralizar religa isso). */
  private followLocalHero(): void {
    this.camera.follow(() => {
      const entry = this.heroes.get(this.room.sessionId);
      return entry && { x: entry.view.x, y: entry.view.y };
    });
  }
}
