import Phaser from "phaser";
import { ZONE, zoneScore, type Vec2 } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { TEAM_COLOR, teamColor } from "../theme";

/**
 * Zona de dominação (modo zona) no chão: círculo com contorno claro e, por cima, a cor de quem domina
 * agora (pulsando; com os dois times dentro, alterna azul e vermelho). Em volta, dois arcos finos
 * com os pontos de cada time (azul à esquerda, vermelho à direita, enchendo de baixo para cima).
 */
export class ZoneView {
  private readonly g: Phaser.GameObjects.Graphics;
  private lastKey = "";

  constructor(scene: Phaser.Scene, center: Vec2) {
    // Por baixo das unidades, como o círculo da runa.
    this.g = scene.add.graphics({ x: center.x, y: center.y }).setDepth(6);
  }

  sync(state: MatchState, now: number): void {
    const time = state.time;
    const control = state.zoneTeam;
    const blue = zoneScore(state, "blue", time) / ZONE.pointsToWin;
    const red = zoneScore(state, "red", time) / ZONE.pointsToWin;
    // Pulso de 1 s (dominando) ou troca de cor a cada 0,4 s (disputada).
    const phase = control === "contested" ? Math.floor(now / 400) % 2 : Math.round(((Math.sin(now / 160) + 1) / 2) * 6);
    const key = `${control}|${phase}|${Math.round(blue * 200)}|${Math.round(red * 200)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const r = ZONE.radius;
    const g = this.g;
    g.clear();
    g.fillStyle(0x000000, 0.12).fillCircle(0, 0, r);
    if (control === "blue" || control === "red") {
      g.fillStyle(teamColor(control), 0.12 + (phase / 6) * 0.1).fillCircle(0, 0, r);
    } else if (control === "contested") {
      g.fillStyle(phase ? TEAM_COLOR.red : TEAM_COLOR.blue, 0.14).fillCircle(0, 0, r);
    }
    g.lineStyle(3, 0xfff4d0, 0.75).strokeCircle(0, 0, r);
    // Pontos: meia-volta para cada time, saindo de baixo.
    const bottom = Math.PI / 2;
    const arc = (color: number, fraction: number, dir: 1 | -1) => {
      if (fraction <= 0) return;
      g.lineStyle(6, color, 0.95);
      g.beginPath();
      g.arc(0, 0, r + 6, bottom, bottom + dir * fraction * Math.PI, dir < 0);
      g.strokePath();
    };
    arc(TEAM_COLOR.blue, blue, 1);
    arc(TEAM_COLOR.red, red, -1);
  }

  destroy(): void {
    this.g.destroy();
  }
}
