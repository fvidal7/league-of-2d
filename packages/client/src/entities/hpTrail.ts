// Contas das barras de vida (sem Phaser, para testar): o rastro do dano e as marcas de HP.

/** Quanto o rastro do dano leva para encolher até o HP de agora (ms). */
export const TRAIL_MS = 400;
/** Marcas na barra dos heróis: uma a cada `HP_TICK` de HP, mais grossas a cada `HP_TICK_MAJOR`. */
export const HP_TICK = 100;
export const HP_TICK_MAJOR = 500;
/** Marcas finas mais juntas que isso (px no mundo) viram ruído: ficam só as grossas. */
export const MIN_TICK_GAP = 3;

/**
 * Rastro do dano: quando a barra cai, o pedaço perdido fica claro e encolhe em `TRAIL_MS` até a
 * parte cheia. Um golpe no meio do encolhimento recomeça do ponto em que o rastro estava; cura
 * acima do rastro o apaga.
 */
export class TrailState {
  private from = 0;
  private to = 0;
  private startAt = 0;
  private last = -1;

  /** Nova fração cheia da barra (0 a 1) no instante `now` (ms). */
  set(ratio: number, now: number): void {
    if (this.last >= 0 && ratio < this.last) {
      this.from = Math.max(this.value(now), this.last);
      this.to = ratio;
      this.startAt = now;
    } else if (ratio >= this.value(now)) {
      this.from = this.to = ratio;
    } else {
      this.to = ratio;
    }
    this.last = ratio;
  }

  /** Onde o rastro termina agora (sempre >= a parte cheia). */
  value(now: number): number {
    const t = Math.min(1, Math.max(0, (now - this.startAt) / TRAIL_MS));
    return this.to + (this.from - this.to) * (1 - t);
  }

  /** Ainda encolhendo? */
  active(now: number): boolean {
    return this.value(now) - this.to > 0.0005;
  }
}

/** Posições (px a partir do começo da barra) das marcas de HP; `major` a cada HP_TICK_MAJOR. */
export function hpTicks(maxHp: number, width: number): { x: number; major: boolean }[] {
  if (maxHp <= HP_TICK) return [];
  const gap = (width * HP_TICK) / maxHp;
  const thin = gap >= MIN_TICK_GAP;
  const ticks: { x: number; major: boolean }[] = [];
  for (let hp = HP_TICK; hp < maxHp; hp += HP_TICK) {
    const major = hp % HP_TICK_MAJOR === 0;
    if (major || thin) ticks.push({ x: (width * hp) / maxHp, major });
  }
  return ticks;
}
