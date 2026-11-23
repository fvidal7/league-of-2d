// Configurações do jogador, guardadas no navegador (`localStorage`, uma chave só). O painel fica em
// `ui/SettingsPanel.ts` e abre no menu inicial e no menu da partida (Esc). Quem usa uma opção lê com
// `getSettings()` na hora ou escuta `onSettingsChange` para aplicar a mudança com a partida rolando.

export type ControlScheme = "mouse" | "wasd";

/** Tamanho do HUD da partida (zoom da cena do HUD). */
export const HUD_SCALES = [0.9, 1, 1.15] as const;
export type HudScale = (typeof HUD_SCALES)[number];

export interface Settings {
  /** Volume geral (0 a 1), multiplicado pelo de cada som. */
  masterVolume: number;
  /** Volume dos efeitos sonoros (0 a 1). */
  sfxVolume: number;
  /** Volume da música (0 a 1). */
  musicVolume: number;
  /** Mudo rápido (tecla M, botão "Som" do toque): efeitos e música. */
  muted: boolean;
  /** Esquema de controle no PC; no toque vale só para um teclado físico ligado junto. */
  controlScheme: ControlScheme;
  /** Só no esquema de mouse: apertar A já dá o ataque-movimento até o cursor, sem clicar. */
  quickAttack: boolean;
  /** Só no esquema de mouse: a câmera acompanha o herói (Y liga/desliga na partida). */
  cameraLock: boolean;
  /** Tremor de tela nas habilidades de impacto (Golpe sísmico, Meteoro...). */
  screenShake: boolean;
  hudScale: HudScale;
  /** Ping (ms) na barra do placar. */
  showPing: boolean;
  /** Dicas da primeira partida (por enquanto o "F1: controles" do canto). */
  firstMatchTips: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  masterVolume: 1,
  sfxVolume: 1,
  musicVolume: 1,
  muted: false,
  controlScheme: "mouse",
  quickAttack: false,
  cameraLock: false,
  screenShake: true,
  hudScale: 1,
  showPing: true,
  firstMatchTips: true,
};

const STORAGE_KEY = "moba:config";

/** Chaves de antes do painel (uma por opção); lidas uma vez, quando ainda não há `moba:config`. */
const LEGACY_KEYS = {
  controlScheme: "moba:controles",
  quickAttack: "moba:ataqueRapido",
  cameraLock: "moba:cameraPresa",
  muted: "moba:mudo",
} as const;

export function isControlScheme(v: unknown): v is ControlScheme {
  return v === "mouse" || v === "wasd";
}

export function isHudScale(v: unknown): v is HudScale {
  return (HUD_SCALES as readonly unknown[]).includes(v);
}

function volume(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

/**
 * Configurações a partir do que estava salvo (qualquer coisa: JSON velho, editado à mão, de outra
 * versão). O que faltar ou vier inválido fica com o valor de `base` (o padrão, ou as chaves antigas).
 */
export function parseSettings(raw: unknown, base: Readonly<Settings> = DEFAULT_SETTINGS): Settings {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    masterVolume: volume(o.masterVolume, base.masterVolume),
    sfxVolume: volume(o.sfxVolume, base.sfxVolume),
    musicVolume: volume(o.musicVolume, base.musicVolume),
    muted: bool(o.muted, base.muted),
    controlScheme: isControlScheme(o.controlScheme) ? o.controlScheme : base.controlScheme,
    quickAttack: bool(o.quickAttack, base.quickAttack),
    cameraLock: bool(o.cameraLock, base.cameraLock),
    screenShake: bool(o.screenShake, base.screenShake),
    hudScale: isHudScale(o.hudScale) ? o.hudScale : base.hudScale,
    showPing: bool(o.showPing, base.showPing),
    firstMatchTips: bool(o.firstMatchTips, base.firstMatchTips),
  };
}

/** Valores das chaves antigas (`get` = `localStorage.getItem`), por cima do padrão. */
export function legacySettings(get: (key: string) => string | null): Settings {
  const scheme = get(LEGACY_KEYS.controlScheme);
  return {
    ...DEFAULT_SETTINGS,
    controlScheme: isControlScheme(scheme) ? scheme : DEFAULT_SETTINGS.controlScheme,
    quickAttack: get(LEGACY_KEYS.quickAttack) === "1",
    cameraLock: get(LEGACY_KEYS.cameraLock) === "1",
    muted: get(LEGACY_KEYS.muted) === "1",
  };
}

function load(): Settings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) return parseSettings(JSON.parse(saved));
    return legacySettings((key) => localStorage.getItem(key));
  } catch {
    // sem storage ou JSON quebrado: padrão
    return { ...DEFAULT_SETTINGS };
  }
}

let current: Settings | undefined;
type Listener = (settings: Readonly<Settings>, changed: readonly (keyof Settings)[]) => void;
const listeners = new Set<Listener>();

export function getSettings(): Readonly<Settings> {
  current ??= load();
  return current;
}

/** Muda, salva e avisa quem escuta (só se algo mudou de fato). */
export function updateSettings(patch: Partial<Settings>): Readonly<Settings> {
  const before = getSettings();
  const next = parseSettings({ ...before, ...patch }, before);
  const changed = (Object.keys(next) as (keyof Settings)[]).filter((k) => next[k] !== before[k]);
  if (changed.length === 0) return before;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // sem storage: vale só até recarregar a página
  }
  listeners.forEach((fn) => fn(next, changed));
  return next;
}

/** Escuta as mudanças; devolve a função que para de escutar (chamar ao fechar a cena). */
export function onSettingsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
