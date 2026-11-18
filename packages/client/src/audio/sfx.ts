// Efeitos sonoros sintetizados com Web Audio: nada de arquivo de áudio para carregar.
// Cada som é uma receita curta de osciladores e ruído com envelope de volume.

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
  | "defeat";

const MUTE_KEY = "moba:mudo";
const MASTER_VOLUME = 0.22;
/** Intervalo mínimo entre dois sons iguais, para não virar barulho com muitos golpes ao mesmo tempo. */
const MIN_GAP_MS: Partial<Record<SoundName, number>> = { hit: 60, hurt: 90, shoot: 60, tower: 120, gold: 50 };

class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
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
    // O navegador só libera áudio depois de um gesto do jogador.
    const unlock = () => {
      this.ensureContext();
      void this.ctx?.resume();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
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

  /** `volume` de 0 a 1, multiplicado pelo volume geral. */
  play(name: SoundName, volume = 1): void {
    if (this.mutedValue) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== "running" || !this.master) return;
    const nowMs = performance.now();
    const gap = MIN_GAP_MS[name];
    if (gap !== undefined && nowMs - (this.lastPlayed.get(name) ?? -Infinity) < gap) return;
    this.lastPlayed.set(name, nowMs);
    RECIPES[name](this, ctx.currentTime, Math.max(0, Math.min(1, volume)));
  }

  private ensureContext(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext;
    if (!Ctor) return undefined;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = MASTER_VOLUME;
    this.master.connect(this.ctx.destination);
    // 1 s de ruído branco reaproveitado em golpes e explosões.
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return this.ctx;
  }

  /** Nota com frequência deslizando de `from` para `to`. */
  tone(t: number, from: number, to: number, dur: number, vol: number, type: OscillatorType = "square"): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Rajada de ruído filtrado (golpes, explosões). */
  burst(t: number, dur: number, vol: number, filterFreq: number, filterType: BiquadFilterType = "lowpass"): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}

type Recipe = (s: Sfx, t: number, v: number) => void;

const RECIPES: Record<SoundName, Recipe> = {
  click: (s, t, v) => s.tone(t, 900, 700, 0.05, 0.25 * v),
  ready: (s, t, v) => {
    s.tone(t, 523, 523, 0.08, 0.3 * v);
    s.tone(t + 0.08, 784, 784, 0.12, 0.3 * v);
  },
  hit: (s, t, v) => {
    s.burst(t, 0.07, 0.5 * v, 1800);
    s.tone(t, 220, 110, 0.06, 0.25 * v);
  },
  hurt: (s, t, v) => {
    s.burst(t, 0.1, 0.45 * v, 900);
    s.tone(t, 160, 70, 0.12, 0.35 * v, "sawtooth");
  },
  shoot: (s, t, v) => s.tone(t, 1200, 500, 0.08, 0.18 * v, "triangle"),
  tower: (s, t, v) => {
    s.tone(t, 140, 60, 0.18, 0.4 * v, "sawtooth");
    s.burst(t, 0.12, 0.3 * v, 500);
  },
  fireball: (s, t, v) => s.burst(t, 0.35, 0.35 * v, 1200, "bandpass"),
  arrow: (s, t, v) => {
    s.tone(t, 1600, 900, 0.12, 0.25 * v, "triangle");
    s.burst(t, 0.08, 0.2 * v, 4000, "highpass");
  },
  dash: (s, t, v) => {
    s.burst(t, 0.22, 0.4 * v, 700, "bandpass");
    s.tone(t, 300, 120, 0.2, 0.2 * v, "sawtooth");
  },
  explosion: (s, t, v) => {
    s.burst(t, 0.55, 0.8 * v, 600);
    s.tone(t, 110, 40, 0.4, 0.5 * v, "sine");
  },
  gold: (s, t, v) => {
    s.tone(t, 1319, 1319, 0.06, 0.2 * v, "triangle");
    s.tone(t + 0.06, 1760, 1760, 0.12, 0.2 * v, "triangle");
  },
  levelUp: (s, t, v) => {
    [523, 659, 784, 1047].forEach((f, i) => s.tone(t + i * 0.08, f, f, 0.14, 0.28 * v, "triangle"));
  },
  kill: (s, t, v) => {
    s.tone(t, 392, 392, 0.1, 0.3 * v);
    s.tone(t + 0.1, 587, 587, 0.18, 0.3 * v);
  },
  death: (s, t, v) => {
    [392, 330, 262, 196].forEach((f, i) => s.tone(t + i * 0.12, f, f * 0.97, 0.16, 0.3 * v, "sawtooth"));
  },
  towerDown: (s, t, v) => {
    s.burst(t, 0.9, 0.7 * v, 300);
    s.tone(t, 90, 30, 0.8, 0.5 * v, "sine");
  },
  error: (s, t, v) => s.tone(t, 180, 160, 0.12, 0.25 * v, "square"),
  victory: (s, t, v) => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => s.tone(t + i * 0.12, f, f, 0.25, 0.3 * v, "triangle"));
  },
  defeat: (s, t, v) => {
    [440, 392, 349, 262].forEach((f, i) => s.tone(t + i * 0.18, f, f * 0.98, 0.3, 0.3 * v, "sawtooth"));
  },
};

/** Instância única de sons do jogo. */
export const sfx = new Sfx();
