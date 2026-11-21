import Phaser from "phaser";
import type { RuneKind } from "@moba/shared";
import type { Hero } from "@moba/shared/schema";
import { runeTexture } from "../gfx/assets";
import { RUNE_COLOR, UI_FONT } from "../theme";
import { WOOD } from "./uiKit";

/** Runa do time valendo agora no herói (a que acaba por último) e quanto falta, em ms. */
export function activeRuneBuff(me: Hero, time: number): { kind: RuneKind; left: number } | undefined {
  const all: [RuneKind, number][] = [
    ["velocidade", me.speedUntil],
    ["cura", me.runeRegenUntil],
    ["escudo", me.runeGuardUntil],
  ];
  const [kind, until] = all.sort((a, b) => b[1] - a[1])[0]!;
  return until > time ? { kind, left: until - time } : undefined;
}

/** Selo no canto do retrato com o ícone da runa do time e os segundos que faltam. */
export class RuneBadge {
  readonly container: Phaser.GameObjects.Container;
  private readonly frame: Phaser.GameObjects.Rectangle;
  private readonly icon: Phaser.GameObjects.Image;
  private readonly timer: Phaser.GameObjects.Text;

  /** `size` = lado do selo (o ícone de 16 px é ampliado para caber). */
  constructor(scene: Phaser.Scene, size: number) {
    this.frame = scene.add.rectangle(0, 0, size, size, WOOD.ink, 0.85).setOrigin(0);
    this.icon = scene.add.image(size / 2, size / 2, runeTexture("velocidade")).setScale((size - 4) / 16);
    this.timer = scene.add
      .text(size / 2, size + 1, "", { fontFamily: UI_FONT, fontSize: `${Math.max(10, Math.round(size / 2))}px`, color: WOOD.text })
      .setStroke("#131b1b", 3)
      .setOrigin(0.5, 0);
    this.container = scene.add.container(0, 0, [this.frame, this.icon, this.timer]).setVisible(false);
  }

  update(me: Hero, time: number): void {
    // Morto também mostra: o efeito continua valendo quando ele renascer.
    const buff = activeRuneBuff(me, time);
    this.container.setVisible(!!buff);
    if (!buff) return;
    this.icon.setTexture(runeTexture(buff.kind));
    this.frame.setStrokeStyle(2, RUNE_COLOR[buff.kind], 1);
    const seconds = String(Math.ceil(buff.left / 1000));
    if (this.timer.text !== seconds) this.timer.setText(seconds);
  }
}
