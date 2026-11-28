import Phaser from "phaser";
import { HERO_RADIUS, SKILLS, isFeared, isFlying, isPoisoned, isRooted, isSlowed, isStunned, rageLevel } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { FX, heroIsMonster, heroTexture, type Direction } from "../gfx/assets";
import { PIXEL_SCALE } from "../gfx/terrain";
import { NEUTRAL_COLOR, RUNE_COLOR, teamColor, UI_FONT } from "../theme";
import { CharacterSprite } from "./CharacterSprite";
import type { BodyRect, Targetable } from "./hitArea";
import { StatusFx } from "./StatusFx";
import { hpTicks } from "./hpTrail";
import { showDeathFade, showLevelUp, showRespawnGlow } from "./lifeFx";
import { HpTrailBar } from "./unitBar";
import { GEM_TEXTURE, ensureGemTexture } from "./GemView";

const BAR_W = 44;
/** Barra do próprio herói: verde (os outros ficam na cor do time). */
const OWN_BAR_COLOR = 0x3fbf4f;
const BAR_H = 5;
const MANA_H = 3;
/** Caixinha do nível, colada à esquerda da barra de HP. */
const LEVEL_W = 13;
/** Pés do herói um pouco abaixo do centro do círculo de colisão. */
const FEET_Y = 10;
/** Aura da Sede de batalha do Samurai. */
const LIFESTEAL_COLOR = 0xe0403a;
/** Brilho da Fúria imortal do Berserker. */
const UNDYING_COLOR = 0xff5a1f;
/** Aura da Fúria (passiva do Berserker), mais forte quanto menos vida. */
const RAGE_COLOR = 0xc0392b;
/** Voo da Coruja: quanto o boneco sobe (a sombra fica no chão). */
const FLY_LIFT = 16;
/** Facas do Ricochete (Malabarista): raio da volta em torno dele e quanto tempo leva uma volta. */
const KNIFE_ORBIT = 22;
const KNIFE_TURN_MS = 1400;
/** Nome acima da cabeça: tamanho com o zoom 1 e o mínimo na tela (px), para dar para ler com a câmera afastada (toque). */
const NAME_PX = 12;
const NAME_MIN_SCREEN_PX = 12;

/** O que a view precisa de um herói: o próprio Hero ou a casca da Troca de pele, que imita o dono. */
export type HeroLook = Pick<
  Hero,
  | "heroType"
  | "x"
  | "y"
  | "team"
  | "name"
  | "connected"
  | "botControlled"
  | "dead"
  | "hidden"
  | "level"
  | "hp"
  | "maxHp"
  | "mana"
  | "maxMana"
  | "shieldHp"
  | "shieldUntil"
  | "stunUntil"
  | "slowUntil"
  | "rootUntil"
  | "epicBuffUntil"
  | "speedUntil"
  | "lifestealUntil"
  | "poisonUntil"
  | "fearUntil"
  | "undyingUntil"
  | "rushUntil"
  | "runeRegenUntil"
  | "runeGuardUntil"
  | "airborneUntil"
  | "flyingUntil"
  | "passiveStacks"
  | "gems"
>;

/** A casca vista pelos inimigos: o dono parado, vivo, sem efeito (só as runas do time; HP do dono agora). */
export function decoyLook(owner: Hero, at: { x: number; y: number }): HeroLook {
  return {
    heroType: owner.heroType,
    x: at.x,
    y: at.y,
    team: owner.team,
    name: owner.name,
    connected: true,
    botControlled: owner.botControlled,
    dead: false,
    hidden: false,
    level: owner.level,
    hp: owner.hp,
    maxHp: owner.maxHp,
    mana: owner.mana,
    maxMana: owner.maxMana,
    shieldHp: 0,
    shieldUntil: 0,
    stunUntil: 0,
    slowUntil: 0,
    rootUntil: 0,
    epicBuffUntil: 0,
    // As runas valem para o time inteiro: sem a aura delas, a casca se entregaria.
    speedUntil: owner.speedUntil,
    lifestealUntil: 0,
    poisonUntil: 0,
    fearUntil: 0,
    undyingUntil: 0,
    rushUntil: 0,
    runeRegenUntil: owner.runeRegenUntil,
    runeGuardUntil: owner.runeGuardUntil,
    airborneUntil: 0,
    flyingUntil: 0,
    // As facas do Ricochete também: sem elas, a casca se entregaria.
    passiveStacks: owner.passiveStacks,
    // E as gemas que ele leva (modo gemas).
    gems: owner.gems,
  };
}

