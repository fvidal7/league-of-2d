import laneJson from "../../maps/lane.json" with { type: "json" };
import type { Team } from "../protocol";
import { getObjectLayer, getProperty, type TiledMap } from "./tiled";

export * from "./tiled";
export * from "./tiles";
export * from "./collision";

/** Mapa da partida (gerado por `pnpm gen:map`, editável no Tiled). */
export const laneMap = laneJson as unknown as TiledMap;

export function getSpawnPoint(map: TiledMap, team: Team): { x: number; y: number } {
  const spawn = getObjectLayer(map, "objects").objects.find(
    (o) => o.type === "spawn" && getProperty(o, "team") === team,
  );
  if (!spawn) throw new Error(`Mapa sem ponto de spawn do time ${team}`);
  return { x: spawn.x, y: spawn.y };
}
