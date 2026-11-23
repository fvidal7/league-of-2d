import Phaser from "phaser";
import { getSettings, onSettingsChange } from "../settings";

// Música do pacote Ninja Adventure (public/assets/ninja/music, origem em CREDITOS.md): uma faixa para o
// menu e o lobby, outra para a partida. Toca num <audio> (vai baixando enquanto toca, sem decodificar a
// faixa inteira na memória), ligado ao contexto de som do Phaser: o volume passa por um GainNode, porque
// no iPhone o `volume` do <audio> não muda nada. Os arquivos só começam a baixar quando a faixa é pedida
// (ou pré-carregada pelo menu), depois que a primeira tela já apareceu.

export type MusicTrack = "menu" | "match";

const BASE = "assets/ninja/music";

/** Volume de cada faixa antes do das Configurações: a música fica por baixo dos efeitos. */
const LEVEL: Record<MusicTrack, number> = { menu: 0.4, match: 0.25 };
/** Transição ao trocar de faixa (uma some enquanto a outra entra) e ao parar. */
const FADE_MS = 1500;
const TICK_MS = 50;

interface Player {
  readonly el: HTMLAudioElement;
  gain?: GainNode;
  /** 0 a 1: onde a transição está. */
  level: number;
  /** 0 = sumindo (pausa ao chegar em 0), 1 = entrando ou tocando. */
  target: 0 | 1;
}

/** `.ogg` onde o navegador toca (menor), senão `.m4a` (o Safari não toca `.ogg`). */
function trackUrl(track: MusicTrack): string {
  const probe = document.createElement("audio");
  const ogg = probe.canPlayType('audio/ogg; codecs="vorbis"') !== "";
  return `${BASE}/${track}.${ogg ? "ogg" : "m4a"}`;
}

class Music {
  private manager?: Phaser.Sound.BaseSoundManager;
  private readonly players = new Map<MusicTrack, Player>();
  private ticker?: ReturnType<typeof setInterval>;
  /** Esperando o primeiro clique/tecla (antes disso o navegador não deixa tocar). */
  private waitingGesture = false;

  /** Liga ao gerenciador de som do jogo (chamado no Boot). */
  attach(manager: Phaser.Sound.BaseSoundManager): void {
    this.manager = manager;
    onSettingsChange((_s, changed) => {
      if (changed.some((k) => k === "masterVolume" || k === "musicVolume" || k === "muted")) this.applyVolumes();
    });
  }

  /** Começa a baixar a faixa sem tocar (o menu adianta a da partida). */
  preload(track: MusicTrack): void {
    this.player(track);
  }

  /** Toca a faixa em loop; a que estava tocando some aos poucos. Pedir a que já toca não faz nada. */
  play(track: MusicTrack): void {
    for (const [t, p] of this.players) if (t !== track) p.target = 0;
    const p = this.player(track);
    if (p.target === 1 && !p.el.paused) return this.startTicker();
    // Voltando do silêncio: a faixa começa do início.
    if (p.level === 0) p.el.currentTime = 0;
    p.target = 1;
    this.applyVolumes();
    this.resume(p);
    this.startTicker();
  }

  /** Para tudo aos poucos (tela de fim, onde tocam a vitória ou a derrota). */
  stop(): void {
    for (const p of this.players.values()) p.target = 0;
    this.startTicker();
  }

  private player(track: MusicTrack): Player {
    let p = this.players.get(track);
    if (p) return p;
    const el = new Audio(trackUrl(track));
    el.loop = true;
    el.preload = "auto";
    p = { el, level: 0, target: 0 };
    const manager = this.manager;
    if (manager instanceof Phaser.Sound.WebAudioSoundManager) {
      try {
        const ctx = manager.context;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        ctx.createMediaElementSource(el).connect(gain);
        gain.connect(ctx.destination);
        p.gain = gain;
      } catch {
        // Sem o caminho pelo WebAudio: o volume vai direto no <audio>.
      }
    }
    this.players.set(track, p);
    return p;
  }

  private resume(p: Player): void {
    p.el.play().catch(() => this.waitForGesture());
  }

  /** Antes do primeiro clique/tecla o navegador recusa o `play()`: tenta de novo no primeiro gesto. */
  private waitForGesture(): void {
    if (this.waitingGesture) return;
    this.waitingGesture = true;
    const retry = () => {
      this.waitingGesture = false;
      document.removeEventListener("pointerdown", retry, true);
      document.removeEventListener("keydown", retry, true);
      for (const p of this.players.values()) if (p.target === 1 && p.el.paused) this.resume(p);
    };
    document.addEventListener("pointerdown", retry, true);
    document.addEventListener("keydown", retry, true);
  }

  private startTicker(): void {
    this.ticker ??= setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    const step = TICK_MS / FADE_MS;
    let moving = false;
    for (const p of this.players.values()) {
      if (p.level !== p.target) {
        p.level = p.target === 1 ? Math.min(1, p.level + step) : Math.max(0, p.level - step);
        moving ||= p.level !== p.target;
      }
      if (p.level === 0 && p.target === 0 && !p.el.paused) p.el.pause();
    }
    this.applyVolumes();
    if (!moving && this.ticker !== undefined) {
      clearInterval(this.ticker);
      this.ticker = undefined;
    }
  }

  private applyVolumes(): void {
    const s = getSettings();
    const user = s.muted ? 0 : s.masterVolume * s.musicVolume;
    for (const [track, p] of this.players) {
      const v = Math.max(0, Math.min(1, LEVEL[track] * user * p.level));
      if (p.gain) p.gain.gain.value = v;
      else p.el.volume = v;
    }
  }
}

/** Instância única da música do jogo. */
export const music = new Music();
