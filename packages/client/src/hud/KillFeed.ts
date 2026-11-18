import type Phaser from "phaser";
import { UI_FONT } from "../theme";

const MAX_LINES = 5;
const LINE_HEIGHT = 22;
const VISIBLE_MS = 6000;
const FADE_MS = 600;

const COLOR: Record<string, string> = { blue: "#6fa8ff", red: "#ff7070", neutral: "#e9c8ff" };
const NEUTRAL = "#dddddd";

interface Line {
  node: Phaser.GameObjects.Container;
  bornAt: number;
}

/** Feed de abates no canto superior direito: cada linha some depois de alguns segundos. */
export class KillFeed {
  private readonly lines: Line[] = [];
  private x = 0;
  private y = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  setPosition(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.layout();
  }

  /** Partes coloridas pelo time, alinhadas à direita. Ex.: [["Ana", "blue"], [" abateu ", ""], ["Beto", "red"]]. */
  push(parts: [text: string, team: string][]): void {
    const texts: Phaser.GameObjects.Text[] = [];
    let width = 0;
    for (const [content, team] of parts) {
      const t = this.scene.add
        .text(width, 0, content, { fontFamily: UI_FONT, fontSize: "14px", color: COLOR[team] ?? NEUTRAL })
        .setStroke("#000000", 3);
      width += t.width;
      texts.push(t);
    }
    for (const t of texts) t.x -= width;
    const node = this.scene.add.container(0, 0, texts);
    this.lines.unshift({ node, bornAt: this.scene.time.now });
    while (this.lines.length > MAX_LINES) this.lines.pop()?.node.destroy();
    this.layout();
  }

  update(now: number): void {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const line = this.lines[i]!;
      const age = now - line.bornAt;
      if (age > VISIBLE_MS) {
        line.node.destroy();
        this.lines.splice(i, 1);
      } else if (age > VISIBLE_MS - FADE_MS) {
        line.node.setAlpha((VISIBLE_MS - age) / FADE_MS);
      }
    }
  }

  private layout(): void {
    this.lines.forEach((line, i) => line.node.setPosition(this.x, this.y + i * LINE_HEIGHT));
  }
}
