import type Phaser from "phaser";
import { HERO_TYPES, ITEMS, RUNE_KINDS, SKILL_SLOTS, isCampMonsterKind, type HeroType, type ItemId, type RuneKind, type SkillSlot } from "@moba/shared";
import { SOUND_NAMES, soundKey } from "../audio/sfx";
import { NINJA_SHEET, OWN_ART_DIR, OWN_HERO_SHEETS, type CharacterSheet } from "./characterSheet";

export type { CharacterSheet } from "./characterSheet";

// Sprites do Ninja Adventure Asset Pack (CC0), em public/assets/ninja.
// Personagens: folha 64×112 com quadros de 16×16, 4 colunas (direções) × 7 linhas:
//   linhas 0–3 = andar (a linha 0 também serve de parado), 4 = ataque, 5 = pulo, 6 = extras.
// Monstros: folha 64×64, só as 4 linhas de andar (sem pose de ataque: o ataque vira um bote).

const BASE = "assets/ninja";

/** Direções na ordem das colunas da folha de personagem. */
export const DIRECTIONS = ["down", "up", "left", "right"] as const;
export type Direction = (typeof DIRECTIONS)[number];

const CHAR_COLS = 4;


export const CHARACTER_KEYS = {
  cavaleiro: "hero-cavaleiro",
  maga: "hero-maga",
  arqueiro: "hero-arqueiro",
  monge: "hero-monge",
  ninja: "hero-ninja",
  samurai: "hero-samurai",
  xama: "hero-xama",
  princesa: "hero-princesa",
  envenenador: "hero-envenenador",
  berserker: "hero-berserker",
  malabarista: "hero-malabarista",
  coruja: "hero-coruja",
  carcereiro: "hero-carcereiro",
  guardia: "hero-guardia",
  melee_blue: "minion-melee-blue",
  melee_red: "minion-melee-red",
  ranged_blue: "minion-ranged-blue",
  ranged_red: "minion-ranged-red",
  cogumelo: "monster-cogumelo",
  fera: "monster-fera",
  urso: "monster-urso",
  slime: "monster-slime",
  slimeMini: "monster-slime-mini",
} as const;

const CHARACTER_FILES: Record<string, string> = {
  [CHARACTER_KEYS.cavaleiro]: "heroes/cavaleiro.png",
  [CHARACTER_KEYS.maga]: "heroes/maga.png",
  [CHARACTER_KEYS.arqueiro]: "heroes/arqueiro.png",
  [CHARACTER_KEYS.monge]: "heroes/monge.png",
  [CHARACTER_KEYS.ninja]: "heroes/ninja.png",
  [CHARACTER_KEYS.samurai]: "heroes/samurai.png",
  [CHARACTER_KEYS.xama]: "heroes/xama.png",
  [CHARACTER_KEYS.princesa]: "heroes/princesa.png",
  // Heróis feitos de monstro (folha 64×64): Snake2 e Beast.
  [CHARACTER_KEYS.envenenador]: "heroes/envenenador.png",
  [CHARACTER_KEYS.berserker]: "heroes/berserker.png",
  [CHARACTER_KEYS.malabarista]: "heroes/malabarista.png",
  // Owl2 (folha de monstro 64×64).
  [CHARACTER_KEYS.coruja]: "heroes/coruja.png",
  // SkeletonDemon e NinjaWater (personagens 64×112).
  [CHARACTER_KEYS.carcereiro]: "heroes/carcereiro.png",
  [CHARACTER_KEYS.guardia]: "heroes/guardia.png",
  [CHARACTER_KEYS.melee_blue]: "minions/melee_blue.png",
  [CHARACTER_KEYS.melee_red]: "minions/melee_red.png",
  [CHARACTER_KEYS.ranged_blue]: "minions/ranged_blue.png",
  [CHARACTER_KEYS.ranged_red]: "minions/ranged_red.png",
  // Monstros dos acampamentos: folha 64×64 (só as 4 linhas de andar).
  [CHARACTER_KEYS.cogumelo]: "monsters/cogumelo.png",
  [CHARACTER_KEYS.fera]: "monsters/fera.png",
  [CHARACTER_KEYS.urso]: "monsters/urso.png",
  [CHARACTER_KEYS.slime]: "monsters/slime.png",
  [CHARACTER_KEYS.slimeMini]: "monsters/slime_mini.png",
};

