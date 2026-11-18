// Gera packages/shared/maps/lane.json. Uso: pnpm gen:map
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateLaneMap } from "../src/map/generateLaneMap";
import { formatTiledJson } from "../src/map/formatTiledJson";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "../maps/lane.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, formatTiledJson(generateLaneMap()));
console.log(`Mapa salvo em ${out}`);
