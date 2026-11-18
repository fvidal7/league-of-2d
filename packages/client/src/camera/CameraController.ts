import Phaser from "phaser";

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;
const ZOOM_STEP = 1.15;

/**
 * Controle de câmera: arrastar com o botão esquerdo ou do meio, scroll para zoom
 * (mantendo fixo o ponto sob o cursor). A câmera não sai do mapa; quando o mapa é
 * menor que a tela num eixo, ele fica centralizado nesse eixo.
 */
export class CameraController {
  private dragging = false;
  private readonly cam: Phaser.Cameras.Scene2D.Camera;

  constructor(
    scene: Phaser.Scene,
    private readonly worldWidth: number,
    private readonly worldHeight: number,
  ) {
    this.cam = scene.cameras.main;

    scene.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (p.leftButtonDown() || p.middleButtonDown()) this.dragging = true;
    });
    scene.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => {
      if (!p.leftButtonDown() && !p.middleButtonDown()) this.dragging = false;
    });
    scene.input.on(Phaser.Input.Events.GAME_OUT, () => (this.dragging = false));
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      this.cam.scrollX -= (p.x - p.prevPosition.x) / this.cam.zoom;
      this.cam.scrollY -= (p.y - p.prevPosition.y) / this.cam.zoom;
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

    // Aplica os limites depois de toda a lógica do quadro, antes de desenhar.
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, () => this.clamp());
  }

  get zoom(): number {
    return this.cam.zoom;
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