/** Visual do herói: sprite animado, anel do time no chão, nome, nível e barra de HP acima da cabeça. */
export class HeroView implements Targetable {
  readonly container: Phaser.GameObjects.Container;
  private readonly character: CharacterSprite;
  private readonly label: Phaser.GameObjects.Text;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  /** Rastro do dano (pedaço claro que encolhe) e marcas de HP, por cima da barra. */
  private readonly trail: HpTrailBar;
  private readonly ticks: Phaser.GameObjects.Graphics;
  private ticksMaxHp = 0;
  /** Cor da parte cheia da barra de HP. */
  private readonly barColor: number;
  private readonly levelText: Phaser.GameObjects.Text;
  /** Modo gemas: gema e quantas ele leva, à direita da barra de HP (some sem nenhuma). */
  private readonly gemIcon: Phaser.GameObjects.Image;
  private readonly gemText: Phaser.GameObjects.Text;
  private readonly status: StatusFx;
  /** Brilho no chão: roxo com a Bênção do Ciclope, amarelo com a runa de velocidade. */
  private readonly buffAura: Phaser.GameObjects.Ellipse;
  /** Fúria do Berserker: cresce e fica mais forte conforme ele perde vida. */
  private readonly rageAura: Phaser.GameObjects.Ellipse;
  /** Sombra no chão enquanto voa (o resto do boneco sobe `lift` px). */
  private readonly flyShadow: Phaser.GameObjects.Ellipse;
  /** Facas do Ricochete girando em volta dele: uma por golpe contado. */
  private readonly knives: Phaser.GameObjects.Image[] = [];
  private readonly baseColor: number;
  private readonly barY: number;
  private lastBars = "";
  /** Tamanho da fonte do nome agora (px na tela); muda com o zoom da câmera. */
  private nameScreenPx = NAME_PX;
  private lift = 0;
  private flying = false;
  /** O que a última sincronização viu: a mudança vira efeito (morrer, renascer, subir de nível). */
  private wasDead?: boolean;
  private lastLevel?: number;

