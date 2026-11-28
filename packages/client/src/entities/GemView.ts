import Phaser from "phaser";
import { GEMS, type Vec2 } from "@moba/shared";
import type { MatchState } from "@moba/shared/schema";

/** Textura da gema (desenhada aqui, em pixel art de 8×7; o pacote não tem uma). */
export const GEM_TEXTURE = "gema";
const GEM_PIXELS = ["..OOOO..", ".OWLLMO.", "OWLLLMMO", "OLLLMMDO", ".OLMMDO.", "..OMDO..", "...OO..."];
const GEM_COLORS: Record<string, number> = { O: 0x2a0f3d, W: 0xffffff, L: 0xf08cff, M: 0xc33cd6, D: 0x7a1f9a };
/** Cor da gema para o minimapa e os contornos. */
export const GEM_COLOR = 0xe060f0;

/** Cria a textura da gema uma vez por jogo. */
export function ensureGemTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(GEM_TEXTURE)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  GEM_PIXELS.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const color = GEM_COLORS[c];
      if (color !== undefined) g.fillStyle(color).fillRect(x, y, 1, 1);
    }),
  );
  g.generateTexture(GEM_TEXTURE, GEM_PIXELS[0]!.length, GEM_PIXELS.length);
  g.destroy();
}

interface GemSprite {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  seed: number;
}

/**
 * Modo gemas no chão: a mina do centro (buraco com cristais e um anel que enche até a próxima gema)
 * e as gemas soltas, balançando. Gema nova aparece crescendo; a que sumiu (alguém pegou) sobe e apaga.
 */
export class GemField {
  private readonly scene: Phaser.Scene;
  private readonly mine: Vec2;
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly gems = new Map<string, GemSprite>();
  private lastRing = -1;

  constructor(scene: Phaser.Scene, mine: Vec2) {
    this.scene = scene;
    this.mine = mine;
    ensureGemTexture(scene);
    const hole = scene.add.graphics({ x: mine.x, y: mine.y }).setDepth(6);
    hole.fillStyle(0x3b2f2a, 1).fillEllipse(0, 0, 66, 40);
    hole.fillStyle(0x15100e, 1).fillEllipse(0, 2, 50, 28);
    hole.lineStyle(3, 0x6b5a4e, 1).strokeEllipse(0, 0, 66, 40);
    // Cristais na borda da mina.
    for (const [dx, dy, s] of [
      [-26, -10, 2],
      [24, -12, 1.5],
      [-18, 12, 1.5],
      [28, 8, 2],
    ] as const) {
      scene.add.image(mine.x + dx, mine.y + dy, GEM_TEXTURE).setScale(s).setDepth(6.1).setAlpha(0.9);
    }
    this.ring = scene.add.graphics({ x: mine.x, y: mine.y }).setDepth(6.2);
  }

  sync(state: MatchState, now: number): void {
    // Anel em volta da mina: enche até a próxima gema.
    const left = Math.max(0, state.gemNextAt - state.time);
    const fill = state.phase === "playing" ? 1 - Math.min(1, left / (GEMS.spawnSeconds * 1000)) : 0;
    const step = Math.round(fill * 60);
    if (step !== this.lastRing) {
      this.lastRing = step;
      this.ring.clear();
      this.ring.lineStyle(4, 0x000000, 0.35).strokeEllipse(0, 0, 80, 52);
      if (step > 0) {
        this.ring.lineStyle(3, GEM_COLOR, 0.9).beginPath();
        // Elipse aberta: arco no espaço do círculo, achatado na altura.
        const points: Phaser.Math.Vector2[] = [];
        for (let i = 0; i <= step; i++) {
          const a = -Math.PI / 2 + (i / 60) * Math.PI * 2;
          points.push(new Phaser.Math.Vector2(Math.cos(a) * 40, Math.sin(a) * 26));
        }
        this.ring.strokePoints(points);
      }
    }

    state.gems?.forEach((gem, id) => {
      let s = this.gems.get(id);
      if (!s) {
        const shadow = this.scene.add.ellipse(gem.x, gem.y + 8, 14, 5, 0x000000, 0.35).setDepth(6.3);
        const img = this.scene.add.image(gem.x, gem.y, GEM_TEXTURE).setScale(0).setDepth(10 + gem.y / 10000);
        this.scene.tweens.add({ targets: img, scale: 2, duration: 220, ease: "Back.Out" });
        s = { img, shadow, seed: (gem.x * 7 + gem.y * 13) % 1000 };
        this.gems.set(id, s);
      }
      s.img.setPosition(gem.x, gem.y - 4 + Math.sin(now / 280 + s.seed) * 2);
    });
    for (const [id, s] of this.gems) {
      if (state.gems?.has(id)) continue;
      this.gems.delete(id);
      s.shadow.destroy();
      this.scene.tweens.add({ targets: s.img, y: s.img.y - 18, alpha: 0, duration: 200, onComplete: () => s.img.destroy() });
    }
  }

  destroy(): void {
    this.ring.destroy();
    for (const s of this.gems.values()) {
      s.img.destroy();
      s.shadow.destroy();
    }
    this.gems.clear();
  }

  /** Centro da mina (para o minimapa). */
  get mineAt(): Vec2 {
    return this.mine;
  }
}
