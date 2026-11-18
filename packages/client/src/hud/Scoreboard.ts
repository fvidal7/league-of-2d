import type Phaser from "phaser";
import { HEROES, type HeroType } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";
import { UI_FONT } from "../theme";

const TEAM_TITLE: Record<string, string> = { blue: "Time azul", red: "Time vermelho" };
const TEAM_COLOR: Record<string, string> = { blue: "#6fa8ff", red: "#ff7070" };

/** Placar com todos os jogadores (Tab durante a partida e na tela de fim). */
export class Scoreboard {
  readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly blue: Phaser.GameObjects.Text;
  private readonly red: Phaser.GameObjects.Text;
  private lastKey = "";

  constructor(scene: Phaser.Scene) {
    const style = { fontFamily: UI_FONT, fontSize: "14px", color: "#ffffff", lineSpacing: 6 };
    this.bg = scene.add.graphics();
    this.blue = scene.add.text(0, 0, "", style).setStroke("#000000", 3);
    this.red = scene.add.text(0, 0, "", style).setStroke("#000000", 3);
    this.container = scene.add.container(0, 0, [this.bg, this.blue, this.red]).setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
  }

  /** Desenha centralizado em (cx, cy). */
  update(state: MatchState, myId: string, cx: number, cy: number): void {
    const header = `${"Jogador".padEnd(18)}${"Herói".padEnd(11)}${"Nv".padStart(3)}${"K/D".padStart(7)}${"Ouro".padStart(7)}`;
    const rows: Record<string, string[]> = { blue: [], red: [] };
    state.players.forEach((h) => {
      const name = (h.id === myId ? `> ${h.name}` : h.name).slice(0, 17).padEnd(18);
      const hero = (HEROES[h.heroType as HeroType]?.displayName ?? h.heroType).padEnd(11);
      const kd = `${h.kills}/${h.deaths}`.padStart(7);
      rows[h.team]?.push(`${name}${hero}${String(h.level).padStart(3)}${kd}${String(h.gold).padStart(7)}`);
    });
    const key = `${cx}|${cy}|${rows.blue!.join()}|${rows.red!.join()}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.blue.setText([TEAM_TITLE.blue!, header, ...rows.blue!]).setColor(TEAM_COLOR.blue!);
    this.red.setText([TEAM_TITLE.red!, header, ...rows.red!]).setColor(TEAM_COLOR.red!);
    const width = Math.max(this.blue.width, this.red.width) + 32;
    const height = this.blue.height + this.red.height + 48;
    const left = cx - width / 2;
    const top = cy - height / 2;
    this.blue.setPosition(left + 16, top + 16);
    this.red.setPosition(left + 16, top + 32 + this.blue.height);
    this.bg.clear();
    this.bg.fillStyle(0x0b1020, 0.92).fillRoundedRect(left, top, width, height, 8);
    this.bg.lineStyle(2, 0x3a4a6a).strokeRoundedRect(left, top, width, height, 8);
  }
}