/** Folhas fora do padrão do pacote, por textura (heróis com arte própria). */
const CUSTOM_SHEETS: Record<string, CharacterSheet> = {};
/** Caminho da arte própria a partir de `BASE` (o loader do Phaser põe `BASE` na frente). */
const OWN_FROM_BASE = `../${OWN_ART_DIR.split("/").pop()}`;
for (const [type, sheet] of Object.entries(OWN_HERO_SHEETS)) {
  const key = heroTexture(type);
  CUSTOM_SHEETS[key] = sheet;
  CHARACTER_FILES[key] = `${OWN_FROM_BASE}/heroes/${type}.png`;
}

export function characterSheet(texture: string): CharacterSheet {
  return CUSTOM_SHEETS[texture] ?? NINJA_SHEET;
}

/** Textura do personagem de um herói (cai no cavaleiro se o tipo for desconhecido). */
export function heroTexture(heroType: string): string {
  return (CHARACTER_KEYS as Record<string, string>)[heroType] ?? CHARACTER_KEYS.cavaleiro;
}

/** Heróis desenhados com folha de monstro: sem pose de ataque, atacam com um bote. */
const MONSTER_HEROES: ReadonlySet<HeroType> = new Set(["envenenador", "berserker", "coruja"]);

export function heroIsMonster(heroType: string): boolean {
  if (!MONSTER_HEROES.has(heroType as HeroType)) return false;
  // Uma folha própria com ataque troca o bote pela animação.
  return !CUSTOM_SHEETS[heroTexture(heroType)]?.attack;
}

/** Quanto dura a animação de ataque de várias poses (a pose única do pacote fica `ATTACK_POSE_MS`). */
export const ATTACK_ANIM_MS = 280;

export function minionTexture(kind: string, team: string): string {
  const k = `${kind === "ranged" ? "ranged" : "melee"}_${team === "red" ? "red" : "blue"}` as const;
  return CHARACTER_KEYS[k];
}

export function campMonsterTexture(kind: string): string {
  return isCampMonsterKind(kind) ? CHARACTER_KEYS[kind] : CHARACTER_KEYS.cogumelo;
}

/** Retrato (38×38) usado no HUD. */
export function heroFaceTexture(heroType: string): string {
  return `face-${heroType in FACE_FILES ? heroType : "cavaleiro"}`;
}
const FACE_FILES: Record<string, string> = {
  cavaleiro: "heroes/cavaleiro_face.png",
  maga: "heroes/maga_face.png",
  arqueiro: "heroes/arqueiro_face.png",
  monge: "heroes/monge_face.png",
  ninja: "heroes/ninja_face.png",
  samurai: "heroes/samurai_face.png",
  xama: "heroes/xama_face.png",
  princesa: "heroes/princesa_face.png",
  envenenador: "heroes/envenenador_face.png",
  berserker: "heroes/berserker_face.png",
  malabarista: "heroes/malabarista_face.png",
  coruja: "heroes/coruja_face.png",
  carcereiro: "heroes/carcereiro_face.png",
  guardia: "heroes/guardia_face.png",
};
for (const type of Object.keys(OWN_HERO_SHEETS)) FACE_FILES[type] = `${OWN_FROM_BASE}/heroes/${type}_face.png`;

export function idleFrame(texture: string, dir: Direction): number {
  return characterSheet(texture).walk.row * CHAR_COLS + DIRECTIONS.indexOf(dir);
}

