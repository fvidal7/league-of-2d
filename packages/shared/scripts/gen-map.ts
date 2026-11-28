// Gera os mapas em packages/shared/maps (lane.json, twolanes.json, arena.json e gems.json). Uso: pnpm gen:map
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateLaneMap } from "../src/map/generateLaneMap";
import { generateTwoLaneMap } from "../src/map/generateTwoLaneMap";
import { generateArenaMap } from "../src/map/generateArenaMap";
import { formatTiledJson } from "../src/map/formatTiledJson";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "../maps");
mkdirSync(dir, { recursive: true });
for (const [file, map] of [
  ["lane.json", generateLaneMap()],
  ["twolanes.json", generateTwoLaneMap()],
  ["arena.json", generateArenaMap()],
  ["gems.json", generateArenaMap(11, true)],
] as const) {
  const out = resolve(dir, file);
  writeFileSync(out, formatTiledJson(map));
  console.log(`Mapa salvo em ${out}`);
}
