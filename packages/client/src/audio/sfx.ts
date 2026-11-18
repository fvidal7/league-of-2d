import type Phaser from "phaser";

// Efeitos sonoros do pacote Ninja Adventure (public/assets/ninja/sfx), tocados pelo Phaser.
// Os arquivos já vêm com volume parecido (normalizados na conversão); aqui só o ajuste fino.

export type SoundName =
  | "click"
  | "ready"
  | "hit"
  | "hurt"
  | "shoot"
  | "tower"
  | "fireball"
  | "arrow"
  | "dash"
  | "explosion"
  | "gold"
  | "levelUp"
  | "kill"
  | "death"
  | "towerDown"
  | "error"
  | "victory"
  | "defeat"
  | "heal"
  | "magic"
  | "smoke";

/** Volume de cada som (0 a 1) antes do volume geral. Golpes repetidos ficam mais baixos. */
const VOLUME: Record<SoundName, number> = {
  click: 0.6,
  ready: 0.7,
  hit: 0.55,
  hurt: 0.7,
  shoot: 0.45,
  tower: 0.7,
  fireball: 0.8,
  arrow: 0.8,
  dash: 0.8,
  explosion: 0.8,
  gold: 0.5,
  levelUp: 0.8,
  kill: 0.8,
  death: 0.8,
  towerDown: 0.9,
  error: 0.5,
  victory: 0.9,
  defeat: 0.9,
  heal: 0.6,
  magic: 0.7,
  smoke: 0.7,
};

export const SOUND_NAMES = Object.keys(VOLUME) as SoundName[];

/** Chave do som no cache de áudio do Phaser. */
export function soundKey(name: SoundName): string {
  return `sfx-${name}`;
}

const MUTE_KEY = "moba:mudo";
const MASTER_VOLUME = 0.6;
/** Intervalo mínimo entre dois sons iguais, para não virar barulho com muitos golpes ao mesmo tempo. */
const MIN_GAP_MS: Partial<Record<SoundName, number>> = { hit: 60, hurt: 90, shoot: 60, tower: 120, gold: 50, heal: 400 };

class Sfx {
  private manager?: Phaser.Sound.BaseSoundManager;
  private readonly lastPlayed = new Map<SoundName, number>();
  private mutedValue: boolean;

  constructor() {
    let muted = false;
    try {
      muted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      // sem storage: começa com som
    }
    this.mutedValue = muted;
  }

  /** Liga ao gerenciador de som do jogo (chamado no Boot, depois de carregar os arquivos). */
  attach(manager: Phaser.Sound.BaseSoundManager): void {
    this.manager = manager;
  }

  get muted(): boolean {
    return this.mutedValue;
  }

  toggleMute(): boolean {
    this.mutedValue = !this.mutedValue;
    try {
      localStorage.setItem(MUTE_KEY, this.mutedValue ? "1" : "0");
    } catch {
      // ok
    }
    return this.mutedValue;
  }

  /** `volume` de 0 a 1, multiplicado pelo volume do som e pelo geral. */
  play(name: SoundName, volume = 1): void {
    const manager = this.manager;
    // Antes do primeiro clique/tecla o navegador bloqueia o áudio: descarta em vez de acumular.
    if (this.mutedValue || !manager || manager.locked) return;
    const nowMs = performance.now();
    const gap = MIN_GAP_MS[name];
    if (gap !== undefined && nowMs - (this.lastPlayed.get(name) ?? -Infinity) < gap) return;
    this.lastPlayed.set(name, nowMs);
    const v = Math.max(0, Math.min(1, volume));
    manager.play(soundKey(name), { volume: MASTER_VOLUME * VOLUME[name] * v });
  }
}

/** Instância única de sons do jogo. */
export const sfx = new Sfx();
