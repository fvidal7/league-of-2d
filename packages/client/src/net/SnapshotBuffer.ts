// Interpolação entre snapshots: guardamos as posições que chegaram do servidor com o horário de
// chegada e desenhamos a entidade um pouco "no passado", entre dois snapshots conhecidos.

interface Snapshot {
  t: number;
  x: number;
  y: number;
}

const MAX_SNAPSHOTS = 30;

/** Distância (px) entre snapshots a partir da qual consideramos teleporte (respawn etc.). */
export const TELEPORT_DISTANCE = 200;

export class SnapshotBuffer {
  private readonly snaps: Snapshot[] = [];

  push(t: number, x: number, y: number): void {
    const last = this.snaps[this.snaps.length - 1];
    if (last && t <= last.t) return; // fora de ordem ou duplicado
    this.snaps.push({ t, x, y });
    if (this.snaps.length > MAX_SNAPSHOTS) this.snaps.shift();
  }

  get size(): number {
    return this.snaps.length;
  }

  /**
   * Velocidade (px/s) nos últimos `windowMs`: do snapshot mais novo até o mais antigo dentro da
   * janela (no mínimo os dois últimos). Teleporte (respawn, retorno à base) conta como parado.
   */
  velocity(windowMs = 200): { x: number; y: number } {
    const snaps = this.snaps;
    if (snaps.length < 2) return { x: 0, y: 0 };
    const last = snaps[snaps.length - 1]!;
    let first = snaps[snaps.length - 2]!;
    for (let i = snaps.length - 2; i >= 0; i--) {
      const s = snaps[i]!;
      if (last.t - s.t > windowMs) break;
      first = s;
    }
    const dt = last.t - first.t;
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    if (dt <= 0 || Math.hypot(dx, dy) > TELEPORT_DISTANCE) return { x: 0, y: 0 };
    return { x: (dx / dt) * 1000, y: (dy / dt) * 1000 };
  }

  /** Posição no instante `renderTime`. Antes do primeiro ou depois do último, segura na ponta. */
  sample(renderTime: number): { x: number; y: number } | null {
    const snaps = this.snaps;
    if (snaps.length === 0) return null;
    const first = snaps[0]!;
    if (renderTime <= first.t) return { x: first.x, y: first.y };
    for (let i = snaps.length - 1; i > 0; i--) {
      const a = snaps[i - 1]!;
      const b = snaps[i]!;
      if (renderTime >= a.t && renderTime <= b.t) {
        if (Math.hypot(b.x - a.x, b.y - a.y) > TELEPORT_DISTANCE) return { x: b.x, y: b.y };
        const k = (renderTime - a.t) / (b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
    }
    const last = snaps[snaps.length - 1]!;
    return { x: last.x, y: last.y };
  }
}