/** Primeiro quadro da pose de ataque (folha sem ataque: o parado). */
export function attackFrame(texture: string, dir: Direction): number {
  const attack = characterSheet(texture).attack;
  return attack ? attack.row * CHAR_COLS + DIRECTIONS.indexOf(dir) : idleFrame(texture, dir);
}

export function walkAnimKey(texture: string, dir: Direction): string {
  return `${texture}:walk-${dir}`;
}

/** Animação de ataque (só existe quando a folha tem mais de um quadro de ataque). */
export function attackAnimKey(texture: string, dir: Direction): string | undefined {
  const attack = characterSheet(texture).attack;
  return attack && attack.frames > 1 ? `${texture}:attack-${dir}` : undefined;
}

/** Pergaminho de cada runa (16×16). */
export function runeTexture(kind: RuneKind): string {
  return `rune-${kind}`;
}

/** Monstros neutros (quadros de 50×50). */
export const MONSTER_KEYS = {
  ciclopeIdle: "monster-ciclope-idle",
} as const;

/** Tilesets (quadros de 16×16, exceto as torres, de 32×32). */
export const TILES = {
  floor: "ts-floor",
  water: "ts-water",
  nature: "ts-nature",
  towers: "ts-towers",
} as const;

export const FX = {
  shadow: "fx-shadow",
  flagBlue: "fx-flag-blue",
  flagRed: "fx-flag-red",
  fireball: "fx-fireball",
  energyball: "fx-energyball",
  canonball: "fx-canonball",
  arrow: "fx-arrow",
  shuriken: "fx-shuriken",
  /** Kunai 14×5 (faca do Malabarista). */
  kunai: "fx-kunai",
  explosion: "fx-explosion",
  smoke: "fx-smoke",
} as const;

/** Animações de efeitos com o mesmo nome da textura. */
const FX_SHEETS: { key: string; file: string; w: number; h: number; fps: number; repeat: number }[] = [
  { key: FX.flagBlue, file: "fx/flag_blue.png", w: 16, h: 16, fps: 8, repeat: -1 },
  { key: FX.flagRed, file: "fx/flag_red.png", w: 16, h: 16, fps: 8, repeat: -1 },
  { key: FX.fireball, file: "fx/fireball.png", w: 16, h: 16, fps: 12, repeat: -1 },
  { key: FX.energyball, file: "fx/energyball.png", w: 16, h: 16, fps: 12, repeat: -1 },
  { key: FX.canonball, file: "fx/canonball.png", w: 16, h: 16, fps: 12, repeat: -1 },
  { key: FX.shuriken, file: "fx/shuriken.png", w: 16, h: 16, fps: 16, repeat: -1 },
  { key: FX.explosion, file: "fx/explosion.png", w: 40, h: 40, fps: 20, repeat: 0 },
  { key: FX.smoke, file: "fx/smoke.png", w: 32, h: 32, fps: 16, repeat: 0 },
];

export function preloadAssets(scene: Phaser.Scene): void {
  const load = scene.load;
  load.setPath(BASE);
  for (const [key, file] of Object.entries(CHARACTER_FILES)) {
    const { frame } = characterSheet(key);
    load.spritesheet(key, file, { frameWidth: frame, frameHeight: frame });
  }
  for (const [type, file] of Object.entries(FACE_FILES)) load.image(`face-${type}`, file);
  load.image(TILES.floor, "tiles/floor.png");
  load.image(TILES.water, "tiles/water.png");
  load.image(TILES.nature, "tiles/nature.png");
  load.spritesheet(TILES.towers, "tiles/towers.png", { frameWidth: 32, frameHeight: 32 });
  load.image(FX.shadow, "fx/shadow.png");
  for (const kind of RUNE_KINDS) load.image(runeTexture(kind), `runes/${kind}.png`);
  load.spritesheet(MONSTER_KEYS.ciclopeIdle, "monsters/ciclope_idle.png", { frameWidth: 50, frameHeight: 50 });
  for (const name of SOUND_NAMES) load.audio(soundKey(name), `sfx/${name}.wav`);
  load.image(FX.arrow, "fx/arrow.png");
  load.image(FX.kunai, "fx/kunai.png");
  for (const fx of FX_SHEETS) load.spritesheet(fx.key, fx.file, { frameWidth: fx.w, frameHeight: fx.h });
  // Interface (tema de madeira) e ícones de item e habilidade do HUD.
  for (const [key, file] of Object.entries(UI_FILES)) load.image(key, file);
  for (const id of Object.keys(ITEMS) as ItemId[]) load.image(itemTexture(id), `ui/items/${id}.png`);
  for (const type of HERO_TYPES) {
    for (const slot of SKILL_SLOTS) load.image(skillTexture(type, slot), `ui/skills/${type}_${slot}.png`);
  }
  load.setPath();
}

