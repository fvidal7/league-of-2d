import Phaser from "phaser";
import {
  CONSUMABLES,
  HEROES,
  RECALL,
  SKILL_SLOTS,
  SKILL_UNLOCK_LEVEL,
  inShopZone,
  isCastBufferable,
  isIncapacitated,
  isUltUncharged,
  skillBlockedReason,
  skillCooldownMs,
  skillReadyAt,
  skillTargeting,
  type HeroType,
  type SkillSlot,
  MAPS,
  type GameMap,
  type PingKind,
  PING_LABEL,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { sfx } from "../audio/sfx";
import { joystickDirection, skillAimDrag, type Vec } from "../input/autoTarget";
import { TOUCH_EVENTS, type TouchAttackKind } from "../input/touch";
import { skillTexture, UI } from "../gfx/assets";
import { drawPingIcon, PING_COLOR } from "../gfx/pingStyle";
import { UI_FONT } from "../theme";
import type { Insets } from "./safeArea";
import { hudPoint, roundIconTexture, woodButton } from "./uiKit";

/** Joystick: raio da base, do pino e margem até o canto inferior esquerdo. */
const JOY_RADIUS = 56;
const KNOB_RADIUS = 24;
const JOY_MARGIN = 22;
/** Área que pega o polegar esquerdo: bem maior que a base desenhada (o polegar erra pouco). */
const JOY_ZONE = JOY_RADIUS * 2.6;

/** Botão de ataque (o maior) e margem até o canto inferior direito. */
const ATTACK_RADIUS = 42;
const ATTACK_MARGIN = 20;
/** Botão de minion: pequeno, à esquerda e abaixo do ataque. */
const MINION_RADIUS = 21;
const MINION_OFFSET = { x: -84, y: 26 };
/** Q/W/R num arco em volta do ataque (graus: 180 = esquerda, 270 = cima). */
const SKILL_RADIUS = 30;
/** Ícone redondo dentro do anel: o de 24 px ampliado 2×. */
const SKILL_ICON = 48;
/** Anel de madeira dos botões redondos (cores do tema). */
const RING_COLOR = 0xf06733;
const RING_LIGHT = 0xffad55;
const RING_INK = 0x131b1b;
const RING_AIM = 0xffd84a;
const SKILL_RING = 102;
const SKILL_ANGLE: Record<SkillSlot, number> = { Q: 200, W: 240, R: 281 };
/** Arraste máximo da mira das habilidades (px de tela). */
const AIM_DRAG = 90;
/**
 * Quanto o dedo precisa andar numa habilidade para virar mira (o polegar treme ao tocar rápido, e
 * um toque que vira mira sem querer sai numa direção qualquer). A folga não conta no tamanho da mira.
 */
const SKILL_AIM_SLOP = 24;
/** Área de cancelar a mira: aparece acima do arco enquanto mira. */
const CANCEL_RADIUS = 27;
const CANCEL_OFFSET = { x: -30, y: -190 };
/**
 * Poção e voltar para a base: botões pequenos à esquerda do Q e do de minion, um pouco acima da
 * linha dos itens (no meio da tela) para não encostar neles em celular estreito.
 */
const ACTION_RADIUS = 21;
const POTION_OFFSET = { x: -150, y: -8 };
const RECALL_OFFSET = { x: -204, y: -8 };
/** Botão de sinais: acima, entre a poção e o retorno. */
const PING_OFFSET = { x: -177, y: -58 };
/** Opções do botão de sinais, num leque acima dele (graus: 180 = esquerda, 270 = cima). */
const PING_OPTIONS: readonly { kind: PingKind; angle: number }[] = [
  { kind: "recuar", angle: 180 },
  { kind: "cuidado", angle: 225 },
  { kind: "atacar", angle: 270 },
  { kind: "caminho", angle: 315 },
];
const PING_MENU_RING = 64;
const PING_OPTION_RADIUS = 19;
/**
 * Arraste máximo da mira do ataque: menor que o das habilidades porque o botão fica colado no canto
 * (para a direita e para baixo o dedo logo sai da tela).
 */
const ATTACK_AIM_DRAG = 60;
/**
 * Quanto o dedo precisa andar no botão de ataque para virar mira. Maior que o das habilidades: o
 * polegar treme ao bater rápido no botão, e um toque que vira mira sem querer não ataca nada.
 */
const ATTACK_AIM_SLOP = 30;
/** Cor da mira arrastada do ataque (a das habilidades é amarela). */
const ATTACK_AIM_COLOR = 0xff7a5a;
/**
 * Botão grande de ataque: o alvo automático sai ao soltar o dedo ou depois de segurar isto (ms) sem
 * arrastar. Assim quem arrasta para mirar não gasta um golpe no alvo automático antes.
 */
const ATTACK_HOLD_MS = 120;
/** Segurando o ataque, a escolha do alvo é refeita neste intervalo (o alvo pode morrer). */
const ATTACK_REPEAT_MS = 250;

/** Botões do canto superior direito. */
const TOP_BUTTON = { width: 54, height: 30, gap: 6, margin: 10 };
const MENU_WIDTH = 136;
/** Botões de cima e o menu ficam por cima do feed de abates e dos avisos. */
const TOP_DEPTH = 20;


interface SkillButton {
  slot: SkillSlot;
  icon: Phaser.GameObjects.Image;
  gfx: Phaser.GameObjects.Graphics;
  letter: Phaser.GameObjects.Text;
  timer: Phaser.GameObjects.Text;
  container: Phaser.GameObjects.Container;
  lastKey: string;
}

/** Botão redondo com ícone (poção, retorno): progresso numa fatia clara e um número embaixo. */
interface ActionButton {
  container: Phaser.GameObjects.Container;
  icon: Phaser.GameObjects.Image;
  gfx: Phaser.GameObjects.Graphics;
  info: Phaser.GameObjects.Text;
  lastKey: string;
}

/** Uma opção do leque de sinais. */
interface PingOption {
  kind: PingKind;
  x: number;
  y: number;
  container: Phaser.GameObjects.Container;
  gfx: Phaser.GameObjects.Graphics;
}

interface TextButton {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.NineSlice;
  label: Phaser.GameObjects.Text;
}

/** Um dedo preso a um controle (joystick, ataque ou habilidade) até ser solto. */
interface Grab {
  kind: "joystick" | "attack" | "skill" | "ping";
  /** Habilidade sendo mirada. */
  slot?: SkillSlot;
  attack?: TouchAttackKind;
  /** Centro do controle na tela (o arraste conta a partir dele). */
  originX: number;
  originY: number;
  /** O dedo saiu da área de "toque" (virou mira). */
  dragged: boolean;
  /** Ataque: já pediu o alvo automático (o botão grande espera para ver se o dedo vai mirar). */
  fired: boolean;
  nextRepeatAt: number;
}

/**
 * Controles de toque (esquema de MOBA de celular): joystick fixo à esquerda, botão grande de ataque
 * à direita com o de minion ao lado e Q/W/R em arco (tocar lança no alvo automático, arrastar mira,
 * soltar na área de cancelar desiste; arrastar o ataque escolhe o alvo pela mira) e, no canto de cima, Loja, Placar e um menu com som, tela
 * cheia e relato de problema. Cada dedo fica preso ao controle em que encostou, então dá para andar
 * e lançar ao mesmo tempo. Só aparecem no modo toque.
 */
export class TouchControls {
  /** Mapa da partida (atualizado a cada quadro em update). */
  private map: GameMap = MAPS.lane1;

  /** Placar aberto pelo botão (no teclado é o Tab segurado). */
  boardOpen = false;

  private readonly root: Phaser.GameObjects.Container;
  private readonly joyBase: Phaser.GameObjects.Graphics;
  private readonly joyKnob: Phaser.GameObjects.Arc;
  private readonly joyZone: Phaser.GameObjects.Zone;
  private readonly attack: Phaser.GameObjects.Container;
  private readonly minion: Phaser.GameObjects.Container;
  private readonly skills: SkillButton[];
  private readonly potion: ActionButton;
  private readonly recall: ActionButton;
  private readonly pingButton: Phaser.GameObjects.Container;
  private readonly pingOptions: PingOption[];
  private pingMenuOpen = false;
  /** Opção do leque embaixo do dedo que abriu o menu (deslizando até ela). */
  private pingHover: PingKind | null = null;
  private readonly aimKnob: Phaser.GameObjects.Arc;
  private readonly cancel: Phaser.GameObjects.Container;
  private readonly cancelBg: Phaser.GameObjects.Arc;
  private readonly shop: TextButton;
  private readonly board: TextButton;
  private readonly menu: TextButton;
  private readonly menuItems: TextButton[];
  private readonly sound: TextButton;
  private readonly grabs = new Map<number, Grab>();
  private joyCenter = { x: 0, y: 0 };
  private attackCenter = { x: 0, y: 0 };
  private sentDir: Vec = { x: 0, y: 0 };
  private me?: Hero;
  private time = 0;
  private shopOpen = false;
  private menuOpen = false;

  constructor(private readonly scene: Phaser.Scene) {
    // Joystick: base desenhada e área de toque maior, ambas presas ao canto inferior esquerdo.
    this.joyBase = scene.add.graphics();
    this.joyBase.fillStyle(0xffffff, 0.12).fillCircle(0, 0, JOY_RADIUS);
    this.joyBase.lineStyle(2, 0xffffff, 0.45).strokeCircle(0, 0, JOY_RADIUS);
    this.joyKnob = scene.add.circle(0, 0, KNOB_RADIUS, 0xffffff, 0.7).setStrokeStyle(2, 0x0b1020, 0.6);
    this.joyZone = scene.add.zone(0, 0, JOY_ZONE * 2, JOY_ZONE * 2).setInteractive();
    this.joyZone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (p: Phaser.Input.Pointer) =>
      this.grab(p, { kind: "joystick", originX: this.joyCenter.x, originY: this.joyCenter.y }),
    );

    this.attack = this.roundButton("Atacar", ATTACK_RADIUS, 0x7a2020, 14, (p) => this.pressAttack(p, "any", 0, 0));
    this.minion = this.roundButton("Minion", MINION_RADIUS, 0x5a3a14, 10, (p) =>
      this.pressAttack(p, "minion", MINION_OFFSET.x, MINION_OFFSET.y),
    );
    this.minion.setPosition(MINION_OFFSET.x, MINION_OFFSET.y);

    this.skills = SKILL_SLOTS.map((slot) => this.skillButton(slot));
    this.potion = this.actionButton(UI.potion, POTION_OFFSET, () => scene.game.events.emit(TOUCH_EVENTS.consumable, "pocao"));
    this.recall = this.actionButton(UI.recall, RECALL_OFFSET, () => scene.game.events.emit(TOUCH_EVENTS.recall));
    this.pingButton = this.makePingButton();
    this.pingOptions = PING_OPTIONS.map((o) => this.makePingOption(o.kind, o.angle));
    this.aimKnob = scene.add.circle(0, 0, 14, 0xffe066, 0.85).setStrokeStyle(2, 0x000000, 0.6).setVisible(false);

    this.cancelBg = scene.add.circle(0, 0, CANCEL_RADIUS, 0x501313, 0.85).setStrokeStyle(2, 0xff8080);
    const cancelText = scene.add
      .text(0, 0, "Cancelar", { fontFamily: UI_FONT, fontSize: "10px", color: "#ffffff" })
      .setStroke("#000000", 3)
      .setOrigin(0.5);
    this.cancel = scene.add.container(CANCEL_OFFSET.x, CANCEL_OFFSET.y, [this.cancelBg, cancelText]).setVisible(false);

    // O bloco da direita fica preso ao canto inferior direito (posição em `layout`).
    this.root = scene.add.container(0, 0, [
      this.attack,
      this.minion,
      this.potion.container,
      this.recall.container,
      this.pingButton,
      ...this.pingOptions.map((o) => o.container),
      ...this.skills.map((s) => s.container),
      this.aimKnob,
      this.cancel,
    ]);

    // Canto de cima: Loja, Placar e o menu "···" (som, tela cheia, menu da partida e relato).
    this.shop = this.textButton("Loja", () => scene.game.events.emit(TOUCH_EVENTS.shop));
    this.board = this.textButton("Placar", () => {
      this.boardOpen = !this.boardOpen;
      sfx.play("click");
    });
    this.menu = this.textButton("···", () => this.setMenuOpen(!this.menuOpen));
    this.sound = this.textButton("Som", () => sfx.toggleMute(), MENU_WIDTH);
    this.menuItems = [this.sound];
    // Tela cheia some com a barra do navegador; o iPhone não deixa, então o botão nem aparece.
    if (scene.scale.fullscreen.available) {
      this.menuItems.push(
        this.textButton("Tela cheia", () => {
          if (scene.scale.isFullscreen) scene.scale.stopFullscreen();
          else scene.scale.startFullscreen();
          this.setMenuOpen(false);
        }, MENU_WIDTH),
      );
    }
    this.menuItems.push(
      this.textButton("Menu da partida", () => {
        scene.game.events.emit(TOUCH_EVENTS.menu);
        this.setMenuOpen(false);
      }, MENU_WIDTH),
      this.textButton("Relatar problema", () => {
        scene.game.events.emit(TOUCH_EVENTS.report);
        this.setMenuOpen(false);
      }, MENU_WIDTH),
    );
    this.setMenuOpen(false);
    this.setPingMenuOpen(false);

    const input = scene.input;
    // Tocar fora do botão de sinais e do leque fecha o leque.
    input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!this.pingMenuOpen || this.pingOptionAt(p)) return;
      const bx = this.attackCenter.x + PING_OFFSET.x;
      const by = this.attackCenter.y + PING_OFFSET.y;
      const q = hudPoint(scene, p);
      if (Math.hypot(q.x - bx, q.y - by) > ACTION_RADIUS + 8) this.setPingMenuOpen(false);
    });
    const onMove = (p: Phaser.Input.Pointer) => this.dragMove(p);
    const onUp = (p: Phaser.Input.Pointer) => this.release(p);
    input.on(Phaser.Input.Events.POINTER_MOVE, onMove);
    input.on(Phaser.Input.Events.POINTER_UP, onUp);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, onUp);
    // Perdeu o foco (trocou de app, notificação): nenhum dedo fica "apertado".
    const onBlur = () => this.releaseAll();
    scene.game.events.on(Phaser.Core.Events.BLUR, onBlur);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.game.events.off(Phaser.Core.Events.BLUR, onBlur));
  }

  private get all(): Phaser.GameObjects.GameObject[] {
    return [
      this.root,
      this.joyBase,
      this.joyKnob,
      this.joyZone,
      this.shop.container,
      this.board.container,
      this.menu.container,
    ];
  }

  get visible(): boolean {
    return this.root.visible;
  }

  setVisible(visible: boolean): void {
    for (const obj of this.all) (obj as unknown as Phaser.GameObjects.Components.Visible).setVisible(visible);
    if (!visible) {
      this.boardOpen = false;
      this.setMenuOpen(false);
      this.setPingMenuOpen(false);
      this.releaseAll();
    }
  }

  /** Loja aberta (para acender o botão). */
  setShopOpen(open: boolean): void {
    this.shopOpen = open;
  }

  /** Posiciona os controles nos cantos, respeitando as margens do aparelho (entalhe). */
  layout(width: number, height: number, insets: Insets): void {
    this.joyCenter = { x: insets.left + JOY_MARGIN + JOY_RADIUS, y: height - insets.bottom - JOY_MARGIN - JOY_RADIUS };
    this.joyBase.setPosition(this.joyCenter.x, this.joyCenter.y);
    this.joyKnob.setPosition(this.joyCenter.x, this.joyCenter.y);
    this.joyZone.setPosition(this.joyCenter.x, this.joyCenter.y);

    this.attackCenter = {
      x: width - insets.right - ATTACK_MARGIN - ATTACK_RADIUS,
      y: height - insets.bottom - ATTACK_MARGIN - ATTACK_RADIUS,
    };
    this.root.setPosition(this.attackCenter.x, this.attackCenter.y);

    const { width: w, height: h, gap, margin } = TOP_BUTTON;
    const top = Math.max(margin, insets.top);
    let right = width - Math.max(margin, insets.right);
    for (const b of [this.menu, this.board, this.shop]) {
      b.container.setPosition(right - w / 2, top + h / 2);
      right -= w + gap;
    }
    // O menu abre embaixo do "···", alinhado à direita.
    const menuRight = width - Math.max(margin, insets.right);
    this.menuItems.forEach((b, i) => b.container.setPosition(menuRight - b.bg.width / 2, top + h + gap + i * (h + gap) + h / 2));
  }

  /** Quanto o canto de cima ocupa (para o feed de abates descer para baixo dele). */
  get topButtonsBottom(): number {
    return this.menu.container.y + TOP_BUTTON.height / 2;
  }

  update(me: Hero, time: number, map: GameMap): void {
    this.me = me;
    this.map = map;
    this.time = time;
    if (!this.root.visible) return;
    this.highlight(this.board, this.boardOpen);
    this.highlight(this.shop, this.shopOpen);
    this.highlight(this.menu, this.menuOpen);
    this.sound.label.setText(sfx.muted ? "Som: desligado" : "Som: ligado");
    const aimingSlot = [...this.grabs.values()].find((g) => g.kind === "skill")?.slot;
    for (const s of this.skills) this.drawSkill(s, me, time, aimingSlot === s.slot);
    this.drawActions(me, time);
    // Segurando o ataque: escolhe o alvo de novo de tempos em tempos.
    const now = this.scene.time.now;
    for (const g of this.grabs.values()) {
      if (g.kind !== "attack" || g.dragged || now < g.nextRepeatAt) continue;
      g.nextRepeatAt = now + ATTACK_REPEAT_MS;
      this.scene.game.events.emit(TOUCH_EVENTS.attack, g.attack, g.fired);
      g.fired = true;
    }
  }

  private grab(p: Phaser.Input.Pointer, g: Omit<Grab, "dragged" | "fired" | "nextRepeatAt">, firstRepeatMs = ATTACK_REPEAT_MS): void {
    if (this.grabs.has(p.id)) return;
    this.grabs.set(p.id, { ...g, dragged: false, fired: false, nextRepeatAt: this.scene.time.now + firstRepeatMs });
    this.setMenuOpen(false);
    if (g.kind !== "ping") this.setPingMenuOpen(false);
    if (g.kind === "joystick") this.dragMove(p);
  }

  /**
   * Minion: ataca na hora (último golpe pede pressa). Ataque: espera soltar ou `ATTACK_HOLD_MS`
   * segurado, porque arrastar vira mira.
   */
  private pressAttack(p: Phaser.Input.Pointer, kind: TouchAttackKind, dx: number, dy: number): void {
    if (this.grabs.has(p.id)) return;
    const instant = kind === "minion";
    this.grab(
      p,
      { kind: "attack", attack: kind, originX: this.attackCenter.x + dx, originY: this.attackCenter.y + dy },
      instant ? ATTACK_REPEAT_MS : ATTACK_HOLD_MS,
    );
    if (!instant) return;
    this.grabs.get(p.id)!.fired = true;
    this.scene.game.events.emit(TOUCH_EVENTS.attack, kind, false);
  }

  private pressSkill(p: Phaser.Input.Pointer, slot: SkillSlot, x: number, y: number): void {
    const me = this.me;
    if (!me) return;
    // Bloqueada (recarga, sem mana, nível) ou em volta de si: sai na hora; a partida avisa o motivo.
    // Quase pronta (o servidor guarda o pedido) conta como pronta: dá para arrastar e mirar.
    const blocked = skillBlockedReason(me, slot, this.time) && !isCastBufferable(me, slot, this.time);
    if (blocked || skillTargeting(me.heroType, slot) === "self") {
      this.scene.game.events.emit(TOUCH_EVENTS.cast, slot, null);
      return;
    }
    // Uma mira por vez (habilidade ou ataque).
    if (this.aiming) return;
    this.grab(p, { kind: "skill", slot, originX: this.attackCenter.x + x, originY: this.attackCenter.y + y });
    this.scene.game.events.emit(TOUCH_EVENTS.aim, slot, { x: 0, y: 0 });
  }

  private dragMove(p: Phaser.Input.Pointer): void {
    const g = this.grabs.get(p.id);
    if (!g) return;
    const q = hudPoint(this.scene, p);
    const dx = q.x - g.originX;
    const dy = q.y - g.originY;
    if (g.kind === "ping") {
      this.pingHover = this.pingOptionAt(p);
      this.drawPingOptions();
      return;
    }
    if (g.kind === "joystick") {
      const len = Math.hypot(dx, dy);
      const k = len > JOY_RADIUS ? JOY_RADIUS / len : 1;
      this.joyKnob.setPosition(this.joyCenter.x + dx * k, this.joyCenter.y + dy * k);
      this.sendDir(joystickDirection({ x: dx, y: dy }, JOY_RADIUS));
      return;
    }
    const attackAim = g.kind === "attack" && g.attack === "any";
    if (!attackAim && (g.kind !== "skill" || !g.slot)) return;
    if (!g.dragged && Math.hypot(dx, dy) < (attackAim ? ATTACK_AIM_SLOP : SKILL_AIM_SLOP)) return;
    // Arrastar o ataque vira mira só se não houver outra mira (senão continua segurado).
    if (!g.dragged && attackAim && this.aiming) return;
    g.dragged = true;
    const max = attackAim ? ATTACK_AIM_DRAG : AIM_DRAG;
    const len = Math.hypot(dx, dy);
    const k = len > max ? max / len : 1;
    this.aimKnob
      .setPosition(g.originX - this.attackCenter.x + dx * k, g.originY - this.attackCenter.y + dy * k)
      .setVisible(true);
    const cancelling = this.overCancel(p);
    this.cancel.setVisible(true);
    this.cancelBg.setFillStyle(cancelling ? 0xa32d2d : 0x501313, 0.9);
    this.aimKnob.setFillStyle(cancelling ? 0x888888 : attackAim ? ATTACK_AIM_COLOR : 0xffe066, 0.85);
    const drag = this.dragOf(p, g);
    if (attackAim) this.scene.game.events.emit(TOUCH_EVENTS.attackAim, drag, cancelling);
    else this.scene.game.events.emit(TOUCH_EVENTS.aim, g.slot, cancelling ? null : drag);
  }

  private release(p: Phaser.Input.Pointer): void {
    const g = this.grabs.get(p.id);
    if (!g) return;
    this.grabs.delete(p.id);
    if (g.kind === "joystick") {
      this.joyKnob.setPosition(this.joyCenter.x, this.joyCenter.y);
      this.sendDir({ x: 0, y: 0 });
      return;
    }
    const events = this.scene.game.events;
    if (g.kind === "ping") {
      const kind = this.pingOptionAt(p);
      this.pingHover = null;
      if (kind) this.sendPing(kind);
      else this.drawPingOptions();
      return;
    }
    if (g.kind === "attack") {
      // Toque curto: o alvo automático sai agora.
      if (!g.dragged && !g.fired) events.emit(TOUCH_EVENTS.attack, g.attack, false);
      if (!g.dragged) return;
      this.aimKnob.setVisible(false);
      this.cancel.setVisible(false);
      events.emit(TOUCH_EVENTS.attackAim, null, false);
      if (this.overCancel(p)) {
        sfx.play("click");
        return;
      }
      events.emit(TOUCH_EVENTS.attack, g.attack, false, this.dragOf(p, g));
      return;
    }
    if (g.kind !== "skill" || !g.slot) return;
    this.aimKnob.setVisible(false);
    this.cancel.setVisible(false);
    events.emit(TOUCH_EVENTS.aim, null, null);
    if (g.dragged && this.overCancel(p)) {
      sfx.play("click");
      return;
    }
    events.emit(TOUCH_EVENTS.cast, g.slot, g.dragged ? this.dragOf(p, g) : null);
  }

  /** Arraste do dedo a partir do controle, dividido pelo máximo (tamanho de 0 a 1; habilidade sem a folga). */
  private dragOf(p: Phaser.Input.Pointer, g: Grab): Vec {
    const q = hudPoint(this.scene, p);
    const dx = q.x - g.originX;
    const dy = q.y - g.originY;
    if (g.kind === "skill") return skillAimDrag(dx, dy, AIM_DRAG, SKILL_AIM_SLOP);
    const len = Math.max(1, Math.hypot(dx, dy));
    const k = len > ATTACK_AIM_DRAG ? ATTACK_AIM_DRAG / len : 1;
    return { x: (dx * k) / ATTACK_AIM_DRAG, y: (dy * k) / ATTACK_AIM_DRAG };
  }

  /** Alguma mira (habilidade ou ataque arrastado) aberta agora. */
  private get aiming(): boolean {
    return [...this.grabs.values()].some((g) => g.kind === "skill" || (g.kind === "attack" && g.dragged));
  }

  private releaseAll(): void {
    for (const id of [...this.grabs.keys()]) {
      const g = this.grabs.get(id)!;
      this.grabs.delete(id);
      if (g.kind === "skill") this.scene.game.events.emit(TOUCH_EVENTS.aim, null, null);
      if (g.kind === "attack" && g.dragged) this.scene.game.events.emit(TOUCH_EVENTS.attackAim, null, false);
    }
    this.aimKnob.setVisible(false);
    this.cancel.setVisible(false);
    this.joyKnob.setPosition(this.joyCenter.x, this.joyCenter.y);
    this.sendDir({ x: 0, y: 0 });
  }

  private overCancel(p: Phaser.Input.Pointer): boolean {
    const cx = this.attackCenter.x + CANCEL_OFFSET.x;
    const cy = this.attackCenter.y + CANCEL_OFFSET.y;
    const q = hudPoint(this.scene, p);
    return Math.hypot(q.x - cx, q.y - cy) <= CANCEL_RADIUS + 12;
  }

  private sendDir(dir: Vec): void {
    if (dir.x === this.sentDir.x && dir.y === this.sentDir.y) return;
    this.sentDir = dir;
    this.scene.game.events.emit(TOUCH_EVENTS.move, dir);
  }

  private setMenuOpen(open: boolean): void {
    this.menuOpen = open;
    const show = open && this.root?.visible !== false;
    for (const b of this.menuItems ?? []) b.container.setVisible(show);
  }

  /** Botão de sinais: abre (ou fecha) o leque; o mesmo dedo pode deslizar até uma opção. */
  private pressPing(p: Phaser.Input.Pointer): void {
    if (this.grabs.has(p.id)) return;
    const open = !this.pingMenuOpen;
    this.setPingMenuOpen(open);
    sfx.play("click");
    if (!open) return;
    this.grab(p, {
      kind: "ping",
      originX: this.attackCenter.x + PING_OFFSET.x,
      originY: this.attackCenter.y + PING_OFFSET.y,
    });
  }

  private sendPing(kind: PingKind): void {
    this.setPingMenuOpen(false);
    this.scene.game.events.emit(TOUCH_EVENTS.ping, kind);
  }

  private setPingMenuOpen(open: boolean): void {
    this.pingMenuOpen = open;
    this.pingHover = null;
    const show = open && this.root?.visible !== false;
    for (const o of this.pingOptions ?? []) o.container.setVisible(show);
    if (show) this.drawPingOptions();
  }

  /** Opção do leque embaixo do ponteiro (com folga), ou null. */
  private pingOptionAt(p: Phaser.Input.Pointer): PingKind | null {
    if (!this.pingMenuOpen) return null;
    const q = hudPoint(this.scene, p);
    for (const o of this.pingOptions) {
      const x = this.attackCenter.x + o.x;
      const y = this.attackCenter.y + o.y;
      if (Math.hypot(q.x - x, q.y - y) <= PING_OPTION_RADIUS + 8) return o.kind;
    }
    return null;
  }

  private drawPingOptions(): void {
    for (const o of this.pingOptions) {
      const on = this.pingHover === o.kind;
      const g = o.gfx;
      const color = PING_COLOR[o.kind];
      g.clear();
      g.fillStyle(RING_INK, 0.9).fillCircle(0, 0, PING_OPTION_RADIUS + (on ? 3 : 0));
      g.lineStyle(3, on ? color : RING_COLOR).strokeCircle(0, 0, PING_OPTION_RADIUS + (on ? 3 : 0));
      drawPingIcon(g, o.kind, 0, 0, on ? 22 : 18, color);
    }
  }

  private makePingButton(): Phaser.GameObjects.Container {
    const scene = this.scene;
    const g = scene.add.graphics();
    g.fillStyle(RING_INK, 0.9).fillCircle(0, 0, ACTION_RADIUS);
    drawPingIcon(g, "sinal", 0, 0, 20, PING_COLOR.sinal);
    g.lineStyle(3, RING_INK).strokeCircle(0, 0, ACTION_RADIUS);
    g.lineStyle(3, RING_COLOR).strokeCircle(0, 0, ACTION_RADIUS - 2);
    const hit = scene.add.zone(0, 0, ACTION_RADIUS * 2 + 10, ACTION_RADIUS * 2 + 10).setInteractive();
    hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (p: Phaser.Input.Pointer) => this.pressPing(p));
    return scene.add.container(PING_OFFSET.x, PING_OFFSET.y, [g, hit]);
  }

  private makePingOption(kind: PingKind, angle: number): PingOption {
    const scene = this.scene;
    const rad = Phaser.Math.DegToRad(angle);
    const x = Math.round(PING_OFFSET.x + Math.cos(rad) * PING_MENU_RING);
    const y = Math.round(PING_OFFSET.y + Math.sin(rad) * PING_MENU_RING);
    const gfx = scene.add.graphics();
    const label = scene.add
      .text(0, PING_OPTION_RADIUS + 7, PING_LABEL[kind], { fontFamily: UI_FONT, fontSize: "9px", color: "#ffffff" })
      .setStroke("#000000", 3)
      .setOrigin(0.5);
    const hit = scene.add.zone(0, 0, PING_OPTION_RADIUS * 2 + 12, PING_OPTION_RADIUS * 2 + 12).setInteractive();
    // Tocar na opção com o leque aberto manda o sinal.
    hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      if (this.pingMenuOpen) this.sendPing(kind);
    });
    const container = scene.add.container(x, y, [gfx, label, hit]).setVisible(false);
    return { kind, x, y, container, gfx };
  }

  private drawSkill(s: SkillButton, me: Hero, time: number, aiming: boolean): void {
    const sk = HEROES[me.heroType as HeroType]?.skills[s.slot];
    const left = Math.max(0, skillReadyAt(me, s.slot) - time);
    const blocked = skillBlockedReason(me, s.slot, time);
    // Arena: a ultimate carregando (de 0 a 1); a fatia escura é o que falta.
    const charge = isUltUncharged(me, s.slot) ? me.ultCharge : undefined;
    const key = [Math.ceil(left / 100), blocked, aiming, me.heroType, charge === undefined ? "" : Math.floor(charge * 100)].join("|");
    if (key === s.lastKey) return;
    s.lastKey = key;

    const locked = blocked === "locked";
    const g = s.gfx;
    const r = SKILL_RADIUS;
    const inner = SKILL_ICON / 2;
    const total = skillCooldownMs(me, s.slot);
    const cooling = !locked && left > 0 && total > 0;
    const charging = !locked && charge !== undefined;
    s.icon
      .setTexture(roundIconTexture(this.scene, skillTexture(me.heroType, s.slot), SKILL_ICON))
      .setTint(locked ? 0x3a3a3a : blocked === "mana" ? 0x7f8cff : blocked && !cooling && !charging ? 0x9a9a9a : 0xffffff);
    g.clear();
    // Recarga (ou carga da ultimate que falta): uma fatia escura que diminui no sentido horário.
    const dark = charging ? 1 - charge : cooling ? Math.min(1, left / total) : 0;
    if (dark > 0) {
      const start = -Math.PI / 2;
      g.fillStyle(0x000000, 0.6).slice(0, 0, inner, start, start + dark * Math.PI * 2, false).fillPath();
    }
    // Anel de madeira: tinta escura por fora, laranja no meio, filete claro por dentro; dourado mirando.
    g.lineStyle(3, RING_INK).strokeCircle(0, 0, r);
    g.lineStyle(4, aiming ? RING_AIM : blocked ? 0x8a6a4a : RING_COLOR).strokeCircle(0, 0, r - 3);
    g.lineStyle(1, aiming ? 0xfff0a0 : RING_LIGHT).strokeCircle(0, 0, inner + 1);
    s.letter.setAlpha(blocked ? 0.5 : 1);
    s.timer.setText(
      locked
        ? `nv ${SKILL_UNLOCK_LEVEL[s.slot]}`
        : charging
          ? `${Math.floor(charge * 100)}%`
          : left > 0
            ? (left / 1000).toFixed(1)
            : sk
              ? `${sk.manaCost}`
              : "",
    );
  }

  /** Poção (quantas tem; verde enquanto cura) e retorno (enche enquanto canaliza; apagado na base). */
  private drawActions(me: Hero, time: number): void {
    const potionLeft = Math.max(0, me.potionUntil - time);
    const recallLeft = me.recallUntil > 0 ? Math.max(0, me.recallUntil - time) : 0;
    const canRecall = !this.map.arena && !me.dead && !inShopZone(this.map, me.team, me.x, me.y) && !isIncapacitated(me, time);
    const draw = (b: ActionButton, key: string, enabled: boolean, fill: number, color: number, info: string) => {
      if (b.lastKey === key) return;
      b.lastKey = key;
      b.icon.setTint(enabled ? 0xffffff : 0x4a4a4a);
      const g = b.gfx;
      g.clear();
      if (fill > 0) {
        const start = -Math.PI / 2;
        g.fillStyle(color, 0.45).slice(0, 0, ACTION_RADIUS - 3, start, start + Math.min(1, fill) * Math.PI * 2, false).fillPath();
      }
      g.lineStyle(3, RING_INK).strokeCircle(0, 0, ACTION_RADIUS);
      g.lineStyle(3, enabled ? RING_COLOR : 0x8a6a4a).strokeCircle(0, 0, ACTION_RADIUS - 2);
      b.info.setText(info);
    };
    const potionFill = potionLeft / (CONSUMABLES.pocao.seconds * 1000);
    draw(
      this.potion,
      `${me.potions}|${Math.ceil(potionLeft / 200)}|${me.dead}`,
      me.potions > 0 && !me.dead,
      potionFill,
      0x3fbf4f,
      me.potions > 0 ? `${me.potions}` : "",
    );
    const recallFill = recallLeft > 0 ? 1 - recallLeft / (RECALL.channelSeconds * 1000) : 0;
    draw(
      this.recall,
      `${Math.ceil(recallLeft / 100)}|${canRecall}`,
      canRecall,
      recallFill,
      0x9fd0ff,
      recallLeft > 0 ? (recallLeft / 1000).toFixed(1) : "",
    );
  }

  private actionButton(texture: string, at: { x: number; y: number }, onPress: () => void): ActionButton {
    const scene = this.scene;
    const back = scene.add.circle(0, 0, ACTION_RADIUS, RING_INK, 0.9);
    const icon = scene.add.image(0, 0, roundIconTexture(scene, texture, 32));
    const gfx = scene.add.graphics();
    const info = scene.add
      .text(0, ACTION_RADIUS + 9, "", { fontFamily: UI_FONT, fontSize: "15px", color: "#ffd84a" })
      .setStroke("#000000", 2)
      .setOrigin(0.5);
    const hit = scene.add.zone(0, 0, ACTION_RADIUS * 2 + 10, ACTION_RADIUS * 2 + 10).setInteractive();
    hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => onPress());
    const container = scene.add.container(at.x, at.y, [back, icon, gfx, info, hit]);
    return { container, icon, gfx, info, lastKey: "" };
  }

  private skillButton(slot: SkillSlot): SkillButton {
    const scene = this.scene;
    const rad = Phaser.Math.DegToRad(SKILL_ANGLE[slot]);
    const x = Math.round(Math.cos(rad) * SKILL_RING);
    const y = Math.round(Math.sin(rad) * SKILL_RING);
    // Contorno fino: o grosso fecha o miolo dos números da Pixelify (ver TouchStatus).
    const text = (size: number, color = "#ffffff") =>
      scene.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: "center" }).setStroke("#000000", 2).setOrigin(0.5);
    // Fundo escuro, o ícone da habilidade recortado em círculo e o anel (desenhado em `drawSkill`).
    const back = scene.add.circle(0, 0, SKILL_RADIUS, RING_INK, 0.9);
    const icon = scene.add.image(0, 0, UI.coin);
    const gfx = scene.add.graphics();
    const letter = text(13, "#ffd84a").setText(slot).setPosition(-SKILL_RADIUS + 6, -SKILL_RADIUS + 6);
    const timer = text(16, "#ffd84a").setY(SKILL_RADIUS + 10);
    // Área de toque um pouco maior que o desenho.
    const hit = scene.add.zone(0, 0, SKILL_RADIUS * 2 + 12, SKILL_RADIUS * 2 + 12).setInteractive();
    hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (p: Phaser.Input.Pointer) => this.pressSkill(p, slot, x, y));
    const container = scene.add.container(x, y, [back, icon, gfx, letter, timer, hit]);
    return { slot, icon, gfx, letter, timer, container, lastKey: "" };
  }

  private roundButton(
    label: string,
    radius: number,
    color: number,
    fontSize: number,
    onPress: (p: Phaser.Input.Pointer) => void,
  ): Phaser.GameObjects.Container {
    const scene = this.scene;
    // O mesmo anel de madeira dos botões de habilidade.
    const ink = scene.add.circle(0, 0, radius + 1, RING_INK);
    const bg = scene.add.circle(0, 0, radius - 2, color, 0.95).setStrokeStyle(4, RING_COLOR);
    const shine = scene.add.circle(0, 0, radius - 5).setStrokeStyle(1, RING_LIGHT, 0.8);
    const text = scene.add
      .text(0, 0, label, { fontFamily: UI_FONT, fontSize: `${fontSize}px`, color: "#ffffff" })
      .setStroke("#000000", 3)
      .setOrigin(0.5);
    const hit = scene.add.zone(0, 0, radius * 2 + 12, radius * 2 + 12).setInteractive();
    hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onPress);
    return scene.add.container(0, 0, [ink, bg, shine, text, hit]);
  }

  private textButton(label: string, onPress: () => void, width = TOP_BUTTON.width): TextButton {
    const scene = this.scene;
    const bg = woodButton(scene, width, TOP_BUTTON.height, 2).setOrigin(0.5).setInteractive();
    bg.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onPress);
    const text = scene.add
      .text(0, 0, label, { fontFamily: UI_FONT, fontSize: "12px", color: "#ffffff" })
      .setStroke("#000000", 3)
      .setOrigin(0.5);
    return { container: scene.add.container(0, 0, [bg, text]).setDepth(TOP_DEPTH), bg, label: text };
  }

  private highlight(button: TextButton, on: boolean): void {
    button.bg.setTexture(on ? UI.buttonHover : UI.button);
  }
}