  constructor(
    scene: Phaser.Scene,
    hero: HeroLook,
    private readonly isLocal: boolean,
  ) {
    this.baseColor = teamColor(hero.team);
    this.character = new CharacterSprite(scene, {
      texture: heroTexture(hero.heroType),
      scale: PIXEL_SCALE,
      feetY: FEET_Y,
      ringColor: this.baseColor,
      ringStroke: isLocal ? 0xffe066 : undefined,
      ringWidth: HERO_RADIUS * 2 + 4,
      lunge: heroIsMonster(hero.heroType),
    });
    this.barY = this.character.top - 8;
    this.label = scene.add
      .text(0, this.barY - 3, hero.name, { fontFamily: UI_FONT, fontSize: `${NAME_PX}px`, color: "#ffffff" })
      .setOrigin(0.5, 1)
      .setStroke("#000000", 3);
    this.hpBar = scene.add.graphics();
    this.trail = new HpTrailBar(scene, -BAR_W / 2, this.barY, BAR_W, BAR_H);
    this.ticks = scene.add.graphics();
    this.barColor = isLocal ? OWN_BAR_COLOR : this.baseColor;
    const barsH = isLocal ? BAR_H + MANA_H + 1 : BAR_H;
    this.levelText = scene.add
      .text(-BAR_W / 2 - 2 - LEVEL_W / 2, this.barY + barsH / 2, String(hero.level), {
        fontFamily: UI_FONT,
        fontSize: "10px",
        color: "#ffe066",
      })
      .setOrigin(0.5, 0.5)
      .setStroke("#000000", 2);
    ensureGemTexture(scene);
    this.gemIcon = scene.add
      .image(BAR_W / 2 + 8, this.barY + barsH / 2, GEM_TEXTURE)
      .setScale(1.5)
      .setVisible(false);
    this.gemText = scene.add
      .text(BAR_W / 2 + 14, this.barY + barsH / 2, "", { fontFamily: UI_FONT, fontSize: "11px", color: "#ffd2ff" })
      .setOrigin(0, 0.5)
      .setStroke("#000000", 3)
      .setVisible(false);
    this.status = new StatusFx(scene, this.barY - 22, FEET_Y, HERO_RADIUS);
    this.buffAura = scene.add
      .ellipse(0, FEET_Y - 2, HERO_RADIUS * 2 + 22, HERO_RADIUS + 12, NEUTRAL_COLOR, 0.35)
      .setStrokeStyle(2, NEUTRAL_COLOR, 0.9)
      .setVisible(false);
    scene.tweens.add({ targets: this.buffAura, alpha: 0.45, duration: 600, yoyo: true, repeat: -1 });
    this.rageAura = scene.add
      .ellipse(0, FEET_Y - 2, HERO_RADIUS * 2 + 10, HERO_RADIUS + 6, RAGE_COLOR, 0.3)
      .setStrokeStyle(2, RAGE_COLOR, 0.8)
      .setVisible(false);
    this.flyShadow = scene.add.ellipse(0, FEET_Y + FLY_LIFT, HERO_RADIUS * 2, HERO_RADIUS, 0x000000, 0.35).setVisible(false);
    if (hero.heroType === "malabarista") {
      for (let i = 0; i < SKILLS.ricocheteEvery - 1; i++) this.knives.push(scene.add.image(0, 0, FX.kunai).setScale(2).setVisible(false));
    }
    this.container = scene.add.container(hero.x, hero.y, [this.flyShadow, this.rageAura, this.buffAura, ...this.status.ground, ...this.character.objects, ...this.knives, ...this.status.overlay, this.hpBar, this.trail.gfx, this.ticks, this.levelText, this.gemIcon, this.gemText, this.label]);
    this.container.setDepth(10);
    this.syncStats(hero, 0, hero.team);
  }

  get x(): number {
    return this.container.x;
  }

  get y(): number {
    return this.container.y + this.lift;
  }

  get body(): BodyRect {
    return this.character.body;
  }

  setPosition(x: number, y: number): void {
    const now = performance.now();
    // Voando: o boneco sobe e balança um pouco; a sombra fica no chão, onde ele está de verdade.
    const target = this.flying ? FLY_LIFT + Math.sin(now / 160) * 2 : 0;
    this.lift += (target - this.lift) * 0.25;
    if (Math.abs(this.lift - target) < 0.2) this.lift = target;
    this.flyShadow.setVisible(this.lift > 1).setY(FEET_Y + this.lift);
    this.container.setPosition(x, y - this.lift);
    // Quem está mais abaixo na tela fica na frente.
    this.container.setDepth(10 + y / 10000);
    this.character.track(x, y);
    this.spinKnives(now);
    this.fitName(this.container.scene.cameras.main.zoom);
  }

  /**
   * O nome cresce com o zoom, mas não fica menor que NAME_MIN_SCREEN_PX na tela. A fonte é desenhada
   * no tamanho da tela e encolhida por 1/zoom no mundo, para cada pixel da fonte cair num pixel da tela.
   */
  private fitName(zoom: number): void {
    const screenPx = Math.round(Math.max(NAME_PX * zoom, NAME_MIN_SCREEN_PX));
    if (screenPx !== this.nameScreenPx) {
      this.nameScreenPx = screenPx;
      this.label.setFontSize(screenPx).setStroke("#000000", Math.max(2, Math.round((screenPx * 3) / NAME_PX)));
    }
    if (this.label.scaleX !== 1 / zoom) this.label.setScale(1 / zoom);
  }