/** Peças do tema de madeira (as mesmas das telas em HTML). */
export const UI = {
  /** Moldura 16×16 com o miolo escuro; 9 fatias de 5 px. */
  panel: "ui-panel",
  /** Célula de inventário 16×16; 9 fatias de 3 px. */
  cell: "ui-cell",
  /** Botão 16×8; 9 fatias de 2 px. */
  button: "ui-button",
  buttonHover: "ui-button-hover",
  coin: "ui-coin",
  /** Ícone 24×24 do retorno à base (tecla B). */
  recall: "ui-recall",
  /** Ícone 24×24 da poção de vida (tecla 1). */
  potion: "ui-potion",
} as const;

const UI_FILES: Record<string, string> = {
  [UI.panel]: "ui/panel_dark.png",
  [UI.cell]: "ui/cell.png",
  [UI.button]: "ui/button.png",
  [UI.buttonHover]: "ui/button_hover.png",
  [UI.coin]: "ui/coin.png",
  [UI.recall]: "ui/retorno.png",
  [UI.potion]: "ui/items/pocao.png",
};

/** Ícone 24×24 do item. */
export function itemTexture(id: ItemId): string {
  return `item-${id}`;
}

/** Ícone 24×24 da habilidade. */
export function skillTexture(heroType: string, slot: SkillSlot): string {
  return `skill-${heroType}-${slot}`;
}

/** Cria as animações globais (andar em 4 direções de cada personagem e os efeitos). */
export function createAnimations(scene: Phaser.Scene): void {
  const anims = scene.anims;
  const rows = (row: number, frames: number, texture: string, col: number) =>
    Array.from({ length: frames }, (_, i) => ({ key: texture, frame: (row + i) * CHAR_COLS + col }));
  for (const texture of Object.values(CHARACTER_KEYS)) {
    const sheet = characterSheet(texture);
    DIRECTIONS.forEach((dir, col) => {
      const key = walkAnimKey(texture, dir);
      if (!anims.exists(key)) {
        anims.create({ key, frames: rows(sheet.walk.row, sheet.walk.frames, texture, col), frameRate: sheet.walk.fps, repeat: -1 });
      }
      const attackKey = attackAnimKey(texture, dir);
      if (sheet.attack && attackKey && !anims.exists(attackKey)) {
        anims.create({ key: attackKey, frames: rows(sheet.attack.row, sheet.attack.frames, texture, col), duration: ATTACK_ANIM_MS, repeat: 0 });
      }
    });
  }
  if (!anims.exists(MONSTER_KEYS.ciclopeIdle)) {
    anims.create({
      key: MONSTER_KEYS.ciclopeIdle,
      frames: anims.generateFrameNumbers(MONSTER_KEYS.ciclopeIdle),
      frameRate: 6,
      repeat: -1,
    });
  }
  for (const fx of FX_SHEETS) {
    if (anims.exists(fx.key)) continue;
    anims.create({ key: fx.key, frames: anims.generateFrameNumbers(fx.key), frameRate: fx.fps, repeat: fx.repeat });
  }
}
