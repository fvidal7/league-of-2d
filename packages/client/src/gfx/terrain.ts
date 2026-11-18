import Phaser from "phaser";
import { TILE_SIZE } from "@moba/shared";
import { TILES } from "./assets";
import {
  ALL_DECORATIONS,
  VISUAL_TILES,
  decorationAt,
  decorationFrameName,
  groundVisual,
  type Grid,
  type TileSource,
} from "./terrainRules";

// Monta o chão do mapa com os tilesets do pacote: os tiles de 16 px são ampliados para 32 px
// numa textura única, com bordas "esticadas" 1 px para fora (evita linhas entre tiles com zoom).

export const TERRAIN_TEXTURE = "terrain";
const SRC = 16;
const S = TILE_SIZE;
const MARGIN = 1;
const SPACING = 2;
/** Ampliação dos sprites de 16 px do pacote para o grid de 32 px. */
export const PIXEL_SCALE = S / SRC;
/** Quanto a moita do arbusto passa do tamanho do tile. */
const BUSH_OVERLAP = 1.4;

const SHEET_KEY: Record<TileSource["sheet"], string> = { floor: TILES.floor, water: TILES.water };

/** Desenha cada tile visual do catálogo na textura do terreno. Chamar depois do preload. */
export function buildTerrainTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(TERRAIN_TEXTURE)) return;
  const count = VISUAL_TILES.length;
  const width = MARGIN * 2 + count * S + (count - 1) * SPACING;
  const height = MARGIN * 2 + S;
  const texture = scene.textures.createCanvas(TERRAIN_TEXTURE, width, height);
  if (!texture) throw new Error("Não foi possível criar a textura do terreno");
  const ctx = texture.getContext();

  const tile = document.createElement("canvas");
  tile.width = S;
  tile.height = S;
  const tctx = tile.getContext("2d");
  if (!tctx) throw new Error("Canvas 2D indisponível");
  tctx.imageSmoothingEnabled = false;
  ctx.imageSmoothingEnabled = false;

  VISUAL_TILES.forEach((src, i) => {
    const image = scene.textures.get(SHEET_KEY[src.sheet]).getSourceImage() as CanvasImageSource;
    tctx.globalCompositeOperation = "source-over";
    tctx.globalAlpha = 1;
    tctx.clearRect(0, 0, S, S);
    tctx.drawImage(image, src.col * SRC, src.row * SRC, SRC, SRC, 0, 0, S, S);
    if (src.tint !== undefined) {
      // Piso da base: mistura a cor do time por cima da terra.
      tctx.globalCompositeOperation = "color";
      tctx.globalAlpha = 0.3;
      tctx.fillStyle = `#${src.tint.toString(16).padStart(6, "0")}`;
      tctx.fillRect(0, 0, S, S);
    }
    const x = MARGIN + i * (S + SPACING);
    const y = MARGIN;
    ctx.drawImage(tile, 0, 0, S, 1, x, y - 1, S, 1);
    ctx.drawImage(tile, 0, S - 1, S, 1, x, y + S, S, 1);
    ctx.drawImage(tile, 0, 0, 1, S, x - 1, y, 1, S);
    ctx.drawImage(tile, S - 1, 0, 1, S, x + S, y, 1, S);
    ctx.drawImage(tile, x, y);
  });
  texture.refresh();

  // Quadros nomeados de árvores, pedras e plantas no tileset de natureza.
  const nature = scene.textures.get(TILES.nature);
  for (const d of ALL_DECORATIONS) {
    const name = decorationFrameName(d);
    if (!nature.has(name)) nature.add(name, 0, d.col * SRC, d.row * SRC, d.w * SRC, d.h * SRC);
  }
}

/** Desenha o chão e os enfeites a partir dos tiles lógicos do mapa. */
export function drawTerrain(scene: Phaser.Scene, grid: Grid): Phaser.Tilemaps.Tilemap {
  const map = scene.make.tilemap({ tileWidth: S, tileHeight: S, width: grid.width, height: grid.height });
  const tileset = map.addTilesetImage(TERRAIN_TEXTURE, TERRAIN_TEXTURE, S, S, MARGIN, SPACING);
  if (!tileset) throw new Error("Tileset do terreno não encontrado");
  const layer = map.createBlankLayer("ground", tileset);
  if (!layer) throw new Error("Não foi possível criar a camada do chão");

  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      layer.putTileAt(groundVisual(grid, x, y), x, y);
      const deco = decorationAt(grid, x, y);
      if (!deco) continue;
      // Base do enfeite no pé da célula; a profundidade segue o y, como as unidades.
      const baseY = (y + 1) * S;
      const img = scene.add
        .image(x * S + S / 2, baseY, TILES.nature, decorationFrameName(deco))
        .setOrigin(0.5, 1)
        // Moitas do arbusto um pouco maiores que o tile: encostam umas nas outras e formam uma touceira.
        .setScale(deco.kind === "bush" ? PIXEL_SCALE * BUSH_OVERLAP : PIXEL_SCALE);
      // Plantas e arbustos ficam sempre por baixo das unidades (o aliado escondido continua com
      // nome e barra à mostra, só translúcido); árvores e pedras entram na ordenação por y.
      img.setDepth(deco.kind === "plant" ? 1 : deco.kind === "bush" ? 2 : 10 + baseY / 10000);
    }
  }
  return map;
}