  /** Facas do Ricochete dando a volta nele, espaçadas por igual. */
  private spinKnives(now: number): void {
    const shown = this.knives.filter((k) => k.visible);
    const base = ((now % KNIFE_TURN_MS) / KNIFE_TURN_MS) * Math.PI * 2;
    shown.forEach((k, i) => {
      const a = base + (i / shown.length) * Math.PI * 2;
      k.setPosition(Math.cos(a) * KNIFE_ORBIT, FEET_Y - 10 + Math.sin(a) * KNIFE_ORBIT * 0.45);
      // A ponta da faca segue a volta (tangente).
      k.setRotation(a + Math.PI / 2);
    });
  }

  /** Morreu (estava à vista): pisca e apaga; renasceu: brilho no ponto de nascimento; subiu de nível: anel dourado. */
  private lifeEffects(hero: HeroLook, wasVisible: boolean): void {
    const scene = this.container.scene;
    const { x, y } = this.container;
    if (this.wasDead === false && hero.dead && wasVisible) {
      showDeathFade(scene, this.character.ghost(x, y, this.container.depth), x, y + FEET_Y);
    } else if (this.wasDead === true && !hero.dead && this.container.visible) {
      // A posição desenhada ainda é a de onde ele morreu; a do estado já é a do nascimento.
      showRespawnGlow(scene, hero.x, hero.y + FEET_Y, 10 + hero.y / 10000);
    }
    if (this.lastLevel !== undefined && hero.level > this.lastLevel && !hero.dead && this.container.visible) {
      showLevelUp(scene, this.container, FEET_Y, this.character.top + 4, HERO_RADIUS * 2 + 12);
    }
    this.wasDead = hero.dead;
    this.lastLevel = hero.level;
  }

  /** Para onde o boneco está virado. */
  get direction(): Direction {
    return this.character.direction;
  }

  set direction(dir: Direction) {
    this.character.direction = dir;
  }

  /** Pose de ataque virada para o ponto (posição desenhada do alvo). */
  attack(toX: number, toY: number): void {
    this.character.attack(this.x, this.y, toX, toY);
  }

