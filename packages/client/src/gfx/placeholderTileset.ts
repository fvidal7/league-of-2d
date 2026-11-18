import type Phaser from "phaser";
import { TILE_COUNT, TILE_SIZE, TILESET_MARGIN, TILESET_SPACING, Tile } from "@moba/shared";

// Tileset provisório desenhado em canvas, até termos pixel art de verdade.
// Cada tile é desenhado num quadrado de 32×32 e as bordas são "esticadas" 1 px para fora,
// o que evita linhas entre tiles quando a câmera está com zoom fracionado.

const S = TILE_SIZE;

/** Ruído determinístico por pixel, para dar textura sem mudar a cada carregamento. */
function noise(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

type Ctx = CanvasRenderingContext2D;

function fill(ctx: Ctx, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, S, S);
}

function speckle(ctx: Ctx, colors: string[], density: number, seed: number): void {
  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      const n = noise(x, y, seed);
      if (n < density) {
        ctx.fillStyle = colors[Math.floor((n / density) * colors.length)]!;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
}

function grass(ctx: Ctx, base: string, seed: number): void {
  fill(ctx, base);
  speckle(ctx, ["#4f9a46", "#2f6a2a", "#5aa84f"], 0.18, seed);
}

function stone(ctx: Ctx): void {
  fill(ctx, "#5f5f58");
  const blocks: [number, number, number, number][] = [
    [1, 1, 14, 9],
    [17, 1, 14, 9],
    [1, 12, 9, 8],
    [12, 12, 19, 8],
    [1, 22, 18, 9],
    [21, 22, 10, 9],
  ];
  blocks.forEach(([x, y, w, h], i) => {
    ctx.fillStyle = i % 2 === 0 ? "#8d8b80" : "#84827a";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#a3a196";
    ctx.fillRect(x, y, w, 1);
  });
  speckle(ctx, ["#77756c"], 0.08, 3);
}

function water(ctx: Ctx): void {
  fill(ctx, "#2b5c9c");
  speckle(ctx, ["#3368ad", "#24508a"], 0.25, 4);
  ctx.fillStyle = "#5d8fd0";
  ctx.fillRect(4, 8, 8, 2);
  ctx.fillRect(18, 20, 10, 2);
}

function rock(ctx: Ctx): void {
  grass(ctx, "#3f7d3a", 5);
  ctx.fillStyle = "#3a3632";
  ctx.fillRect(2, 4, 28, 26);
  ctx.fillStyle = "#6b655d";
  ctx.fillRect(3, 5, 26, 23);
  ctx.fillStyle = "#857e74";
  ctx.fillRect(5, 6, 14, 8);
  speckle(ctx, ["#5a554e"], 0.05, 6);
}

function tree(ctx: Ctx): void {
  grass(ctx, "#3f7d3a", 7);
  ctx.fillStyle = "#1f3d1c";
  ctx.beginPath();
  ctx.arc(16, 15, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2c5a27";
  ctx.beginPath();
  ctx.arc(15, 14, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3c7533";
  ctx.beginPath();
  ctx.arc(12, 11, 6, 0, Math.PI * 2);
  ctx.fill();
}

function baseFloor(ctx: Ctx, dark: string, light: string): void {
  fill(ctx, dark);
  ctx.fillStyle = light;
  ctx.fillRect(1, 1, 14, 14);
  ctx.fillRect(17, 17, 14, 14);
  ctx.fillRect(17, 1, 14, 14);
  ctx.fillRect(1, 17, 14, 14);
  speckle(ctx, [dark], 0.06, 8);
}

function bridge(ctx: Ctx): void {
  fill(ctx, "#5a3d22");
  for (let x = 0; x < S; x += 8) {
    ctx.fillStyle = (x / 8) % 2 === 0 ? "#8a6034" : "#7d5630";
    ctx.fillRect(x, 0, 7, S);
  }
  speckle(ctx, ["#6b4828"], 0.06, 9);
}

function collisionMarker(ctx: Ctx): void {
  ctx.fillStyle = "rgba(220, 40, 40, 0.5)";
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = "#ff4040";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(4, 4);
  ctx.lineTo(28, 28);
  ctx.moveTo(28, 4);
  ctx.lineTo(4, 28);
  ctx.stroke();
}

const DRAW: Record<number, (ctx: Ctx) => void> = {
  [Tile.GRASS]: (ctx) => grass(ctx, "#3f7d3a", 1),
  [Tile.GRASS_DARK]: (ctx) => grass(ctx, "#38722f", 2),
  [Tile.STONE]: stone,
  [Tile.WATER]: water,
  [Tile.ROCK]: rock,
  [Tile.TREE]: tree,
  [Tile.BASE_BLUE]: (ctx) => baseFloor(ctx, "#2d3c63", "#3a4e7e"),
  [Tile.BASE_RED]: (ctx) => baseFloor(ctx, "#632d2d", "#7e3a3a"),
  [Tile.BRIDGE]: bridge,
  [Tile.COLLISION]: collisionMarker,
};

/** Cria a textura do tileset no gerenciador de texturas do Phaser. */
export function createPlaceholderTileset(scene: Phaser.Scene, key: string): void {
  if (scene.textures.exists(key)) return;
  const width = TILESET_MARGIN * 2 + TILE_COUNT * S + (TILE_COUNT - 1) * TILESET_SPACING;
  const height = TILESET_MARGIN * 2 + S;
  const texture = scene.textures.createCanvas(key, width, height);
  if (!texture) throw new Error("Não foi possível criar a textura do tileset");
  const ctx = texture.getContext();

  const tile = document.createElement("canvas");
  tile.width = S;
  tile.height = S;
  const tctx = tile.getContext("2d");
  if (!tctx) throw new Error("Canvas 2D indisponível");

  for (let gid = 1; gid <= TILE_COUNT; gid++) {
    tctx.clearRect(0, 0, S, S);
    DRAW[gid]?.(tctx);
    const x = TILESET_MARGIN + (gid - 1) * (S + TILESET_SPACING);
    const y = TILESET_MARGIN;
    // Bordas esticadas (extrude) e depois o tile por cima.
    ctx.drawImage(tile, 0, 0, S, 1, x, y - 1, S, 1);
    ctx.drawImage(tile, 0, S - 1, S, 1, x, y + S, S, 1);
    ctx.drawImage(tile, 0, 0, 1, S, x - 1, y, 1, S);
    ctx.drawImage(tile, S - 1, 0, 1, S, x + S, y, 1, S);
    ctx.drawImage(tile, x, y);
  }
  texture.refresh();
}
