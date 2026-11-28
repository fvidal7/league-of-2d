import Phaser from "phaser";
import {
  CONSUMABLES,
  HEROES,
  RECALL,
  SHOP,
  SKILL_SLOTS,
  SKILL_UNLOCK_LEVEL,
  XP,
  canUseShop,
  inShopZone,
  isIncapacitated,
  isItemId,
  isSlowed,
  isStunned,
  isUltUncharged,
  skillBlockedReason,
  skillCooldownMs,
  skillReadyAt,
  xpToNextLevel,
  type HeroType,
  type SkillSlot,
  type GameMap,
} from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { heroFaceTexture, itemTexture, skillTexture, UI } from "../gfx/assets";
import { teamColor, UI_FONT } from "../theme";
import { skillKey } from "../input/controls";
import { TOUCH_EVENTS } from "../input/touch";
import { RuneBadge } from "./RuneBadge";
import { cellSlot, WOOD, woodPanel } from "./uiKit";
import type { HudTip } from "./HudTip";
import { heroTipHtml, itemTipHtml, skillHtml } from "../ui/heroInfo";

const WIDTH = 588;
const HEIGHT = 128;
/** Retrato: célula com o rosto 38×38 ampliado 2×. */
const FACE_X = 18;
const FACE_Y = 19;
const FACE_CELL = 90;
const BAR_X = 118;
const BAR_W = 220;
const ITEM_Y = 84;
const ITEM_CELL = 30;
const ITEM_GAP = 3;
const SKILL_CELL = 52;
const SKILL_GAP = 6;
const SKILL_X = 352;
const SKILL_Y = 20;
/** Coluna da direita: poção (tecla 1) em cima e voltar para a base (B) embaixo. */
const ACTION_X = 532;
const ACTION_CELL = 40;
const POTION_Y = 12;
const RECALL_Y = 70;

interface ActionView {
  icon: Phaser.GameObjects.Image;
  key: Phaser.GameObjects.Text;
  info: Phaser.GameObjects.Text;
}

/** O que está sob o mouse no painel (para a dica). */
type Hover = { kind: "face" } | { kind: "item"; index: number } | { kind: "skill"; slot: SkillSlot };

interface SkillView {
  icon: Phaser.GameObjects.Image;
  key: Phaser.GameObjects.Text;
  info: Phaser.GameObjects.Text;
  timer: Phaser.GameObjects.Text;
}

/** Painel do canto inferior esquerdo: retrato, HP, mana, XP, ouro, K/D/A, itens e Q/W/R com recarga. */
export class PlayerPanel {
  readonly container: Phaser.GameObjects.Container;
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly overlay: Phaser.GameObjects.Graphics;
  private readonly face: Phaser.GameObjects.Image;
  private readonly level: Phaser.GameObjects.Text;
  private readonly name: Phaser.GameObjects.Text;
  private readonly status: Phaser.GameObjects.Text;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly manaText: Phaser.GameObjects.Text;
  private readonly gold: Phaser.GameObjects.Text;
  private readonly kd: Phaser.GameObjects.Text;
  private readonly itemIcons: Phaser.GameObjects.Image[] = [];
  private readonly shopHint: Phaser.GameObjects.Text;
  private readonly skills = new Map<SkillSlot, SkillView>();
  private readonly potion: ActionView;
  private readonly recall: ActionView;
  private readonly rune: RuneBadge;
  private heroType = "";
  private lastKey = "";
  /** Dica do PC: o que está sob o mouse e o objeto de onde ela sai. */
  private hover?: { what: Hover; target: Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.GetBounds };

