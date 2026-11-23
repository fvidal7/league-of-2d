import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, legacySettings, parseSettings } from "./settings";

describe("parseSettings", () => {
  it("nada salvo (ou lixo): o padrão", () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("oi")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("mantém o que é válido e troca o inválido pelo padrão", () => {
    const s = parseSettings({ masterVolume: 0.4, sfxVolume: "alto", controlScheme: "wasd", hudScale: 2, showPing: false });
    expect(s.masterVolume).toBe(0.4);
    expect(s.sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect(s.controlScheme).toBe("wasd");
    expect(s.hudScale).toBe(DEFAULT_SETTINGS.hudScale);
    expect(s.showPing).toBe(false);
  });

  it("volume fica entre 0 e 1", () => {
    expect(parseSettings({ masterVolume: 3 }).masterVolume).toBe(1);
    expect(parseSettings({ sfxVolume: -1 }).sfxVolume).toBe(0);
    expect(parseSettings({ sfxVolume: Number.NaN }).sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect(parseSettings({ musicVolume: 2 }).musicVolume).toBe(1);
  });

  it("só os tamanhos de HUD da lista", () => {
    expect(parseSettings({ hudScale: 0.9 }).hudScale).toBe(0.9);
    expect(parseSettings({ hudScale: 1.15 }).hudScale).toBe(1.15);
    expect(parseSettings({ hudScale: 1.5 }).hudScale).toBe(1);
  });

  it("o que falta vem da base", () => {
    const base = { ...DEFAULT_SETTINGS, screenShake: false };
    expect(parseSettings({ muted: true }, base)).toEqual({ ...base, muted: true });
  });
});

describe("legacySettings", () => {
  it("lê as chaves de antes do painel", () => {
    const old: Record<string, string> = {
      "moba:controles": "wasd",
      "moba:ataqueRapido": "1",
      "moba:cameraPresa": "1",
      "moba:mudo": "1",
    };
    const s = legacySettings((k) => old[k] ?? null);
    expect(s).toEqual({ ...DEFAULT_SETTINGS, controlScheme: "wasd", quickAttack: true, cameraLock: true, muted: true });
  });

  it("sem chaves antigas: o padrão", () => {
    expect(legacySettings(() => null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("getSettings / updateSettings", () => {
  let store: Map<string, string>;

  beforeEach(() => {
    vi.resetModules();
    store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("começa das chaves antigas e salva tudo numa chave só", async () => {
    store.set("moba:controles", "wasd");
    const { getSettings, updateSettings } = await import("./settings");
    expect(getSettings().controlScheme).toBe("wasd");
    updateSettings({ hudScale: 1.15 });
    expect(JSON.parse(store.get("moba:config")!)).toMatchObject({ controlScheme: "wasd", hudScale: 1.15 });
  });

  it("o salvo ganha das chaves antigas", async () => {
    store.set("moba:controles", "wasd");
    store.set("moba:config", JSON.stringify({ controlScheme: "mouse", masterVolume: 0.5 }));
    const { getSettings } = await import("./settings");
    expect(getSettings().controlScheme).toBe("mouse");
    expect(getSettings().masterVolume).toBe(0.5);
  });

  it("avisa quem escuta só o que mudou, e para de avisar depois de desligar", async () => {
    const { onSettingsChange, updateSettings } = await import("./settings");
    const calls: string[][] = [];
    const off = onSettingsChange((_, changed) => calls.push([...changed]));
    updateSettings({ screenShake: false, showPing: true });
    updateSettings({ screenShake: false });
    off();
    updateSettings({ muted: true });
    expect(calls).toEqual([["screenShake"]]);
  });

  it("valor inválido não entra (fica o de antes)", async () => {
    const { getSettings, updateSettings } = await import("./settings");
    updateSettings({ hudScale: 1.15, masterVolume: 0.3 });
    updateSettings({ hudScale: 2 as never, masterVolume: 7 });
    expect(getSettings().hudScale).toBe(1.15);
    expect(getSettings().masterVolume).toBe(1);
  });
});