  /**
   * Atualiza nome, HP, escudo, mana (só do próprio herói), efeitos e se está vivo (a posição vem da
   * interpolação). `time` é MatchState.time, para saber quais efeitos ainda valem.
   * `viewerTeam` é o time de quem está jogando: inimigo escondido num arbusto não aparece.
   */
  syncStats(hero: HeroLook, time: number, viewerTeam: string): void {
    const enemyHidden = hero.hidden && hero.team !== viewerTeam;
    // No ar (Mergulho da Coruja): some para todos; no chão fica só a sombra do aviso.
    const airborne = time < hero.airborneUntil;
    const wasVisible = this.container.visible;
    this.container.setVisible(!hero.dead && !enemyHidden && !airborne);
    this.lifeEffects(hero, wasVisible);
    this.flying = isFlying(hero, time);
    // Ricochete: uma faca por golpe contado; com todas, o próximo pula (ficam laranja).
    const stacks = hero.dead ? 0 : hero.passiveStacks;
    const ready = stacks >= this.knives.length;
    this.knives.forEach((k, i) => k.setVisible(i < stacks).setTint(ready ? 0xffa040 : 0xffffff));
    // Conexão caída: herói apagado até ele voltar. Escondido no arbusto: os aliados o veem translúcido.
    // Caiu e o bot ainda não assumiu: apagado e parado. Com o bot, joga normal e avisa no nome.
    this.container.setAlpha(!hero.connected && !hero.botControlled ? 0.45 : hero.hidden ? 0.55 : 1);
    const label = hero.botControlled ? `${hero.name} (bot)` : hero.connected ? hero.name : `${hero.name} (caiu)`;
    if (this.label.text !== label) this.label.setText(label);
    const level = String(hero.level);
    if (this.levelText.text !== level) this.levelText.setText(level);
    const gems = hero.gems > 0 ? String(hero.gems) : "";
    if (this.gemText.text !== gems) {
      this.gemText.setText(gems).setVisible(!!gems);
      this.gemIcon.setVisible(!!gems);
    }
    const epic = time < hero.epicBuffUntil;
    const fast = time < hero.speedUntil;
    const thirst = time < hero.lifestealUntil;
    const undying = time < hero.undyingUntil;
    const rushing = time < hero.rushUntil;
    const regen = time < hero.runeRegenUntil;
    const guard = time < hero.runeGuardUntil;
    const aura = epic || fast || thirst || undying || rushing || regen || guard;
    if (aura) {
      const color = undying
        ? UNDYING_COLOR
        : epic
          ? NEUTRAL_COLOR
          : fast || rushing
            ? RUNE_COLOR.velocidade
            : thirst
              ? LIFESTEAL_COLOR
              : regen
                ? RUNE_COLOR.cura
                : RUNE_COLOR.escudo;
      this.buffAura.setFillStyle(color, 0.35).setStrokeStyle(2, color, 0.9);
    }
    this.buffAura.setVisible(aura);
    const rage = rageLevel(hero);
    this.rageAura.setVisible(rage > 0.05);
    if (rage > 0.05) this.rageAura.setScale(0.8 + rage * 0.6).setFillStyle(RAGE_COLOR, 0.1 + rage * 0.35);
    const shielded = hero.shieldHp > 0 && time < hero.shieldUntil;
    this.status.update({
      stunned: isStunned(hero, time),
      slowed: isSlowed(hero, time),
      shielded,
      rooted: isRooted(hero, time),
      poisoned: isPoisoned(hero, time),
      feared: isFeared(hero, time),
    });
    const hp = hero.maxHp > 0 ? Phaser.Math.Clamp(hero.hp / hero.maxHp, 0, 1) : 0;
    const shield = shielded && hero.maxHp > 0 ? Math.min(1 - hp, hero.shieldHp / hero.maxHp) : 0;
    const mana = hero.maxMana > 0 ? Phaser.Math.Clamp(hero.mana / hero.maxMana, 0, 1) : 0;
    this.drawTicks(hero.maxHp);
    const key = `${hp}|${shield}|${this.isLocal ? mana : 0}`;
    if (key === this.lastBars) return;
    this.lastBars = key;
    // O rastro acompanha HP + escudo: dano no escudo também deixa rastro.
    this.trail.set(Math.min(1, hp + shield));
    const x = -BAR_W / 2;
    const y = this.barY;
    const g = this.hpBar;
    g.clear();
    const height = this.isLocal ? BAR_H + MANA_H + 1 : BAR_H;
    g.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, BAR_W + 2, height + 2);
    // Fundo da caixinha do nível (o número é um Text à parte).
    g.fillStyle(0x000000, 0.8).fillRect(x - 2 - LEVEL_W, y - 1, LEVEL_W, height + 2);
    g.fillStyle(this.barColor).fillRect(x, y, BAR_W * hp, BAR_H);
    // Escudo: trecho branco logo depois do HP.
    if (shield > 0) g.fillStyle(0xe8f8ff).fillRect(x + BAR_W * hp, y, BAR_W * shield, BAR_H);
    if (this.isLocal) g.fillStyle(0x6fa8ff).fillRect(x, y + BAR_H + 1, BAR_W * mana, MANA_H);
  }

  /** Marcas a cada 100 de HP (grossas a cada 500); só mudam com o HP máximo. */
  private drawTicks(maxHp: number): void {
    if (maxHp === this.ticksMaxHp) return;
    this.ticksMaxHp = maxHp;
    const g = this.ticks;
    g.clear();
    const x0 = -BAR_W / 2;
    for (const t of hpTicks(maxHp, BAR_W)) {
      if (t.major) g.fillStyle(0x000000, 0.85).fillRect(x0 + t.x - 0.75, this.barY, 1.5, BAR_H);
      else g.fillStyle(0x000000, 0.55).fillRect(x0 + t.x - 0.4, this.barY, 0.8, BAR_H - 2);
    }
  }

  /** Pisca em branco ao levar dano. */
  flash(): void {
    this.character.flash();
  }

  destroy(): void {
    this.status.destroy();
    this.character.destroy();
    this.container.destroy();
  }
}
