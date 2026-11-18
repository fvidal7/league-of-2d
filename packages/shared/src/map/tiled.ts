// Subconjunto do formato JSON do Tiled que o jogo usa (mapa ortogonal, sem compressão).

export interface TiledProperty {
  name: string;
  type: "string" | "int" | "float" | "bool";
  value: string | number | boolean;
}

export interface TiledTileLayer {
  type: "tilelayer";
  id: number;
  name: string;
  width: number;
  height: number;
  x: 0;
  y: 0;
  opacity: number;
  visible: boolean;
  data: number[];
}

export interface TiledObject {
  id: number;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visible: boolean;
  point?: boolean;
  polyline?: { x: number; y: number }[];
  properties?: TiledProperty[];
}

export interface TiledObjectLayer {
  type: "objectgroup";
  id: number;
  name: string;
  x: 0;
  y: 0;
  opacity: number;
  visible: boolean;
  draworder: "topdown";
  objects: TiledObject[];
}

export type TiledLayer = TiledTileLayer | TiledObjectLayer;

export interface TiledTileset {
  firstgid: number;
  name: string;
  image: string;
  imagewidth: number;
  imageheight: number;
  tilewidth: number;
  tileheight: number;
  tilecount: number;
  columns: number;
  margin: number;
  spacing: number;
}

export interface TiledMap {
  type: "map";
  version: string;
  tiledversion: string;
  orientation: "orthogonal";
  renderorder: "right-down";
  infinite: false;
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  nextlayerid: number;
  nextobjectid: number;
  layers: TiledLayer[];
  tilesets: TiledTileset[];
}

export function getTileLayer(map: TiledMap, name: string): TiledTileLayer {
  const layer = map.layers.find((l): l is TiledTileLayer => l.type === "tilelayer" && l.name === name);
  if (!layer) throw new Error(`Camada de tiles "${name}" não existe no mapa`);
  return layer;
}

export function getObjectLayer(map: TiledMap, name: string): TiledObjectLayer {
  const layer = map.layers.find((l): l is TiledObjectLayer => l.type === "objectgroup" && l.name === name);
  if (!layer) throw new Error(`Camada de objetos "${name}" não existe no mapa`);
  return layer;
}

export function getProperty(obj: TiledObject, name: string): TiledProperty["value"] | undefined {
  return obj.properties?.find((p) => p.name === name)?.value;
}
