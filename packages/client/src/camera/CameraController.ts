import Phaser from "phaser";

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;
const ZOOM_STEP = 1.15;
/** Quanto o dedo pode andar (px de tela) e ainda contar como toque, não como arraste. */
const TAP_SLOP = 12;

type Gesture = "none" | "tap" | "drag" | "pinch";

interface Pinch {
  dist: number;
  zoom: number;
  midX: number;
  midY: number;
}

/**
 * Controle de câmera e gestos.
 * - Mouse: arrastar com o botão esquerdo (se `leftButtonPans`) ou do meio, scroll para zoom (mantendo
 *   fixo o ponto sob o cursor).
 * - Toque: um dedo arrasta a câmera, dois dedos fazem pinça (zoom), e um toque curto sem arrastar
 *   vira `onTap` (a cena decide se é andar ou atacar).
 * A câmera pode seguir o herói (`follow`); arrastar com o mouse solta ela só enquanto o botão estiver
 * apertado (ao soltar, volta para o alvo). No toque, o mesmo vale no modo `"peek"`; no `"pan"`, o arraste
 * desliga o seguir.
 * A câmera não sai do mapa; quando o mapa é menor que a tela num eixo, ele fica centralizado nesse eixo.
 */
export class CameraController {
  /** Toque curto no mapa (um dedo, sem arrastar). */
  onTap?: (p: Phaser.Input.Pointer) => void;
  /** Mouse: esse clique não arrasta a câmera (ex.: Alt/G + clique é um sinal). */
  blockPan?: (p: Phaser.Input.Pointer) => boolean;
  /** Arrastar com o botão esquerdo move a câmera (no controle WASD o esquerdo ataca e só o do meio arrasta). */
  leftButtonPans = true;
  /**
   * O que um dedo arrastando no mapa faz: `"pan"` move a câmera e a solta do herói; `"peek"` (esquema
   * de celular) move só enquanto o dedo estiver na tela e, ao soltar, a câmera volta para o alvo.
   */
  touchDrag: "pan" | "peek" = "pan";
  /** Quanto a câmera anda por px de dedo arrastado no mapa (um dedo; a pinça segue os dedos). */
  touchPanSpeed = 1;

  private dragging = false;
  private readonly cam: Phaser.Cameras.Scene2D.Camera;
  /** Dedos que encostaram no mapa (os que caíram num botão do HUD não chegam aqui). */
  private readonly touches = new Map<number, Phaser.Input.Pointer>();
  private gesture: Gesture = "none";
  private pinch?: Pinch;
  private target?: () => { x: number; y: number } | undefined;
  /** Numa espiada (arraste do mouse, do minimapa ou do toque em `"peek"`): o alvo que a câmera seguia, para voltar a ele ao soltar. */
  private peekReturn?: () => { x: number; y: number } | undefined;

