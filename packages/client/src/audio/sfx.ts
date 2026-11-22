import type Phaser from "phaser";

// Efeitos sonoros do pacote Ninja Adventure (public/assets/ninja/sfx), tocados pelo Phaser.
// Os arquivos já vêm com volume parecido (normalizados na conversão); aqui só o ajuste fino.
// Regra geral: som só no que traz informação (meu golpe em herói, golpe em mim, habilidades,
// abates, torres, nível). Coisas que acontecem o tempo todo (ouro, golpe em minion, disparo
// básico) ficam mudas.

export type SoundName =
  | "click"
  | "ready"
  | "hit"
  | "hurt"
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
  | "smoke"
  | "ping"
  | "pingAlert";

/** Volume de cada som (0 a 1) antes do volume geral. Os mais frequentes ficam mais baixos. */
const VOLUME: Record<SoundName, number> = {
  click: 0.5,
  ready: 0.55,
  hit: 0.4,
  hurt: 0.5,
  tower: 0.55,
  fireball: 0.6,
  arrow: 0.55,
  dash: 0.55,
  explosion: 0.65,
  gold: 0.45,
  levelUp: 0.7,
  kill: 0.75,
  death: 0.75,
  towerDown: 0.8,
  error: 0.4,
  victory: 0.85,
  defeat: 0.85,
  heal: 0.5,
  magic: 0.55,
  smoke: 0.55,
  ping: 0.45,
  pingAlert: 0.5,
};

export const SOUND_NAMES = Object.keys(VOLUME) as SoundName[];

/** Chave do som no cache de áudio do Phaser. */
export function soundKey(name: SoundName): string {
  return `sfx-${name}`;
}

const MUTE_KEY = "moba:mudo";
const MASTER_VOLUME = 0.45;
/** Intervalo mínimo entre dois sons iguais, para não virar barulho com muitos golpes ao mesmo tempo. */
const MIN_GAP_MS: Partial<Record<SoundName, number>> = {
  hit: 250,
  hurt: 400,
  tower: 600,
  gold: 80,
  heal: 600,
  arrow: 150,
  magic: 200,
  explosion: 200,
  dash: 150,
  smoke: 200,
  fireball: 150,
  ping: 150,
  pingAlert: 300,
};
/** No máximo tantos sons de jogo nessa janela; o resto é descartado (briga grande não vira chiado). */
const BURST_LIMIT = 3;
const BURST_WINDOW_MS = 300;
/** Esses sempre tocam, mesmo com a janela cheia: são raros e dizem algo importante. */
const ALWAYS: ReadonlySet<SoundName> = new Set<SoundName>([
  "click",
  "error",
  "kill",
  "death",
  "levelUp",
  "towerDown",
  "victory",
  "defeat",
  "ping",
  "pingAlert",
]);
/** Variação aleatória de tom (em cents) a cada toque, para o mesmo som não soar idêntico em sequência. */
const DETUNE_CENTS = 120;

class Sfx {
  private manager?: Phaser.Sound.BaseSoundManager;
  private readonly lastPlayed = new Map<SoundName, number>();
  private recent: number[] = [];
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
    const important = ALWAYS.has(name);
    if (!important) {
      this.recent = this.recent.filter((t) => nowMs - t < BURST_WINDOW_MS);
      if (this.recent.length >= BURST_LIMIT) return;
      this.recent.push(nowMs);
    }
    this.lastPlayed.set(name, nowMs);
    const v = Math.max(0, Math.min(1, volume));
    const detune = important ? 0 : (Math.random() * 2 - 1) * DETUNE_CENTS;
    manager.play(soundKey(name), { volume: MASTER_VOLUME * VOLUME[name] * v, detune });
  }
}

/** Instância única de sons do jogo. */
export const sfx = new Sfx();
