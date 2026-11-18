import type { TiledMap } from "./tiled";

/** JSON legível: os dados das camadas ficam numa linha por fileira de tiles, como o Tiled faz. */
export function formatTiledJson(map: TiledMap): string {
  const rows = new Map<string, string>();
  const copy: TiledMap = {
    ...map,
    layers: map.layers.map((layer) => {
      if (layer.type !== "tilelayer") return layer;
      const marker = `__DATA_${layer.id}__`;
      const lines: string[] = [];
      for (let r = 0; r < layer.height; r++) {
        lines.push(layer.data.slice(r * layer.width, (r + 1) * layer.width).join(","));
      }
      rows.set(marker, `[\n    ${lines.join(",\n    ")}\n   ]`);
      return { ...layer, data: marker as unknown as number[] };
    }),
  };
  let json = JSON.stringify(copy, null, 1);
  for (const [marker, formatted] of rows) json = json.replace(`"${marker}"`, formatted);
  return json + "\n";
}