  constructor(
    scene: Phaser.Scene,
    private readonly worldWidth: number,
    private readonly worldHeight: number,
  ) {
    this.cam = scene.cameras.main;

    scene.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return this.touchDown(p);
      if (this.blockPan?.(p)) return;
      if ((p.leftButtonDown() && this.leftButtonPans) || p.middleButtonDown()) this.dragging = true;
    });
    const up = (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return this.touchUp(p);
      if (p.leftButtonDown() || p.middleButtonDown()) return;
      this.dragging = false;
      this.endPeek();
    };
    scene.input.on(Phaser.Input.Events.POINTER_UP, up);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, up);
    scene.input.on(Phaser.Input.Events.GAME_OUT, () => {
      this.dragging = false;
      this.endPeek();
    });
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return this.touchMove(p);
      if (!this.dragging) return;
      if (this.target) {
        // Câmera presa no herói: só um arraste de verdade (não um clique tremido) solta ela, e só até
        // soltar o botão.
        if (Math.hypot(p.x - p.downX, p.y - p.downY) < TAP_SLOP) return;
        this.beginPeek();
      }
      this.pan(p.x - p.prevPosition.x, p.y - p.prevPosition.y);
    });
    scene.input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
        if (dy === 0) return;
        // Um "clique" de roda (~100) vale um passo; touchpad manda deltas menores e o zoom fica suave.
        const steps = Phaser.Math.Clamp(-dy / 100, -3, 3);
        this.zoomAt(this.cam.zoom * Math.pow(ZOOM_STEP, steps), p.x, p.y);
      },
    );

    // Segue o alvo e aplica os limites depois de toda a lógica do quadro, antes de desenhar.
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, () => {
      this.releaseLostPointers(scene.input.mousePointer);
      const pos = this.target?.();
      if (pos) this.cam.centerOn(pos.x, pos.y);
      this.clamp();
    });
  }

  get zoom(): number {
    return this.cam.zoom;
  }

  /** Pedaço do mundo que aparece na tela agora. */
  get view(): Phaser.Geom.Rectangle {
    return this.cam.worldView;
  }

  /** A câmera está presa no alvo (herói)? */
  get following(): boolean {
    return !!this.target;
  }

  /** Prende a câmera num alvo; `undefined` solta. */
  follow(target: (() => { x: number; y: number } | undefined) | undefined): void {
    this.target = target;
    this.peekReturn = undefined;
  }

  /** Solta a câmera do alvo até `endPeek` (arrastar o mapa ou o minimapa). */
  beginPeek(): void {
    if (!this.target) return;
    this.peekReturn = this.target;
    this.target = undefined;
  }

  /** Fim da espiada: a câmera volta para quem ela seguia (se seguia alguém). */
  endPeek(): void {
    if (!this.peekReturn) return;
    this.target = this.peekReturn;
    this.peekReturn = undefined;
  }

  /** Muda o zoom em volta do centro da tela (o mesmo limite da roda e da pinça). */
  setZoom(zoom: number): void {
    this.zoomAt(zoom, this.cam.x + this.cam.width / 2, this.cam.y + this.cam.height / 2);
  }

  centerOn(x: number, y: number): void {
    this.cam.centerOn(x, y);
    this.clamp();
  }

  /** Muda o zoom mantendo o ponto do mundo que está sob (screenX, screenY) no mesmo lugar da tela. */
  zoomAt(target: number, screenX: number, screenY: number): void {
    const cam = this.cam;
    const zoom = Phaser.Math.Clamp(target, MIN_ZOOM, MAX_ZOOM);
    if (zoom === cam.zoom) return;
    // O zoom do Phaser é aplicado em volta do centro da câmera:
    // mundo = scroll + metade + (tela - metade) / zoom
    const halfW = cam.width / 2;
    const halfH = cam.height / 2;
    const worldX = cam.scrollX + halfW + (screenX - cam.x - halfW) / cam.zoom;
    const worldY = cam.scrollY + halfH + (screenY - cam.y - halfH) / cam.zoom;
    cam.setZoom(zoom);
    cam.scrollX = worldX - halfW - (screenX - cam.x - halfW) / zoom;
    cam.scrollY = worldY - halfH - (screenY - cam.y - halfH) / zoom;
    this.clamp();
  }

  /**
   * Soltar o dedo ou o botão em cima de algo do HUD (botão, joystick, minimapa) não chega a esta cena:
   * o Phaser entrega o evento só à cena de cima. Sem isso a espiada ficava aberta (a câmera não voltava
   * ao herói) até o próximo arraste. Aqui, a cada quadro, quem já não está apertado encerra o arraste.
   */
  private releaseLostPointers(mouse: Phaser.Input.Pointer | null | undefined): void {
    if (this.dragging && !(mouse?.leftButtonDown() || mouse?.middleButtonDown())) {
      this.dragging = false;
      this.endPeek();
    }
    if (this.touches.size === 0) return;
    for (const [id, t] of this.touches) if (!t.isDown) this.touches.delete(id);
    if (this.touches.size > 0) return;
    // Os dedos saíram fora do mapa: fim do gesto, sem virar toque no chão.
    this.gesture = "none";
    this.pinch = undefined;
    this.endPeek();
  }

  private touchDown(p: Phaser.Input.Pointer): void {
    this.touches.set(p.id, p);
    // Primeiro dedo pode virar toque ou arraste; um segundo dedo vira pinça.
    this.gesture = this.touches.size === 1 ? "tap" : "pinch";
    this.pinch = undefined;
  }

  private touchUp(p: Phaser.Input.Pointer): void {
    if (!this.touches.delete(p.id)) return;
    this.pinch = undefined;
    if (this.touches.size > 0) return;
    if (this.gesture === "tap") this.onTap?.(p);
    this.gesture = "none";
    this.endPeek();
  }

  private touchMove(p: Phaser.Input.Pointer): void {
    if (!this.touches.has(p.id)) return;
    for (const [id, t] of this.touches) if (!t.isDown) this.touches.delete(id);

    if (this.touches.size >= 2) {
      const [a, b] = [...this.touches.values()] as [Phaser.Input.Pointer, Phaser.Input.Pointer];
      this.pinchMove(a, b);
      return;
    }

    if (this.gesture === "tap") {
      if (Math.hypot(p.x - p.downX, p.y - p.downY) < TAP_SLOP) return;
      // Virou arraste: a câmera passa a ser do jogador (no "peek", até ele tirar o dedo).
      this.gesture = "drag";
      if (this.touchDrag === "peek") this.beginPeek();
      else this.follow(undefined);
    }
    // Depois de uma pinça, o dedo que ficou continua arrastando.
    if (this.target) return;
    const k = this.touchPanSpeed;
    this.pan((p.x - p.prevPosition.x) * k, (p.y - p.prevPosition.y) * k);
  }

  private pinchMove(a: Phaser.Input.Pointer, b: Phaser.Input.Pointer): void {
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    if (!this.pinch) {
      this.pinch = { dist, zoom: this.cam.zoom, midX, midY };
      return;
    }
    this.zoomAt((this.pinch.zoom * dist) / this.pinch.dist, midX, midY);
    // Arrastar os dois dedos juntos também move a câmera (se ela não estiver presa no herói).
    if (!this.target) this.pan(midX - this.pinch.midX, midY - this.pinch.midY);
    this.pinch.midX = midX;
    this.pinch.midY = midY;
  }

  /** Move a câmera junto com o dedo/cursor (dx, dy em px de tela). */
  private pan(dx: number, dy: number): void {
    this.cam.scrollX -= dx / this.cam.zoom;
    this.cam.scrollY -= dy / this.cam.zoom;
  }

  private clamp(): void {
    const cam = this.cam;
    cam.scrollX = clampAxis(cam.scrollX, cam.width, cam.zoom, this.worldWidth);
    cam.scrollY = clampAxis(cam.scrollY, cam.height, cam.zoom, this.worldHeight);
  }
}

/**
 * Limita o scroll de um eixo. A borda visível é `scroll + metade - metade / zoom`;
 * ela precisa ficar entre 0 e (mundo - visível), ou no centro se o mapa for menor que a tela.
 */
function clampAxis(scroll: number, viewSize: number, zoom: number, worldSize: number): number {
  const half = viewSize / 2;
  const visible = viewSize / zoom;
  const edge = scroll + half - half / zoom;
  const clampedEdge = visible >= worldSize ? (worldSize - visible) / 2 : Phaser.Math.Clamp(edge, 0, worldSize - visible);
  return clampedEdge - half + half / zoom;
}
