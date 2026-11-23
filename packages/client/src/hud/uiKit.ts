// Peças do tema de madeira para o HUD no Phaser (as mesmas das telas em HTML, ampliadas sem suavizar).
import Phaser from "phaser";
import { UI } from "../gfx/assets";
import { UI_FONT } from "../theme";

/** Moldura de madeira com miolo escuro, de `width` × `height` px na tela (peça ampliada 3×). */
export function woodPanel(scene: Phaser.Scene, width: number, height: number, scale = 3): Phaser.GameObjects.NineSlice {
  return scene.add
    .nineslice(0, 0, UI.panel, undefined, Math.round(width / scale), Math.round(height / scale), 5, 5, 5, 5)
    .setOrigin(0)
    .setScale(scale);
}

/** Muda o tamanho de uma moldura feita com `woodPanel`. */
export function resizePanel(panel: Phaser.GameObjects.NineSlice, width: number, height: number): void {
  panel.setSize(Math.round(width / panel.scaleX), Math.round(height / panel.scaleY));
}

/** Célula de inventário de `size` px (peça ampliada 2×), com a origem no canto de cima à esquerda. */
export function cellSlot(scene: Phaser.Scene, size: number, scale = 2): Phaser.GameObjects.NineSlice {
  return scene.add
    .nineslice(0, 0, UI.cell, undefined, Math.round(size / scale), Math.round(size / scale), 3, 3, 3, 3)
    .setOrigin(0)
    .setScale(scale);
}

/** Botão de madeira de `width` × `height` px (peça ampliada 3×). */
export function woodButton(scene: Phaser.Scene, width: number, height: number, scale = 3): Phaser.GameObjects.NineSlice {
  return scene.add
    .nineslice(0, 0, UI.button, undefined, Math.round(width / scale), Math.round(height / scale), 2, 2, 2, 2)
    .setOrigin(0)
    .setScale(scale);
}

/** Cores do tema (iguais às do CSS). */
export const WOOD = {
  ink: 0x131b1b,
  dark: 0x1f1a13,
  line: 0x46402e,
  orange: "#ffad55",
  text: "#f7ecd9",
  muted: "#b9a88a",
  gold: "#ffd84a",
} as const;

/** Botão de madeira com texto, do tamanho do texto. A origem fica no centro do botão. */
export class TextButton {
  readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.NineSlice;
  private readonly label: Phaser.GameObjects.Text;
  private readonly padX: number;
  private readonly padY: number;

  constructor(scene: Phaser.Scene, text: string, fontSize: number, onClick: () => void) {
    this.padX = Math.round(fontSize * 0.9);
    this.padY = Math.round(fontSize * 0.45);
    this.bg = woodButton(scene, 30, 24, fontSize >= 18 ? 3 : 2);
    this.label = scene.add
      .text(0, 0, text, { fontFamily: UI_FONT, fontSize: `${fontSize}px`, color: "#ffffff" })
      .setOrigin(0.5)
      .setStroke("#131b1b", 4);
    this.container = scene.add.container(0, 0, [this.bg, this.label]);
    this.bg
      .setInteractive({ useHandCursor: true })
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => this.bg.setTexture(UI.buttonHover))
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.bg.setTexture(UI.button))
      .on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onClick);
    this.fit();
  }

  setText(text: string): this {
    if (this.label.text !== text) {
      this.label.setText(text);
      this.fit();
    }
    return this;
  }

  setPosition(x: number, y: number): this {
    this.container.setPosition(x, y);
    return this;
  }

  setVisible(visible: boolean): this {
    this.container.setVisible(visible);
    return this;
  }

  get visible(): boolean {
    return this.container.visible;
  }

  private fit(): void {
    const w = Math.ceil(this.label.width + this.padX * 2);
    const h = Math.ceil(this.label.height + this.padY * 2);
    resizePanel(this.bg, w, h);
    this.bg.setPosition(-w / 2, -h / 2);
    // A área de clique não acompanha o tamanho da peça sozinha.
    (this.bg.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setSize(this.bg.width, this.bg.height);
  }
}

/**
 * Versão redonda de um ícone quadrado (para os botões de habilidade do toque): o ícone ampliado sem
 * suavizar para `size` px e recortado num círculo. Criada uma vez por ícone e guardada nas texturas.
 */
export function roundIconTexture(scene: Phaser.Scene, key: string, size: number): string {
  const roundKey = `${key}-round-${size}`;
  if (scene.textures.exists(roundKey)) return roundKey;
  const source = scene.textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const canvas = scene.textures.createCanvas(roundKey, size, size);
  if (!canvas) return key;
  const ctx = canvas.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(source, 0, 0, source.width, source.height, 0, 0, size, size);
  canvas.refresh();
  return roundKey;
}

/**
 * Posição do ponteiro no espaço do HUD. A câmera do HUD tem zoom (tamanho do HUD, nas
 * Configurações) a partir do canto de cima à esquerda, então a tela é o HUD vezes o zoom.
 */
export function hudPoint(scene: Phaser.Scene, p: { x: number; y: number }): { x: number; y: number } {
  const zoom = scene.cameras.main.zoom;
  return { x: p.x / zoom, y: p.y / zoom };
}