  constructor(
    scene: Phaser.Scene,
    private readonly tip: HudTip,
  ) {
    /** Passar o mouse mostra a dica de `what` (atualizada em `update`). */
    const hoverable = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.GetBounds>(obj: T, what: Hover): T => {
      obj.setInteractive();
      obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => (this.hover = { what, target: obj }));
      obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
        if (this.hover?.target === obj) this.hover = undefined;
        this.tip.hide();
      });
      return obj;
    };
    const text = (x: number, y: number, size: number, color: string = WOOD.text) =>
      scene.add.text(x, y, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color }).setStroke("#131b1b", 4);

    const objects: Phaser.GameObjects.GameObject[] = [woodPanel(scene, WIDTH, HEIGHT)];
    objects.push(hoverable(cellSlot(scene, FACE_CELL).setPosition(FACE_X, FACE_Y), { kind: "face" }));
    this.face = scene.add.image(FACE_X + FACE_CELL / 2, FACE_Y + FACE_CELL / 2, heroFaceTexture("cavaleiro")).setScale(2);
    this.bars = scene.add.graphics();
    this.level = text(FACE_X + FACE_CELL - 6, FACE_Y + FACE_CELL - 6, 16, WOOD.gold).setOrigin(0.5);
    this.name = text(BAR_X, 16, 16, WOOD.orange);
    this.status = text(BAR_X + BAR_W, 18, 13, "#ff7a6a").setOrigin(1, 0);
    this.hpText = text(BAR_X + BAR_W / 2, 41, 13).setOrigin(0.5, 0);
    this.manaText = text(BAR_X + BAR_W / 2, 58, 11).setOrigin(0.5, 0);
    // Runa do time: selo no canto de cima do retrato.
    this.rune = new RuneBadge(scene, 24);
    this.rune.container.setPosition(FACE_X + 6, FACE_Y + 6);
    objects.push(this.face, this.bars, this.rune.container, this.level, this.name, this.status, this.hpText, this.manaText);

    for (let i = 0; i < SHOP.slots; i++) {
      const x = BAR_X + i * (ITEM_CELL + ITEM_GAP);
      objects.push(hoverable(cellSlot(scene, ITEM_CELL).setPosition(x, ITEM_Y), { kind: "item", index: i }));
      const icon = scene.add.image(x + ITEM_CELL / 2, ITEM_Y + ITEM_CELL / 2, UI.coin).setVisible(false);
      this.itemIcons.push(icon);
      objects.push(icon);
    }
    this.shopHint = text(BAR_X + ITEM_CELL / 2, ITEM_Y + ITEM_CELL / 2, 14, WOOD.muted).setOrigin(0.5).setText("I");
    const infoX = BAR_X + SHOP.slots * (ITEM_CELL + ITEM_GAP) + 6;
    const coin = scene.add.image(infoX, ITEM_Y + 8, UI.coin).setOrigin(0, 0.5).setScale(2);
    this.gold = text(infoX + 18, ITEM_Y, 15, WOOD.gold);
    this.kd = text(infoX, ITEM_Y + 17, 13, WOOD.text);
    objects.push(this.shopHint, coin, this.gold, this.kd);

    const skillIcons = SKILL_SLOTS.map((slot, i) => {
      const x = SKILL_X + i * (SKILL_CELL + SKILL_GAP);
      objects.push(hoverable(cellSlot(scene, SKILL_CELL).setPosition(x, SKILL_Y), { kind: "skill", slot }));
      const icon = scene.add.image(x + SKILL_CELL / 2, SKILL_Y + SKILL_CELL / 2, UI.coin).setScale(2);
      objects.push(icon);
      return icon;
    });
    // Poção e retorno: clicáveis (os mesmos da tecla 1 e do B).
    const action = (y: number, texture: string, key: string, onClick: () => void): ActionView => {
      const cell = cellSlot(scene, ACTION_CELL).setPosition(ACTION_X, y);
      cell.setInteractive({ useHandCursor: true }).on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onClick);
      const icon = scene.add.image(ACTION_X + ACTION_CELL / 2, y + ACTION_CELL / 2, texture).setScale(1.25);
      const keyText = text(ACTION_X + 1, y - 3, 13, WOOD.gold).setText(key);
      const info = text(ACTION_X + ACTION_CELL - 1, y + ACTION_CELL - 13, 13).setOrigin(1, 0);
      objects.push(cell, icon);
      return { icon, key: keyText, info };
    };
    this.potion = action(POTION_Y, UI.potion, CONSUMABLES.pocao.key, () => scene.game.events.emit(TOUCH_EVENTS.consumable, "pocao"));
    this.recall = action(RECALL_Y, UI.recall, "B", () => scene.game.events.emit(TOUCH_EVENTS.recall));

    // Escurecimento da recarga (e progresso da poção e do retorno) por cima dos ícones; textos por cima de tudo.
    this.overlay = scene.add.graphics();
    objects.push(this.overlay);
    SKILL_SLOTS.forEach((slot, i) => {
      const x = SKILL_X + i * (SKILL_CELL + SKILL_GAP);
      const icon = skillIcons[i]!;
      const key = text(x + 2, SKILL_Y - 2, 14, WOOD.gold).setText(skillKey(slot));
      const timer = text(x + SKILL_CELL / 2, SKILL_Y + SKILL_CELL / 2, 20).setOrigin(0.5);
      const info = text(x + SKILL_CELL / 2, SKILL_Y + SKILL_CELL + 3, 13, WOOD.muted).setOrigin(0.5, 0);
      this.skills.set(slot, { icon, key, info, timer });
      objects.push(key, timer, info);
    });
    for (const view of [this.potion, this.recall]) objects.push(view.key, view.info);
    this.container = scene.add.container(0, 0, objects);
  }

  /** Largura na tela, já com a escala. */
  get width(): number {
    return WIDTH * this.container.scale;
  }

  /** Altura na tela, já com a escala. */
  get height(): number {
    return HEIGHT * this.container.scale;
  }

  /** Borda esquerda da fileira de itens, na tela. */
  get itemsX(): number {
    return this.container.x + BAR_X * this.container.scale;
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
  }

  /** Encolhe o painel para caber em telas estreitas (celular deitado), sem ficar menor que `min`. */
  fitWidth(available: number, min = 0.6): void {
    this.container.setScale(Phaser.Math.Clamp(available / WIDTH, min, 1));
  }

  update(me: Hero, time: number, map: GameMap): void {
    this.rune.update(me, time);
    this.updateTip(me);
    const stats = HEROES[me.heroType as HeroType];
    const skillState = SKILL_SLOTS.map((slot) => {
      const left = Math.max(0, skillReadyAt(me, slot) - time);
      return { slot, left, blocked: skillBlockedReason(me, slot, time) };
    });
    const stunned = isStunned(me, time);
    const slowed = isSlowed(me, time);
    const shield = me.shieldHp > 0 && time < me.shieldUntil ? me.shieldHp : 0;
    const items = [...me.items];
    const shop = canUseShop(map, me);
    const recallLeft = me.recallUntil > time ? me.recallUntil - time : 0;
    const potionLeft = me.potionUntil > time ? me.potionUntil - time : 0;
    const canRecall = !map.arena && !me.dead && !inShopZone(map, me.team, me.x, me.y) && !isIncapacitated(me, time);
    // Redesenha só quando algo visível mudou (o tempo das habilidades muda em passos de 0,1 s).
    const key = [
      me.heroType, me.team, me.hp, me.maxHp, shield, Math.floor(me.mana), me.maxMana, me.xp, me.level, me.gold, me.kills,
      me.deaths, me.assists, me.dead, stunned, slowed, shop, items.join(","), me.potions, Math.ceil(potionLeft / 100),
      Math.ceil(recallLeft / 100), canRecall, ...skillState.map((s) => `${Math.ceil(s.left / 100)}${s.blocked}`),
    ].join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;

    if (this.heroType !== me.heroType) {
      this.heroType = me.heroType;
      this.face.setTexture(heroFaceTexture(me.heroType));
      for (const slot of SKILL_SLOTS) this.skills.get(slot)!.icon.setTexture(skillTexture(me.heroType, slot));
    }
    this.face.setAlpha(me.dead ? 0.4 : 1);
    this.level.setText(String(me.level));
    this.name.setText(`${me.name} · ${stats?.displayName ?? me.heroType}`);
    this.status.setText(me.dead ? "morto" : stunned ? "ATORDOADO" : slowed ? "lento" : "");

    const g = this.bars;
    g.clear();
    // Moldura do retrato na cor do time.
    g.lineStyle(3, teamColor(me.team)).strokeRect(FACE_X + 5, FACE_Y + 5, FACE_CELL - 10, FACE_CELL - 10);
    // Selo do nível no canto do retrato.
    g.fillStyle(WOOD.ink).fillRect(FACE_X + FACE_CELL - 17, FACE_Y + FACE_CELL - 17, 22, 22);
    g.lineStyle(2, 0xffd84a).strokeRect(FACE_X + FACE_CELL - 17, FACE_Y + FACE_CELL - 17, 22, 22);

    const bar = (y: number, h: number, ratio: number, color: number, from = 0) => {
      const r = Phaser.Math.Clamp(ratio, 0, 1 - from);
      g.fillStyle(color).fillRect(BAR_X + BAR_W * from, y, BAR_W * r, h);
    };
    const hpRatio = me.maxHp ? me.hp / me.maxHp : 0;
    const maxed = me.level >= XP.maxLevel;
    g.fillStyle(WOOD.ink).fillRect(BAR_X - 2, 38, BAR_W + 4, 20).fillRect(BAR_X - 2, 58, BAR_W + 4, 16).fillRect(BAR_X - 2, 75, BAR_W + 4, 6);
    bar(40, 16, hpRatio, 0x3fbf4f);
    bar(40, 3, hpRatio, 0x7fe08a);
    if (shield > 0 && me.maxHp) bar(40, 16, shield / me.maxHp, 0xe8f8ff, Math.min(1, hpRatio));
    bar(60, 12, me.maxMana ? me.mana / me.maxMana : 0, 0x4f7fff);
    bar(60, 2, me.maxMana ? me.mana / me.maxMana : 0, 0x8fb0ff);
    bar(77, 2, maxed ? 1 : me.xp / xpToNextLevel(me.level), 0xc9a2ff);
    this.hpText.setText(`${Math.ceil(me.hp)} / ${me.maxHp}${shield > 0 ? ` (+${Math.ceil(shield)})` : ""}`);
    this.manaText.setText(`${Math.floor(me.mana)} / ${me.maxMana}`);
    this.gold.setText(String(me.gold));
    this.kd.setText(`K/D/A ${me.kills}/${me.deaths}/${me.assists}`);

    // Itens com ícone; contorno dourado quando dá para comprar (na base ou morto).
    for (let i = 0; i < SHOP.slots; i++) {
      const id = items[i];
      const icon = this.itemIcons[i]!;
      if (id && isItemId(id)) icon.setTexture(itemTexture(id)).setVisible(true);
      else icon.setVisible(false);
    }
    this.shopHint.setVisible(items.length === 0);
    if (shop) {
      g.lineStyle(2, 0xffd84a).strokeRect(BAR_X - 2, ITEM_Y - 2, SHOP.slots * (ITEM_CELL + ITEM_GAP) + 1, ITEM_CELL + 4);
    }

    // Habilidades: a recarga escurece o ícone de cima para baixo; sem mana fica azulado; antes do nível, apagada.
    const o = this.overlay;
    o.clear();
    for (const [i, s] of skillState.entries()) {
      const view = this.skills.get(s.slot)!;
      const x = SKILL_X + i * (SKILL_CELL + SKILL_GAP) + 4;
      const y = SKILL_Y + 4;
      const size = SKILL_CELL - 8;
      const locked = s.blocked === "locked";
      const total = skillCooldownMs(me, s.slot);
      // Arena: a ultimate carregando escurece a parte que falta e mostra a porcentagem.
      const charging = !locked && isUltUncharged(me, s.slot);
      const cooling = !locked && s.left > 0 && total > 0;
      view.icon.setTint(
        locked ? 0x3a3a3a : s.blocked === "mana" ? 0x7f8cff : s.blocked && !cooling && !charging ? 0x9a9a9a : 0xffffff,
      );
      if (charging) o.fillStyle(0x000000, 0.6).fillRect(x, y, size, size * (1 - me.ultCharge));
      else if (cooling) o.fillStyle(0x000000, 0.6).fillRect(x, y, size, size * Math.min(1, s.left / total));
      view.timer.setText(
        charging
          ? `${Math.floor(me.ultCharge * 100)}%`
          : cooling
            ? s.left >= 10_000
              ? String(Math.ceil(s.left / 1000))
              : (s.left / 1000).toFixed(1)
            : "",
      );
      view.key.setAlpha(locked ? 0.5 : 1);
      const cost = stats?.skills[s.slot].manaCost ?? 0;
      view.info
        .setText(locked ? `nv ${SKILL_UNLOCK_LEVEL[s.slot]}` : `${cost} mana`)
        .setColor(s.blocked === "mana" ? "#8fb0ff" : WOOD.muted);
    }

    // Poção: quantas tem; fazendo efeito, o verde some de cima para baixo. Retorno: enche enquanto canaliza.
    const inner = (y: number) => ({ x: ACTION_X + 3, y: y + 3, size: ACTION_CELL - 6 });
    const pot = inner(POTION_Y);
    this.potion.icon.setTint(me.potions > 0 && !me.dead ? 0xffffff : 0x5a5a5a);
    this.potion.info.setText(me.potions > 0 ? String(me.potions) : "").setColor(potionLeft > 0 ? "#7fe08a" : WOOD.text);
    if (potionLeft > 0) {
      const frac = Math.min(1, potionLeft / (CONSUMABLES.pocao.seconds * 1000));
      o.fillStyle(0x3fbf4f, 0.35).fillRect(pot.x, pot.y + pot.size * (1 - frac), pot.size, pot.size * frac);
    }
    const rec = inner(RECALL_Y);
    this.recall.icon.setTint(canRecall ? 0xffffff : 0x5a5a5a);
    this.recall.info.setText(recallLeft > 0 ? (recallLeft / 1000).toFixed(1) : "");
    if (recallLeft > 0) {
      const frac = 1 - recallLeft / (RECALL.channelSeconds * 1000);
      o.fillStyle(0x9fd0ff, 0.4).fillRect(rec.x, rec.y + rec.size * (1 - frac), rec.size, rec.size * frac);
    }
  }

  /** Dica do que está sob o mouse, com os números de agora (nível e itens). */
  private updateTip(me: Hero): void {
    const hover = this.hover;
    if (!hover || !this.container.visible) {
      if (this.tip.shown && !hover) this.tip.hide();
      return;
    }
    const { what } = hover;
    let html = "";
    if (what.kind === "face") html = heroTipHtml(me.heroType as HeroType);
    else if (what.kind === "skill") html = `<div class="tip-skill">${skillHtml(me, what.slot, { key: skillKey(what.slot) })}</div>`;
    else {
      const id = [...me.items][what.index];
      if (id && isItemId(id)) html = itemTipHtml(id);
    }
    if (!html) {
      this.tip.hide();
      return;
    }
    // Na tela: a câmera do HUD tem o zoom do tamanho do HUD (Configurações).
    const b = hover.target.getBounds();
    const z = hover.target.scene.cameras.main.zoom;
    this.tip.show(html, { x: b.x * z, y: b.y * z, width: b.width * z, height: b.height * z });
  }
}
